import fs from 'node:fs/promises'
import path from 'node:path'
import JSZip from 'jszip'
import type {
  EventRecord,
  GenerationJob,
  Guest,
  Invitation,
  TemplateRecord,
} from '../../shared/types.js'
import { INVITATION_STATUS_LABELS } from '../../shared/types.js'
import { APP_URL, EVENT_ID, STORAGE_DIR, generatedDirFor } from '../config.js'
import { generateId, generateToken } from '../lib/crypto.js'
import { toCsv } from '../lib/csv.js'
import { AppError } from '../lib/errors.js'
import { validateInvitation, validateInvitationsFile } from '../lib/validators.js'
import { addLog } from './logService.js'
import { renderInvitation } from './renderService.js'
import { eventStore, guestsStore, invitationsStore, templatesStore } from './stores.js'

function nowIso(): string {
  return new Date().toISOString()
}

function slugifyFileName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 44)
  return base || 'convidado'
}

/* ------------------------------------------------------------------ */
/* Fila de geração (evita geração concorrente para o mesmo convidado)  */
/* ------------------------------------------------------------------ */

let generationQueue: Promise<unknown> = Promise.resolve()

function withGenerationLock<R>(task: () => Promise<R>): Promise<R> {
  const run = generationQueue.then(task, task)
  generationQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/* ------------------------------------------------------------------ */
/* Leitura                                                             */
/* ------------------------------------------------------------------ */

export async function listInvitations(): Promise<Invitation[]> {
  const file = await invitationsStore.read()
  return file.invitations
}

export async function getInvitationOrThrow(id: string): Promise<Invitation> {
  const { invitations } = await invitationsStore.read()
  const invitation = invitations.find((inv) => inv.id === id)
  if (!invitation) throw new AppError(404, 'invitation_not_found', 'Convite não encontrado.')
  return invitation
}

/** Caminho absoluto seguro da imagem de um convite. */
export async function getInvitationImageFile(id: string): Promise<{ invitation: Invitation; filePath: string }> {
  const invitation = await getInvitationOrThrow(id)
  const base = path.resolve(STORAGE_DIR)
  const absolute = path.resolve(STORAGE_DIR, invitation.imagePath)
  if (!absolute.startsWith(base + path.sep)) {
    throw new AppError(400, 'invalid_path', 'Caminho de imagem inválido.')
  }
  try {
    await fs.access(absolute)
  } catch {
    throw new AppError(404, 'image_missing', 'A imagem deste convite não foi encontrada no armazenamento.')
  }
  return { invitation, filePath: absolute }
}

/* ------------------------------------------------------------------ */
/* Geração individual                                                  */
/* ------------------------------------------------------------------ */

/**
 * Gera um convite individual com token exclusivo e imagem PNG.
 * Regras: um único convite ativo/utilizado por convidado; token único.
 */
export async function generateInvitationForGuest(guestId: string, actor: string): Promise<Invitation> {
  return withGenerationLock(async () => {
    const event: EventRecord = await eventStore.read()
    if (!event.selectedTemplateId) {
      throw new AppError(400, 'template_not_selected', 'Seleccione um modelo de convite antes de gerar convites.')
    }
    const { templates } = await templatesStore.read()
    const template: TemplateRecord | undefined = templates.find((t) => t.id === event.selectedTemplateId)
    if (!template) {
      throw new AppError(400, 'template_not_found', 'O modelo seleccionado não existe. Seleccione outro modelo.')
    }

    const { guests } = await guestsStore.read()
    const guest: Guest | undefined = guests.find((g) => g.id === guestId)
    if (!guest) throw new AppError(404, 'guest_not_found', 'Convidado não encontrado.')
    if (guest.status === 'validated') {
      throw new AppError(409, 'guest_already_validated', 'Este convidado já tem uma entrada validada.')
    }

    const { invitations: existingAll } = await invitationsStore.read()
    const existing = existingAll.find(
      (inv) => inv.guestId === guestId && (inv.status === 'active' || inv.status === 'used'),
    )
    if (existing) {
      throw new AppError(
        409,
        'invitation_exists',
        'Este convidado já possui um convite ativo ou validado. Cancele o convite atual antes de gerar outro.',
      )
    }

    // Token exclusivo e imprevisível
    const usedTokens = new Set(existingAll.map((inv) => inv.token))
    let token = generateToken(24)
    while (usedTokens.has(token)) token = generateToken(24)
    const qrUrl = `${APP_URL}/validar/${token}`

    // Nome de ficheiro organizado; acrescenta sufixo se colidir
    const usedFiles = new Set(existingAll.map((inv) => inv.fileName.toLowerCase()))
    const baseName = `convite_${slugifyFileName(guest.name)}`
    let fileName = `${baseName}.png`
    if (usedFiles.has(fileName.toLowerCase())) fileName = `${baseName}_${token.slice(0, 6)}.png`

    const rendered = await renderInvitation({
      template,
      event,
      guestName: guest.name,
      guestTable: guest.table,
      qrPayload: qrUrl,
    })

    const dir = generatedDirFor(EVENT_ID)
    await fs.mkdir(dir, { recursive: true })
    const absolutePath = path.join(dir, fileName)
    await fs.writeFile(absolutePath, rendered.buffer)

    const now = nowIso()
    const invitation: Invitation = {
      id: generateId(),
      eventId: EVENT_ID,
      guestId,
      guestName: guest.name,
      token,
      templateId: template.id,
      templateName: template.name,
      fileName,
      imagePath: `generated/${EVENT_ID}/convites/${fileName}`,
      qrUrl,
      status: 'active',
      createdAt: now,
      usedAt: null,
      usedBy: null,
      cancelledAt: null,
    }
    validateInvitation(invitation)

    try {
      // Revalidação dentro da secção crítica do armazenamento
      await invitationsStore.update((draft) => {
        const clash = draft.invitations.find(
          (inv) => inv.guestId === guestId && (inv.status === 'active' || inv.status === 'used'),
        )
        if (clash) {
          throw new AppError(
            409,
            'invitation_exists',
            'Este convidado já possui um convite ativo ou validado.',
          )
        }
        if (draft.invitations.some((inv) => inv.token === token)) {
          throw new AppError(409, 'token_conflict', 'Ocorreu um conflito ao gerar o código único. Tente novamente.')
        }
        draft.invitations.push(invitation)
        draft.updatedAt = now
        validateInvitationsFile(draft)
      })

      await guestsStore.update((draft) => {
        const target = draft.guests.find((g) => g.id === guestId)
        if (target) {
          target.status = 'invitation_generated'
          target.updatedAt = now
        }
        draft.updatedAt = now
      })
    } catch (error) {
      // Limpeza do PNG se a gravação dos metadados falhar
      await fs.rm(absolutePath, { force: true }).catch(() => undefined)
      throw error
    }

    await addLog({
      type: 'invitation',
      action: 'invitation_generated',
      actor,
      message: `Convite gerado para "${guest.name}".`,
      meta: { invitationId: invitation.id, guestId, fileName },
    })

    return invitation
  })
}

/* ------------------------------------------------------------------ */
/* Tarefas de geração em massa (não bloqueiam o pedido HTTP)           */
/* ------------------------------------------------------------------ */

interface JobEntry {
  job: GenerationJob
  actor: string
}

const jobs = new Map<string, JobEntry>()

function publicJob(job: GenerationJob): GenerationJob {
  return structuredClone(job)
}

export function getGenerationJob(id: string): GenerationJob | null {
  const entry = jobs.get(id)
  return entry ? publicJob(entry.job) : null
}

export function startGenerationJob(guestIdsInput: unknown, actor: string): GenerationJob {
  if (!Array.isArray(guestIdsInput) || guestIdsInput.length === 0) {
    throw new AppError(400, 'no_guests_selected', 'Seleccione pelo menos um convidado.')
  }
  const guestIds = [...new Set(guestIdsInput.filter((id): id is string => typeof id === 'string' && id.length > 0))]
  if (guestIds.length === 0) throw new AppError(400, 'no_guests_selected', 'Seleccione pelo menos um convidado.')
  if (guestIds.length > 2000) throw new AppError(400, 'too_many_guests', 'Máximo de 2000 convidados por lote.')

  const job: GenerationJob = {
    id: generateId(),
    status: 'running',
    total: guestIds.length,
    done: 0,
    succeeded: 0,
    failed: 0,
    errors: [],
    createdIds: [],
    createdAt: nowIso(),
    finishedAt: null,
  }
  jobs.set(job.id, { job, actor })

  // Limita o histórico de tarefas em memória
  if (jobs.size > 60) {
    const oldest = [...jobs.keys()].slice(0, jobs.size - 60)
    for (const key of oldest) jobs.delete(key)
  }

  void (async () => {
    try {
      const { guests } = await guestsStore.read()
      const names = new Map(guests.map((g) => [g.id, g.name]))
      for (const guestId of guestIds) {
        try {
          const invitation = await generateInvitationForGuest(guestId, actor)
          job.succeeded += 1
          job.createdIds.push(invitation.id)
        } catch (error) {
          job.failed += 1
          if (job.errors.length < 200) {
            job.errors.push({
              guestId,
              guestName: names.get(guestId) ?? guestId,
              message: error instanceof Error ? error.message : 'Erro desconhecido ao gerar convite.',
            })
          }
        }
        job.done += 1
      }
      job.status = 'completed'
      job.finishedAt = nowIso()
      await addLog({
        type: 'invitation',
        action: 'bulk_generation_completed',
        actor,
        message: `Geração em massa concluída: ${job.succeeded} convite(s) gerado(s), ${job.failed} falha(s).`,
        meta: { total: job.total, succeeded: job.succeeded, failed: job.failed },
      })
    } catch (error) {
      job.status = 'failed'
      job.finishedAt = nowIso()
      if (job.errors.length < 200) {
        job.errors.push({
          guestId: '',
          guestName: '',
          message: error instanceof Error ? error.message : 'Falha inesperada na geração em massa.',
        })
      }
    }
  })()

  return publicJob(job)
}

/* ------------------------------------------------------------------ */
/* Cancelamento                                                        */
/* ------------------------------------------------------------------ */

export async function cancelInvitation(id: string, actor: string): Promise<Invitation> {
  const now = nowIso()
  let result: Invitation | null = null

  await invitationsStore.update((draft) => {
    const invitation = draft.invitations.find((inv) => inv.id === id)
    if (!invitation) throw new AppError(404, 'invitation_not_found', 'Convite não encontrado.')
    if (invitation.status === 'used') {
      throw new AppError(409, 'invitation_used', 'Não é possível cancelar um convite que já foi validado.')
    }
    if (invitation.status === 'cancelled') {
      throw new AppError(409, 'invitation_already_cancelled', 'Este convite já se encontra cancelado.')
    }
    invitation.status = 'cancelled'
    invitation.cancelledAt = now
    draft.updatedAt = now
    validateInvitationsFile(draft)
    result = structuredClone(invitation)
  })

  if (!result) throw new AppError(404, 'invitation_not_found', 'Convite não encontrado.')
  const cancelled: Invitation = result

  await guestsStore.update((draft) => {
    const guest = draft.guests.find((g) => g.id === cancelled.guestId)
    if (guest && guest.status !== 'validated') {
      guest.status = 'cancelled'
      guest.updatedAt = now
    }
    draft.updatedAt = now
  })

  await addLog({
    type: 'invitation',
    action: 'invitation_cancelled',
    actor,
    message: `Convite de "${cancelled.guestName}" cancelado.`,
    meta: { invitationId: id, guestId: cancelled.guestId },
  })
  return cancelled
}

/* ------------------------------------------------------------------ */
/* Downloads e exportações                                             */
/* ------------------------------------------------------------------ */

export async function buildInvitationsZip(idsInput: unknown): Promise<{ buffer: Buffer; count: number }> {
  const { invitations } = await invitationsStore.read()
  let selected = invitations
  if (Array.isArray(idsInput) && idsInput.length > 0) {
    const ids = new Set(idsInput.filter((id): id is string => typeof id === 'string'))
    selected = invitations.filter((inv) => ids.has(inv.id))
  }
  if (selected.length === 0) {
    throw new AppError(400, 'nothing_to_download', 'Não existem convites disponíveis para descarregar.')
  }

  const zip = new JSZip()
  const usedNames = new Set<string>()
  let count = 0
  for (const invitation of selected) {
    const base = path.resolve(STORAGE_DIR)
    const absolute = path.resolve(STORAGE_DIR, invitation.imagePath)
    if (!absolute.startsWith(base + path.sep)) continue
    let data: Buffer
    try {
      data = await fs.readFile(absolute)
    } catch {
      continue
    }
    let zipName = invitation.fileName
    let n = 2
    while (usedNames.has(zipName.toLowerCase())) {
      zipName = invitation.fileName.replace(/\.png$/i, `_${n}.png`)
      n += 1
    }
    usedNames.add(zipName.toLowerCase())
    zip.file(zipName, data)
    count += 1
  }
  if (count === 0) {
    throw new AppError(400, 'nothing_to_download', 'Nenhuma imagem de convite foi encontrada no armazenamento.')
  }
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  return { buffer, count }
}

export async function exportInvitationsCsv(): Promise<string> {
  const { invitations } = await invitationsStore.read()
  const sorted = [...invitations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const rows: Array<Array<string | number | null | undefined>> = [
    ['Convidado', 'Modelo', 'Estado', 'Código', 'Ficheiro', 'Gerado em', 'Validado em', 'Validado por'],
  ]
  for (const inv of sorted) {
    rows.push([
      inv.guestName,
      inv.templateName,
      INVITATION_STATUS_LABELS[inv.status],
      inv.token,
      inv.fileName,
      inv.createdAt,
      inv.usedAt ?? '',
      inv.usedBy ?? '',
    ])
  }
  return toCsv(rows)
}
