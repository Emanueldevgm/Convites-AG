import type { NextFunction, Request, Response } from 'express'
import type { AuthContext } from '../services/authService.js'
import { authenticate } from '../services/authService.js'
import { SESSION_COOKIE, allowedOrigins } from '../config.js'
import { safeEqual } from '../lib/crypto.js'
import { parseCookies } from '../lib/http.js'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext
    }
  }
}

/** Exige sessão válida (cookie HttpOnly). Coloca o contexto em req.auth. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookies = parseCookies(req.headers.cookie)
    const token = cookies[SESSION_COOKIE]
    const auth = await authenticate(token)
    if (!auth) {
      res.status(401).json({ error: 'Sessão inválida ou expirada. Inicie sessão novamente.', code: 'unauthorized' })
      return
    }
    req.auth = auth
    next()
  } catch (error) {
    next(error)
  }
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Proteção CSRF para pedidos autenticados com efeitos:
 *  - valida a origem (Origin/Referer) contra a lista de origens permitidas;
 *  - exige o cabeçalho X-CSRF-Token igual ao token da sessão;
 *  - exige X-Requested-With: fetch (impede submissões de formulários cross-site).
 */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING.has(req.method.toUpperCase())) {
    next()
    return
  }
  const auth = req.auth
  if (!auth) {
    res.status(401).json({ error: 'Autenticação necessária.', code: 'unauthorized' })
    return
  }

  const origin = req.headers.origin
  if (typeof origin === 'string' && origin.length > 0) {
    if (!allowedOrigins().includes(origin)) {
      res.status(403).json({ error: 'Origem não permitida.', code: 'csrf_origin' })
      return
    }
  } else {
    // Sem Origin: exigir Referer da mesma origem (ou nenhum, em clientes não-browser com token)
    const referer = req.headers.referer
    if (typeof referer === 'string' && referer.length > 0) {
      const refOrigin = (() => {
        try {
          return new URL(referer).origin
        } catch {
          return ''
        }
      })()
      if (!allowedOrigins().includes(refOrigin)) {
        res.status(403).json({ error: 'Origem não permitida.', code: 'csrf_origin' })
        return
      }
    }
  }

  const requestedWith = String(req.headers['x-requested-with'] ?? '').toLowerCase()
  if (requestedWith !== 'fetch') {
    res.status(403).json({ error: 'Pedido não autorizado (cabeçalho em falta).', code: 'csrf_header' })
    return
  }

  const headerToken = req.headers['x-csrf-token']
  const provided = Array.isArray(headerToken) ? headerToken[0] : headerToken
  if (!provided || typeof provided !== 'string' || !safeEqual(provided, auth.session.csrfToken)) {
    res.status(403).json({ error: 'Token de segurança inválido ou expirado. Recarregue a página.', code: 'csrf_token' })
    return
  }
  next()
}

/** Garante que o pedido de login/recover vem de um cliente da aplicação. */
export function requireFetchHeader(req: Request, res: Response, next: NextFunction): void {
  const requestedWith = String(req.headers['x-requested-with'] ?? '').toLowerCase()
  if (requestedWith !== 'fetch') {
    res.status(403).json({ error: 'Pedido não autorizado.', code: 'csrf_header' })
    return
  }
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin.length > 0 && !allowedOrigins().includes(origin)) {
    res.status(403).json({ error: 'Origem não permitida.', code: 'csrf_origin' })
    return
  }
  next()
}
