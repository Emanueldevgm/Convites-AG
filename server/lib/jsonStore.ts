import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { BACKUP_DIR, MAX_BACKUPS_PER_STORE } from '../config.js'

export interface JsonStoreOptions<T> {
  /** Nome lógico usado na pasta de backups (ex.: "event", "guests"). */
  name: string
  filePath: string
  defaultValue: () => T
  /** Deve lançar erro se os dados não forem válidos. */
  validate: (data: unknown) => T
  /** Se true (por omissão), cria cópia de segurança antes de cada escrita. */
  backups?: boolean
  maxBackups?: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isValidBackupFileName(file: string): boolean {
  return /^[A-Za-z0-9._-]+\.json$/.test(file) && !file.includes('..')
}

/**
 * Armazenamento JSON com:
 *  - escrita atómica (ficheiro temporário + fsync + rename);
 *  - serialização de operações concorrentes (fila por instância);
 *  - validação estrutural antes de persistir;
 *  - cópias de segurança automáticas antes de cada escrita.
 */
export class JsonStore<T> {
  readonly name: string
  readonly filePath: string
  readonly backupDir: string
  private readonly defaultValue: () => T
  private readonly validate: (data: unknown) => T
  private readonly keepBackups: boolean
  private readonly maxBackups: number
  private queue: Promise<unknown> = Promise.resolve()

  constructor(options: JsonStoreOptions<T>) {
    this.name = options.name
    this.filePath = options.filePath
    this.defaultValue = options.defaultValue
    this.validate = options.validate
    this.keepBackups = options.backups !== false
    this.maxBackups = options.maxBackups ?? MAX_BACKUPS_PER_STORE
    this.backupDir = path.join(BACKUP_DIR, this.name)
  }

  /** Executa tarefas em série para evitar condições de corrida. */
  private enqueue<R>(task: () => Promise<R>): Promise<R> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  /**
   * Bloqueio entre processos (Desktop e servidor Web podem partilhar os mesmos ficheiros JSON).
   * Usa um ficheiro `.lock` exclusivo ao lado do ficheiro de dados.
   */
  private async withFileLock<R>(task: () => Promise<R>): Promise<R> {
    const lockPath = `${this.filePath}.lock`
    await fs.mkdir(path.dirname(lockPath), { recursive: true })
    const started = Date.now()
    for (;;) {
      try {
        const handle = await fs.open(lockPath, 'wx')
        try {
          await handle.writeFile(JSON.stringify({ pid: process.pid, at: Date.now() }), 'utf8')
        } finally {
          await handle.close()
        }
        break
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code !== 'EEXIST') throw error
        try {
          const stat = await fs.stat(lockPath)
          if (Date.now() - stat.mtimeMs > 30_000) {
            await fs.rm(lockPath, { force: true }).catch(() => undefined)
            continue
          }
        } catch {
          continue
        }
        if (Date.now() - started > 20_000) {
          throw new Error(`Tempo esgotado à espera do bloqueio do armazenamento (${this.name}).`)
        }
        await sleep(35 + Math.floor(Math.random() * 60))
      }
    }
    try {
      return await task()
    } finally {
      await fs.rm(lockPath, { force: true }).catch(() => undefined)
    }
  }

  private async readRaw(): Promise<T> {
    try {
      const content = await fs.readFile(this.filePath, 'utf8')
      if (!content.trim()) return this.defaultValue()
      return this.validate(JSON.parse(content))
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT') return this.defaultValue()
      throw error
    }
  }

  /** Lê e valida o conteúdo atual do ficheiro. */
  read(): Promise<T> {
    return this.enqueue(() => this.readRaw())
  }

  /**
   * Atualização atómica: lê, entrega uma cópia mutável ao `mutator`, valida e grava.
   * O valor devolvido pelo mutator é devolvido ao chamador.
   */
  update<R>(mutator: (draft: T) => R | Promise<R>): Promise<R> {
    return this.enqueue(() =>
      this.withFileLock(async () => {
        const current = await this.readRaw()
        const draft = structuredClone(current)
        const result = await mutator(draft)
        const valid = this.validate(draft)
        await this.writeRaw(valid)
        return result
      }),
    )
  }

  /** Substitui todo o conteúdo de forma atómica. */
  replace(data: T): Promise<void> {
    return this.enqueue(() =>
      this.withFileLock(async () => {
        const valid = this.validate(data)
        await this.writeRaw(valid)
      }),
    )
  }

  /** Repõe o conteúdo a partir de um backup existente. */
  restoreBackup(fileName: string): Promise<T> {
    return this.enqueue(() =>
      this.withFileLock(async () => {
        if (!isValidBackupFileName(fileName)) {
          throw new Error('Nome de ficheiro de backup inválido.')
        }
        const backupPath = path.join(this.backupDir, fileName)
        const content = await fs.readFile(backupPath, 'utf8')
        const valid = this.validate(JSON.parse(content))
        await this.writeRaw(valid)
        return valid
      }),
    )
  }

  private async writeRaw(data: T): Promise<void> {
    const dir = path.dirname(this.filePath)
    await fs.mkdir(dir, { recursive: true })

    if (this.keepBackups) {
      await this.createBackup()
    }

    const tmpPath = `${this.filePath}.${process.pid}.${crypto.randomBytes(5).toString('hex')}.tmp`
    const payload = JSON.stringify(data, null, 2)
    let handle: fs.FileHandle | null = null
    try {
      handle = await fs.open(tmpPath, 'w')
      await handle.writeFile(payload, 'utf8')
      await handle.sync()
      await handle.close()
      handle = null

      // No Windows, o rename pode falhar temporariamente (antivírus/indexador).
      let lastError: unknown
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          await fs.rename(tmpPath, this.filePath)
          lastError = undefined
          break
        } catch (error) {
          lastError = error
          const code = (error as NodeJS.ErrnoException).code
          if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') break
          await sleep(40 * (attempt + 1))
        }
      }
      if (lastError) throw lastError
    } catch (error) {
      if (handle) await handle.close().catch(() => undefined)
      await fs.rm(tmpPath, { force: true }).catch(() => undefined)
      throw error
    }
  }

  private async createBackup(): Promise<void> {
    try {
      const stat = await fs.stat(this.filePath)
      if (!stat.isFile() || stat.size === 0) return
      await fs.mkdir(this.backupDir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const suffix = crypto.randomBytes(2).toString('hex')
      const backupFile = path.join(this.backupDir, `${stamp}_${suffix}.json`)
      await fs.copyFile(this.filePath, backupFile)
      await this.pruneBackups()
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT') return
      // Uma falha ao criar backup não deve impedir a escrita principal,
      // mas fica registada no stderr.
      console.error(`[storage] Falha ao criar backup de ${this.name}:`, error)
    }
  }

  private async pruneBackups(): Promise<void> {
    try {
      const entries = (await fs.readdir(this.backupDir)).filter((name) => name.endsWith('.json'))
      // As cópias manuais nunca são removidas automaticamente.
      const automatic = entries.filter((name) => !/_manual/i.test(name)).sort().reverse()
      for (const stale of automatic.slice(this.maxBackups)) {
        await fs.rm(path.join(this.backupDir, stale), { force: true })
      }
    } catch {
      /* ignorar */
    }
  }
}
