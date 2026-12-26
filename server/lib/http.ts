import { APP_URL, SESSION_COOKIE } from '../config.js'

/** Lê o cabeçalho Cookie e devolve um mapa nome → valor. */
export function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {}
  if (!header) return result
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (!name) continue
    try {
      result[name] = decodeURIComponent(value)
    } catch {
      result[name] = value
    }
  }
  return result
}

function secureFlag(): string {
  return APP_URL.startsWith('https://') || process.env.COOKIE_SECURE === '1' ? '; Secure' : ''
}

export function sessionCookie(token: string, maxAgeMs: number): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(
    maxAgeMs / 1000,
  )}${secureFlag()}`
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureFlag()}`
}

/** Obtém o IP do cliente (respeita X-Forwarded-For quando atrás de proxy). */
export function clientIp(req: { ip?: string; headers: Record<string, unknown>; socket?: { remoteAddress?: string } }): string {
  return req.ip || req.socket?.remoteAddress || 'desconhecido'
}
