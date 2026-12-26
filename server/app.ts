import fs from 'node:fs'
import path from 'node:path'
import express, { Router } from 'express'
import { DIST_DIR, IS_PROD, PUBLIC_TEMPLATES_DIR } from './config.js'
import { apiNotFound, errorHandler } from './middleware/errors.js'
import { requireAuth, requireCsrf } from './middleware/auth.js'
import { createRateLimit } from './middleware/rateLimit.js'
import { noStore, securityHeaders } from './middleware/security.js'
import { authRouter } from './routes/authRoutes.js'
import { dashboardRouter, eventRouter } from './routes/eventRoutes.js'
import { previewRouter, templateRouter } from './routes/templateRoutes.js'
import { guestRouter } from './routes/guestRoutes.js'
import { invitationRouter } from './routes/invitationRoutes.js'
import { validationRouter, validationsRouter } from './routes/validationRoutes.js'
import { backupRouter, logRouter, reportRouter } from './routes/miscRoutes.js'
import { eventStore, templatesStore } from './services/stores.js'

export function createApp(): express.Express {
  const app = express()
  app.disable('x-powered-by')
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1)

  app.use(securityHeaders)
  app.use(express.json({ limit: '30mb' }))

  // Saúde (público, sem dados sensíveis)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json({ ok: true, time: new Date().toISOString() })
  })

  // Informação pública do evento (sem dados de convidados) para a página inicial.
  app.get('/api/public/event', async (_req, res) => {
    const [event, templatesFile] = await Promise.all([eventStore.read(), templatesStore.read()])
    const template =
      templatesFile.templates.find((t) => t.id === event.selectedTemplateId) ?? templatesFile.templates[0] ?? null
    res.setHeader('Cache-Control', 'no-cache')
    res.json({
      event: {
        name: event.name,
        hostName: event.hostName,
        coHostName: event.coHostName,
        date: event.date,
        time: event.time,
        venue: event.venue,
        address: event.address,
        extraInfo: event.extraInfo,
      },
      template: template
        ? {
            id: template.id,
            name: template.name,
            previewUrl: template.previewUrl,
            backgroundUrl: template.backgroundUrl,
            width: template.width,
            height: template.height,
          }
        : null,
    })
  })

  // Autenticação (rotas públicas/parcialmente protegidas)
  app.use('/api/auth', noStore, authRouter)

  // Restantes rotas da API exigem sessão válida, proteção CSRF e têm limite global.
  const globalApiLimiter = createRateLimit({
    windowMs: 60 * 1000,
    max: 1500,
    keyPrefix: 'api-global',
  })
  const heavyLimiter = createRateLimit({
    windowMs: 5 * 60 * 1000,
    max: 120,
    keyPrefix: 'api-heavy',
    message: 'Demasiados pedidos desta operação. Aguarde alguns minutos.',
  })

  const api = Router()
  api.use(requireAuth, requireCsrf)

  api.use('/event', eventRouter)
  api.use('/dashboard', dashboardRouter)
  api.use('/templates', templateRouter)
  api.use('/preview', previewRouter)
  api.use('/guests', guestRouter)
  api.use('/invitations', invitationRouter)
  api.use('/validate', validationRouter)
  api.use('/validations', validationsRouter)
  api.use('/reports', reportRouter)
  api.use('/backups', backupRouter)
  api.use('/logs', logRouter)

  // Limites adicionais para operações pesadas
  const limitHeavy = (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const heavyPosts = new Set([
      '/invitations/generate',
      '/guests/import/preview',
      '/guests/import/confirm',
      '/backups',
      '/backups/restore',
      '/preview',
      '/templates/preview',
      '/event/preview',
      '/invitations/download-zip',
    ])
    const method = req.method.toUpperCase()
    const isHeavy =
      (method === 'POST' && heavyPosts.has(req.path)) ||
      (method === 'PUT' && (req.path === '/event' || req.path.startsWith('/templates/'))) ||
      (method === 'DELETE' && req.path.startsWith('/templates/')) ||
      (method === 'DELETE' && req.path.startsWith('/guests/'))
    if (!isHeavy) return next()
    heavyLimiter(req, res, next)
  }

  app.use('/api', noStore, globalApiLimiter, limitHeavy, api)
  app.use('/api', apiNotFound)
  app.post('/api', apiNotFound)

  // Modelos: fundos e pré-visualizações são imagens públicas (não contêm dados de convidados).
  app.use(
    '/templates',
    express.static(PUBLIC_TEMPLATES_DIR, {
      index: false,
      fallthrough: true,
      maxAge: IS_PROD ? '1h' : 0,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', IS_PROD ? 'public, max-age=300, must-revalidate' : 'no-cache')
      },
    }),
  )

  // Produção: servir o SPA compilado (dist/) com fallback para index.html
  if (IS_PROD) {
    const indexFile = path.join(DIST_DIR, 'index.html')
    if (fs.existsSync(indexFile)) {
      // PWA: manifest e service worker com tipos e cache explícitos (nunca cachear o SW).
      app.get('/manifest.webmanifest', (_req, res, next) => {
        const manifestFile = path.join(DIST_DIR, 'manifest.webmanifest')
        if (!fs.existsSync(manifestFile)) return next()
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache')
        res.sendFile(manifestFile)
      })
      app.get('/sw.js', (_req, res, next) => {
        const swFile = path.join(DIST_DIR, 'sw.js')
        if (!fs.existsSync(swFile)) return next()
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
        res.setHeader('Service-Worker-Allowed', '/')
        res.sendFile(swFile)
      })
      app.use(
        express.static(DIST_DIR, {
          index: false,
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
            } else if (filePath.includes(`${path.sep}icons${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=604800')
            }
          },
        }),
      )
      app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        if (req.path.startsWith('/api') || req.path.startsWith('/templates')) return next()
        if (!req.accepts('html')) return next()
        res.setHeader('Cache-Control', 'no-cache')
        res.sendFile(indexFile)
      })
    } else {
      console.warn('[aviso] dist/index.html não encontrado. Execute "npm run build" antes de "npm start".')
    }
  } else {
    app.get('/', (_req, res) => {
      res
        .status(200)
        .type('text/plain')
        .send(
          'API de convites em execução. Em desenvolvimento, abra a interface em http://localhost:5173 (npm run dev).',
        )
    })
  }

  app.use(errorHandler)
  return app
}
