import { Router } from 'express'
import type { Guest, GuestRow, Invitation, InvitationStatus } from '../../shared/types.js'
import { AppError } from '../lib/errors.js'
import {
  addGuest,
  deleteGuest,
  exportGuestsCsv,
  guestsCsvTemplate,
  importGuests,
  listGuests,
  previewGuestsImport,
  updateGuest,
} from '../services/guestService.js'
import { invitationsStore } from '../services/stores.js'

export const guestRouter = Router()

const PRIORITY: Record<InvitationStatus, number> = { used: 3, active: 2, cancelled: 1 }

function invitationSummary(invitations: Invitation[]): GuestRow['invitation'] {
  if (invitations.length === 0) return null
  const best = [...invitations].sort((a, b) => {
    const p = PRIORITY[b.status] - PRIORITY[a.status]
    return p !== 0 ? p : b.createdAt.localeCompare(a.createdAt)
  })[0]
  return {
    id: best.id,
    status: best.status,
    fileName: best.fileName,
    createdAt: best.createdAt,
    usedAt: best.usedAt,
    token: best.token,
  }
}

/** GET /api/guests?search=&status= */
guestRouter.get('/', async (req, res) => {
  const [guests, invitationsFile] = await Promise.all([listGuests(), invitationsStore.read()])
  const search = String(req.query.search ?? '').trim().toLowerCase()
  const status = String(req.query.status ?? '').trim()

  const byGuest = new Map<string, Invitation[]>()
  for (const inv of invitationsFile.invitations) {
    const list = byGuest.get(inv.guestId) ?? []
    list.push(inv)
    byGuest.set(inv.guestId, list)
  }

  let rows: GuestRow[] = guests.map((guest: Guest) => ({
    ...guest,
    invitation: invitationSummary(byGuest.get(guest.id) ?? []),
  }))

  if (status && status !== 'all') {
    rows = rows.filter((row) => row.status === status)
  }
  if (search) {
    const digits = search.replace(/\D/g, '')
    rows = rows.filter((row) => {
      if (row.name.toLowerCase().includes(search)) return true
      if (row.phone.toLowerCase().includes(search)) return true
      if (row.table.toLowerCase().includes(search)) return true
      if (digits.length >= 3 && row.phone.replace(/\D/g, '').includes(digits)) return true
      return false
    })
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, 'pt'))
  res.json({ guests: rows })
})

/** GET /api/guests/template.csv — modelo para importação em massa. */
guestRouter.get('/template.csv', (_req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="modelo-convidados.csv"')
  res.send(guestsCsvTemplate())
})

/** GET /api/guests/export.csv — exportação completa com estado e código. */
guestRouter.get('/export.csv', async (_req, res) => {
  const csv = await exportGuestsCsv()
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="convidados.csv"')
  res.send(csv)
})

/** POST /api/guests/import/preview — analisa CSV e devolve pré-visualização (não grava). */
guestRouter.post('/import/preview', async (req, res) => {
  const { csv } = (req.body ?? {}) as { csv?: unknown }
  if (typeof csv !== 'string') throw new AppError(400, 'invalid_csv', 'Envie o conteúdo de um ficheiro CSV.')
  res.json({ preview: await previewGuestsImport(csv) })
})

/** POST /api/guests/import/confirm — confirma a importação (revalidada no servidor). */
guestRouter.post('/import/confirm', async (req, res) => {
  const auth = req.auth!
  const { rows } = (req.body ?? {}) as { rows?: unknown }
  const result = await importGuests(rows, auth.user.username)
  res.status(201).json({ result })
})

/** POST /api/guests — adiciona um convidado. */
guestRouter.post('/', async (req, res) => {
  const auth = req.auth!
  const guest = await addGuest((req.body ?? {}) as Record<string, unknown>, auth.user.username)
  res.status(201).json({ guest })
})

/** PUT /api/guests/:id */
guestRouter.put('/:id', async (req, res) => {
  const auth = req.auth!
  const guest = await updateGuest(String(req.params.id), (req.body ?? {}) as Record<string, unknown>, auth.user.username)
  res.json({ guest })
})

/** DELETE /api/guests/:id */
guestRouter.delete('/:id', async (req, res) => {
  const auth = req.auth!
  await deleteGuest(String(req.params.id), auth.user.username)
  res.json({ ok: true })
})
