import os from 'node:os'
import path from 'node:path'

/** Diretório raiz do projecto (o processo deve ser iniciado na raiz). */
export const ROOT_DIR = path.resolve(process.env.APP_ROOT || process.cwd())

export const IS_PROD =
  process.argv.includes('--prod') || process.env.NODE_ENV === 'production'

export const PORT = Number(process.env.PORT || 8787)

/** URL pública usada nos QR Codes (ex.: https://convite.seudominio.com). */
export const APP_URL = (
  process.env.APP_URL ||
  (IS_PROD ? `http://localhost:${PORT}` : 'http://localhost:5173')
).replace(/\/+$/, '')

export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || path.join(ROOT_DIR, 'storage'))
export const BACKUP_DIR = path.join(STORAGE_DIR, 'backups')
/** Diretório público gravável (no desktop aponta para %APPDATA% para suportar modelos personalizados). */
export const PUBLIC_DIR = path.resolve(process.env.PUBLIC_DIR || path.join(ROOT_DIR, 'public'))
export const PUBLIC_TEMPLATES_DIR = path.join(PUBLIC_DIR, 'templates')
/** Modelos públicos fornecidos com a aplicação (semente quando PUBLIC_DIR é externo). */
export const SOURCE_PUBLIC_TEMPLATES_DIR = path.join(ROOT_DIR, 'public', 'templates')
export const DIST_DIR = path.join(ROOT_DIR, 'dist')
export const FONTS_DIR = path.join(ROOT_DIR, 'server', 'assets', 'fonts')

export const EVENT_ID = 'evento-principal'

export const PATHS = {
  event: path.join(STORAGE_DIR, 'events', `${EVENT_ID}.json`),
  guests: path.join(STORAGE_DIR, 'guests', `${EVENT_ID}-guests.json`),
  invitations: path.join(STORAGE_DIR, 'invitations', `${EVENT_ID}-invitations.json`),
  templates: path.join(STORAGE_DIR, 'templates', 'templates.json'),
  logs: path.join(STORAGE_DIR, 'logs', 'access-logs.json'),
  settings: path.join(STORAGE_DIR, 'settings', 'settings.json'),
  users: path.join(STORAGE_DIR, 'settings', 'users.json'),
  sessions: path.join(STORAGE_DIR, 'settings', 'sessions.json'),
} as const

/** Diretório de imagens geradas para um evento (fora de /public — servido apenas via API autenticada). */
export function generatedDirFor(eventId: string = EVENT_ID): string {
  return path.join(STORAGE_DIR, 'generated', eventId, 'convites')
}

export const SESSION_COOKIE = 'convite_sid'
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 horas
export const MAX_BACKUPS_PER_STORE = 20
export const MAX_LOGS = 3000

/** Origens permitidas para pedidos com efeitos (protecção CSRF adicional). */
export function allowedOrigins(): string[] {
  const list = new Set<string>([
    APP_URL,
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ])
  if (process.env.EXTRA_ORIGINS) {
    for (const origin of process.env.EXTRA_ORIGINS.split(',')) {
      const trimmed = origin.trim()
      if (trimmed) list.add(trimmed)
    }
  }
  // Permitir acesso à versão web a partir de outros dispositivos na rede local (LAN).
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) {
        list.add(`http://${address.address}:${PORT}`)
        list.add(`http://${address.address}:5173`)
      }
    }
  }
  return [...list]
}
