import { Router } from 'express'
import { SESSION_TTL_MS } from '../config.js'
import { clearSessionCookie, clientIp, sessionCookie } from '../lib/http.js'
import { requireAuth, requireCsrf, requireFetchHeader } from '../middleware/auth.js'
import { createRateLimit } from '../middleware/rateLimit.js'
import {
  changePassword,
  login,
  logout,
  recoverAccount,
  regenerateRecoveryCode,
  toPublicUser,
} from '../services/authService.js'

export const authRouter = Router()

const loginLimiter = createRateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  keyPrefix: 'login',
  message: 'Demasiadas tentativas de início de sessão. Aguarde alguns minutos.',
})
const recoverLimiter = createRateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'recover',
  message: 'Demasiadas tentativas de recuperação. Aguarde alguns minutos.',
})

/** POST /api/auth/login */
authRouter.post('/login', loginLimiter, requireFetchHeader, async (req, res) => {
  const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown }
  const result = await login(String(username ?? ''), String(password ?? ''), {
    ip: clientIp(req),
    userAgent: String(req.headers['user-agent'] ?? ''),
  })
  if (!result.ok) {
    if (result.lockedSeconds) {
      res.setHeader('Retry-After', String(result.lockedSeconds))
      res.status(429).json({ error: result.error, code: 'login_locked', retryAfter: result.lockedSeconds })
      return
    }
    res.status(401).json({ error: result.error, code: 'invalid_credentials' })
    return
  }
  res.setHeader('Set-Cookie', sessionCookie(result.token, SESSION_TTL_MS))
  res.json({ user: result.user, csrfToken: result.csrfToken, expiresAt: result.expiresAt })
})

/** POST /api/auth/logout */
authRouter.post('/logout', requireAuth, requireCsrf, async (req, res) => {
  const auth = req.auth!
  await logout(auth.session.id, auth.user)
  res.setHeader('Set-Cookie', clearSessionCookie())
  res.json({ ok: true })
})

/** GET /api/auth/me */
authRouter.get('/me', requireAuth, (req, res) => {
  const auth = req.auth!
  res.json({
    user: toPublicUser(auth.user),
    csrfToken: auth.session.csrfToken,
    expiresAt: auth.session.expiresAt,
  })
})

/** POST /api/auth/recover — recuperação com código única (sem sessão). */
authRouter.post('/recover', recoverLimiter, requireFetchHeader, async (req, res) => {
  const { username, recoveryCode, newPassword } = (req.body ?? {}) as {
    username?: unknown
    recoveryCode?: unknown
    newPassword?: unknown
  }
  const result = await recoverAccount(String(username ?? ''), String(recoveryCode ?? ''), String(newPassword ?? ''))
  if (!result.ok) {
    res.status(400).json({ error: result.error, code: 'recovery_failed' })
    return
  }
  res.json({ ok: true, recoveryCode: result.recoveryCode })
})

/** POST /api/auth/change-password */
authRouter.post('/change-password', requireAuth, requireCsrf, async (req, res) => {
  const auth = req.auth!
  const { currentPassword, newPassword } = (req.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown }
  const result = await changePassword(
    auth.user.id,
    String(currentPassword ?? ''),
    String(newPassword ?? ''),
    auth.session.id,
  )
  if (!result.ok) {
    res.status(400).json({ error: result.error, code: 'password_change_failed' })
    return
  }
  res.json({ ok: true })
})

/** POST /api/auth/recovery-code — gera novo código de recuperação (requer palavra-passe atual). */
authRouter.post('/recovery-code', requireAuth, requireCsrf, async (req, res) => {
  const auth = req.auth!
  const { currentPassword } = (req.body ?? {}) as { currentPassword?: unknown }
  const result = await regenerateRecoveryCode(auth.user.id, String(currentPassword ?? ''))
  if (!result.ok) {
    res.status(400).json({ error: result.error, code: 'recovery_code_failed' })
    return
  }
  res.json({ ok: true, recoveryCode: result.recoveryCode })
})
