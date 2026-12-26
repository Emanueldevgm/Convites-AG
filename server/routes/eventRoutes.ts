import { Router } from 'express'
import type { EventRecord } from '../../shared/types.js'
import { AppError } from '../lib/errors.js'
import { getEvent, updateEvent } from '../services/eventService.js'
import { renderPreview } from '../services/renderService.js'
import { getDashboard } from '../services/reportService.js'
import { templatesStore } from '../services/stores.js'

export const eventRouter = Router()
export const dashboardRouter = Router()

eventRouter.get('/', async (_req, res) => {
  res.json({ event: await getEvent() })
})

eventRouter.put('/', async (req, res) => {
  const auth = req.auth!
  const event = await updateEvent((req.body ?? {}) as Record<string, unknown>, auth.user.username)
  res.json({ event })
})

function previewText(value: unknown, fallback: string, max: number): string {
  if (typeof value !== 'string') return fallback
  return value.replace(/[ \t]+/g, ' ').trim().slice(0, max)
}

/**
 * POST /api/event/preview — pré-visualização do convite com os dados do evento
 * em rascunho (mesmo antes de guardar), usando o modelo ativo ou um indicado.
 */
eventRouter.post('/preview', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const current = await getEvent()
  const candidate: EventRecord = {
    ...current,
    name: previewText(body.name, current.name, 120) || current.name,
    hostName: previewText(body.hostName, current.hostName, 120) || current.hostName,
    coHostName: previewText(body.coHostName, current.coHostName, 120),
    date: typeof body.date === 'string' && body.date.trim() ? body.date.trim().slice(0, 10) : current.date,
    time: typeof body.time === 'string' && body.time.trim() ? body.time.trim().slice(0, 5) : current.time,
    venue: previewText(body.venue, current.venue, 160) || current.venue,
    address: previewText(body.address, current.address, 240),
    extraInfo: previewText(body.extraInfo, current.extraInfo, 1000),
  }

  const { templates } = await templatesStore.read()
  const template =
    (typeof body.templateId === 'string' ? templates.find((t) => t.id === body.templateId) : undefined) ??
    templates.find((t) => t.id === current.selectedTemplateId) ??
    templates.find((t) => t.builtIn) ??
    templates[0]
  if (!template) throw new AppError(400, 'no_template', 'Não existe nenhum modelo disponível para pré-visualização.')

  const buffer = await renderPreview({
    template,
    event: candidate,
    sampleGuestName: previewText(body.guestName, 'Nome do Convidado', 80) || 'Nome do Convidado',
    sampleTable: previewText(body.guestTable, '12', 20) || '12',
  })
  res.setHeader('Content-Type', 'image/png')
  res.setHeader('Cache-Control', 'no-store')
  res.send(buffer)
})

dashboardRouter.get('/', async (_req, res) => {
  res.json(await getDashboard())
})
