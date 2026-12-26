import { Router } from 'express'
import { AppError } from '../lib/errors.js'
import {
  createTemplate,
  deleteTemplate,
  listTemplates,
  previewDraftTemplate,
  selectTemplate,
  updateTemplate,
} from '../services/templateService.js'
import { eventStore } from '../services/stores.js'

export const templateRouter = Router()

/** GET /api/templates */
templateRouter.get('/', async (_req, res) => {
  const [templates, event] = await Promise.all([listTemplates(), eventStore.read()])
  res.json({ templates, selectedTemplateId: event.selectedTemplateId })
})

async function previewHandler(req: import('express').Request, res: import('express').Response): Promise<void> {
  const { template, guestName, guestTable } = (req.body ?? {}) as {
    template?: unknown
    guestName?: unknown
    guestTable?: unknown
  }
  if (!template) throw new AppError(400, 'invalid_template', 'Modelo em falta para pré-visualização.')
  const buffer = await previewDraftTemplate(
    template,
    typeof guestName === 'string' ? guestName : undefined,
    typeof guestTable === 'string' ? guestTable : undefined,
  )
  res.setHeader('Content-Type', 'image/png')
  res.setHeader('Cache-Control', 'no-store')
  res.send(buffer)
}

/** POST /api/templates/preview — pré-visualização de um modelo em rascunho (sem gravar). */
templateRouter.post('/preview', previewHandler)

/** POST /api/preview — alias para pré-visualização do evento/modelo em rascunho. */
export const previewRouter = Router()
previewRouter.post('/', previewHandler)

/** POST /api/templates — cria modelo a partir de imagem de fundo (data URL). */
templateRouter.post('/', async (req, res) => {
  const auth = req.auth!
  const template = await createTemplate(
    (req.body ?? {}) as unknown as Parameters<typeof createTemplate>[0],
    auth.user.username,
  )
  res.status(201).json({ template })
})

/** PUT /api/templates/:id — actualiza textos, layout, tipografia e dimensões. */
templateRouter.put('/:id', async (req, res) => {
  const auth = req.auth!
  const template = await updateTemplate(String(req.params.id), (req.body ?? {}) as Record<string, unknown>, auth.user.username)
  res.json({ template })
})

/** DELETE /api/templates/:id */
templateRouter.delete('/:id', async (req, res) => {
  const auth = req.auth!
  await deleteTemplate(String(req.params.id), auth.user.username)
  res.json({ ok: true })
})

/** POST /api/templates/:id/select — torna o modelo no modelo ativo do evento. */
templateRouter.post('/:id/select', async (req, res) => {
  const auth = req.auth!
  const template = await selectTemplate(String(req.params.id), auth.user.username)
  const event = await eventStore.read()
  res.json({ ok: true, template, event })
})
