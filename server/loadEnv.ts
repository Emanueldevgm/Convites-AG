import fs from 'node:fs'
import path from 'node:path'

/**
 * Carrega variáveis de um ficheiro .env na raiz do projecto (sem dependências externas).
 * Variáveis já definidas no ambiente têm prioridade.
 */
export function loadEnvFile(rootDir: string = process.cwd()): string[] {
  const candidates = ['.env.local', '.env']
  const loaded: string[] = []
  for (const name of candidates) {
    const file = path.join(rootDir, name)
    let content: string
    try {
      content = fs.readFileSync(file, 'utf8')
    } catch {
      continue
    }
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
      if (!match) continue
      const key = match[1]
      let value = match[2].trim()
      if (
        (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
        (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
      ) {
        value = value.slice(1, -1)
      } else {
        const hashIndex = value.indexOf(' #')
        if (hashIndex >= 0) value = value.slice(0, hashIndex).trim()
      }
      if (process.env[key] === undefined) {
        process.env[key] = value
        loaded.push(key)
      }
    }
  }
  return loaded
}
