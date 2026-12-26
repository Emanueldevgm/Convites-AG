import { Router } from 'express'
import { clientIp } from '../lib/http.js'
import { createRateLimit } from '../middleware/rateLimit.js'
import { listRecentValidations, validateInvitationToken } from '../services/validationService.js'

export const validationRouter = Router()
export const validationsRouter = Router()

const validateLimiter = createRateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: 'validate',
  message: 'Demasiadas validações em pouco tempo. Aguarde alguns instantes.',
})

/**
 * POST /api/validate — validação atómica no servidor.
 * Corpo: { token: string (token ou URL do QR), source?: 'qr' | 'manual' }
 * Devolve sempre 200 com o resultado: approved | already_used | invalid | cancelled
 * (apenas erros de pedido devolvem 4xx).
 */
validationRouter.post('/', validateLimiter, async (req, res) => {
  const auth = req.auth!
  const { token, source } = (req.body ?? {}) as { token?: unknown; source?: unknown }
  const result = await validateInvitationToken(token, {
    ip: clientIp(req),
    actor: auth.user.username,
    source: source === 'qr' ? 'qr' : 'manual',
  })
  res.json(result)
})

/** GET /api/validations/recent?limit=20 */
validationsRouter.get('/recent', async (req, res) => {
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20))
  res.json({ validations: await listRecentValidations(limit) })
})
