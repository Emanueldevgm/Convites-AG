import fs from 'node:fs/promises'
import path from 'node:path'
import type { BackupEntry } from '../../shared/types.js'
import { BACKUP_DIR } from '../config.js'
import { AppError } from '../lib/errors.js'
import { addLog } from './logService.js'
import { clearBackgroundCache } from './renderService.js'
import { ensureTemplatePreviews } from './templateService.js'
import { reconcileGuestStatuses } from './guestService.js'
import {
  eventStore,
  guestsStore,
  invitationsStore,
  logsStore,
  settingsStore,
  templatesStore,
} from './stores.js'

/** Repositórios com cópias de segurança automáticas (os restantes contêm segredos/sessões). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const BACKED_UP_STORES: Record<string, { store: any; label: string }> = {
  event: { store: eventStore, label: 'Evento' },
  guests: { store: guestsStore, label: 'Convidados' },
  invitations: { store: invitationsStore, label: 'Convites' },
  templates: { store: templatesStore, label: 'Modelos' },
  logs: { store: logsStore, label: 'Registos de atividade' },
  settings: { store: settingsStore, label: 'Configurações' },
}

const STORE_NAMES = Object.keys(BACKED_UP_STORES)

function isBackupFile(name: string): boolean {
  return /^[A-Za-z0-9._-]+\.json$/.test(name) && !name.includes('..')
}

function parseStampFromFile(name: string): string | null {
  // Formato: 2027-01-30T19-30-00-000Z_ab12.json  |  ..._manual.json
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(name)
  if (!match) return null
  const iso = `${match[1]}:${match[2]}:${match[3]}.${match[4]}Z`
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : iso
}

/** Lista todas as cópias de segurança (automáticas e manuais), mais recentes primeiro. */
export async function listBackups(): Promise<BackupEntry[]> {
  const entries: BackupEntry[] = []
  for (const storeName of STORE_NAMES) {
    const dir = path.join(BACKUP_DIR, storeName)
    let files: string[]
    try {
      files = await fs.readdir(dir)
    } catch {
      continue
    }
    for (const file of files) {
      if (!isBackupFile(file)) continue
      try {
        const stat = await fs.stat(path.join(dir, file))
        if (!stat.isFile()) continue
        entries.push({
          store: storeName,
          file,
          size: stat.size,
          createdAt: parseStampFromFile(file) ?? stat.mtime.toISOString(),
          manual: /_manual/i.test(file),
        })
      } catch {
        /* ignorar ficheiros removidos entretanto */
      }
    }
  }
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

async function pruneStoreBackups(storeName: string, keep: number): Promise<void> {
  const dir = path.join(BACKUP_DIR, storeName)
  let files: string[]
  try {
    files = (await fs.readdir(dir)).filter(isBackupFile)
  } catch {
    return
  }
  const stats = await Promise.all(
    files.map(async (file) => {
      try {
        const stat = await fs.stat(path.join(dir, file))
        return { file, mtime: stat.mtimeMs, manual: /_manual/i.test(file) }
      } catch {
        return null
      }
    }),
  )
  // As manuais nunca são removidas automaticamente; apenas as automáticas são limitadas.
  const auto = stats
    .filter((s): s is { file: string; mtime: number; manual: boolean } => Boolean(s) && !s!.manual)
    .sort((a, b) => b.mtime - a.mtime)
  for (const stale of auto.slice(keep)) {
    await fs.rm(path.join(dir, stale.file), { force: true }).catch(() => undefined)
  }
}

/** Cria uma cópia de segurança manual (snapshot) de todos os repositórios. */
export async function createManualBackup(actor: string): Promise<BackupEntry[]> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const created: BackupEntry[] = []
  for (const storeName of STORE_NAMES) {
    const { store } = BACKED_UP_STORES[storeName]
    let content: string
    try {
      content = await fs.readFile(store.filePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    if (!content.trim()) continue
    const dir = path.join(BACKUP_DIR, storeName)
    await fs.mkdir(dir, { recursive: true })
    const file = `${stamp}_manual.json`
    await fs.writeFile(path.join(dir, file), content, 'utf8')
    await pruneStoreBackups(storeName, store.maxBackups ?? 20)
    created.push({
      store: storeName,
      file,
      size: Buffer.byteLength(content, 'utf8'),
      createdAt: parseStampFromFile(file) ?? new Date().toISOString(),
      manual: true,
    })
  }
  await addLog({
    type: 'backup',
    action: 'backup_created',
    actor,
    message: `Cópia de segurança manual criada (${created.length} repositório(s)).`,
    meta: { stores: created.length },
  })
  return created
}

/** Repõe um repositório a partir de uma cópia de segurança (com validação estrutural). */
export async function restoreBackup(storeName: string, fileName: string, actor: string): Promise<{ store: string; file: string }> {
  if (!STORE_NAMES.includes(storeName)) {
    throw new AppError(400, 'invalid_store', 'Repositório de dados inválido.')
  }
  if (typeof fileName !== 'string' || !isBackupFile(fileName)) {
    throw new AppError(400, 'invalid_backup_file', 'Ficheiro de cópia de segurança inválido.')
  }
  const { store, label } = BACKED_UP_STORES[storeName]

  // Confirma que o ficheiro pertence ao repositório indicado
  const fullPath = path.join(BACKUP_DIR, storeName, fileName)
  if (!path.resolve(fullPath).startsWith(path.resolve(BACKUP_DIR) + path.sep)) {
    throw new AppError(400, 'invalid_backup_file', 'Caminho de cópia de segurança inválido.')
  }
  try {
    await fs.access(fullPath)
  } catch {
    throw new AppError(404, 'backup_not_found', 'Cópia de segurança não encontrada.')
  }

  try {
    await store.restoreBackup(fileName)
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(
      422,
      'backup_invalid',
      `Não foi possível restaurar a cópia de segurança: ${error instanceof Error ? error.message : 'dados inválidos'}.`,
    )
  }

  // Sincroniza estados derivados após o restauro
  if (storeName === 'templates') {
    clearBackgroundCache()
    await ensureTemplatePreviews()
  }
  if (storeName === 'event' || storeName === 'guests' || storeName === 'invitations') {
    await reconcileGuestStatuses()
  }
  if (storeName === 'event' || storeName === 'templates') {
    await ensureTemplatePreviews()
  }

  await addLog({
    type: 'backup',
    action: 'backup_restored',
    actor,
    message: `Cópia de segurança restaurada em "${label}" (${fileName}).`,
    meta: { store: storeName, file: fileName },
  })
  return { store: storeName, file: fileName }
}

/** Contagem de cópias de segurança existentes por repositório. */
export async function backupsSummary(): Promise<{ dir: string; stores: string[] }> {
  return { dir: 'storage/backups', stores: STORE_NAMES }
}

void logsStore
