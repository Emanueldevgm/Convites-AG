import { Router } from 'express'
import type { Invitation } from '../../shared/types.js'
import { AppError } from '../lib/errors.js'
import {
  buildInvitationsZip,
  cancelInvitation,
  exportInvitationsCsv,
  getGenerationJob,
  getInvitationImageFile,
  listInvitations,
  startGenerationJob,
} from '../services/invitationService.js'

export const invitationRouter = Router()

/** GET /api/invitations?status=&search= */
invitationRouter.get('/', async (req, res) => {
  const search = String(req.query.search ?? '').trim().toLowerCase()
  const status = String(req.query.status ?? '').trim()
  let list: Invitation[] = await listInvitations()
  if (status && status !== 'all') list = list.filter((inv) => inv.status === status)
  if (search) {
    list = list.filter(
      (inv) =>
        inv.guestName.toLowerCase().includes(search) ||
        inv.fileName.toLowerCase().includes(search) ||
        inv.token.toLowerCase().includes(search) ||
        inv.templateName.toLowerCase().includes(search),
    )
  }
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  res.json({ invitations: list })
})

/** GET /api/invitations/export.csv */
invitationRouter.get('/export.csv', async (_req, res) => {
  const csv = await exportInvitationsCsv()
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="convites.csv"')
  res.send(csv)
})

/** POST /api/invitations/download-zip — ZIP com os PNGs selecionados (ou todos). */
invitationRouter.post('/download-zip', async (req, res) => {
  const { ids } = (req.body ?? {}) as { ids?: unknown }
  const { buffer, count } = await buildInvitationsZip(ids)
  res.setHeader('Content-Type', 'application/zip')
  res.setHeader('Content-Disposition', `attachment; filename="convites_${count}.zip"`)
  res.setHeader('Content-Length', String(buffer.length))
  res.send(buffer)
})

/** POST /api/invitations/generate — inicia tarefa de geração em massa (não bloqueia). */
invitationRouter.post('/generate', async (req, res) => {
  const auth = req.auth!
  const { guestIds } = (req.body ?? {}) as { guestIds?: unknown }
  const job = startGenerationJob(guestIds, auth.user.username)
  res.status(202).json({ job })
})

/** GET /api/invitations/jobs/:id — progresso da tarefa de geração. */
invitationRouter.get('/jobs/:id', (req, res) => {
  const job = getGenerationJob(String(req.params.id))
  if (!job) {
    throw new AppError(404, 'job_not_found', 'Tarefa de geração não encontrada ou já expirada.')
  }
  res.json({ job })
})

/** GET /api/invitations/:id/image — PNG inline (apenas autenticado). */
invitationRouter.get('/:id/image', async (req, res) => {
  const { invitation, filePath } = await getInvitationImageFile(String(req.params.id))
  res.setHeader('Content-Type', 'image/png')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Disposition', `inline; filename="${invitation.fileName}"`)
  res.sendFile(filePath)
})

/** GET /api/invitations/:id/download — descarrega o PNG do convite. */
invitationRouter.get('/:id/download', async (req, res) => {
  const { invitation, filePath } = await getInvitationImageFile(String(req.params.id))
  res.setHeader('Content-Type', 'image/png')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Disposition', `attachment; filename="${invitation.fileName}"`)
  res.sendFile(filePath)
})

/** POST /api/invitations/:id/cancel */
invitationRouter.post('/:id/cancel', async (req, res) => {
  const auth = req.auth!
  const invitation = await cancelInvitation(String(req.params.id), auth.user.username)
  res.json({ invitation })
})
