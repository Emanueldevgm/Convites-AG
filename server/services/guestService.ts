import type { EventFile, Guest, GuestStatus, ImportPreview, ImportRow, Invitation } from '../../shared/types.js'
import { GUEST_STATUS_LABELS, INVITATION_STATUS_LABELS } from '../../shared/types.js'
import { EVENT_ID, STORAGE_DIR } from '../config.js'
import { generateId } from '../lib/crypto.js'
import { detectDelimiter, parseCsv, toCsv } from '../lib/csv.js'
import { AppError } from '../lib/errors.js'
import { cleanGuestName, normalizeName, validateGuest, validateGuestsFile } from '../lib/validators.js'
import fs from 'node:fs/promises'
import path from 'node:path'
import { addLog } from './logService.js'
import { guestsStore, invitationsStore } from './stores.js'

function nowIso(): string {
  return new Date().toISOString()
}

function optionalText(value: unknown, max: number): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  return String(value).replace(/[ \t]+/g, ' ').trim().slice(0, max)
}

interface ValidatedName {
  name: string
  normalizedName: string
}

/** Remove prefixos redundantes ("Mesa 1" → "1") para evitar "Mesa Mesa 1" no painel e no convite. */
function cleanTable(value: unknown): string {
  const raw = optionalText(value, 60)
  const stripped = raw.replace(/^(?:mesa|lugar|table)\b[\s.:\-–]*/i, '').trim()
  return stripped || raw
}

function validateName(raw: unknown): ValidatedName {
  if (typeof raw !== 'string') throw new AppError(400, 'invalid_name', 'O nome do convidado é obrigatório.')
  const name = cleanGuestName(raw)
  if (name.length < 2) throw new AppError(400, 'invalid_name', 'O nome deve ter pelo menos 2 caracteres.')
  if (name.length > 160) throw new AppError(400, 'invalid_name', 'O nome deve ter no máximo 160 caracteres.')
  if (!/[A-Za-zÀ-ÿ]/.test(name)) throw new AppError(400, 'invalid_name', 'O nome deve conter letras.')
  const normalizedName = normalizeName(name)
  if (normalizedName.length < 2) throw new AppError(400, 'invalid_name', 'O nome indicado não é válido.')
  return { name, normalizedName }
}

export async function listGuests(): Promise<Guest[]> {
  const file = await guestsStore.read()
  return file.guests
}

/* ------------------------------------------------------------------ */
/* Adicionar / editar / eliminar                                       */
/* ------------------------------------------------------------------ */

export interface GuestInput {
  name?: unknown
  phone?: unknown
  note?: unknown
  table?: unknown
}

export async function addGuest(input: GuestInput, actor: string): Promise<Guest> {
  const { name, normalizedName } = validateName(input.name)
  const phone = optionalText(input.phone, 40)
  const note = optionalText(input.note, 400)
  const table = cleanTable(input.table)

  const now = nowIso()
  const guest: Guest = {
    id: generateId(),
    eventId: EVENT_ID,
    name,
    normalizedName,
    phone,
    note,
    table,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  }
  validateGuest(guest)

  await guestsStore.update((draft) => {
    if (draft.guests.some((g) => g.normalizedName === normalizedName)) {
      throw new AppError(409, 'duplicate_guest', `Já existe um convidado com o nome "${name}".`)
    }
    draft.guests.push(guest)
    draft.updatedAt = now
    validateGuestsFile(draft)
  })

  await addLog({
    type: 'guest',
    action: 'guest_added',
    actor,
    message: `Convidado "${name}" adicionado.`,
    meta: { guestId: guest.id },
  })
  return guest
}

export async function updateGuest(id: string, patch: GuestInput, actor: string): Promise<Guest> {
  const now = nowIso()
  let updated: Guest | null = null
  let nameChanged = false

  await guestsStore.update((draft) => {
    const guest = draft.guests.find((g) => g.id === id)
    if (!guest) throw new AppError(404, 'guest_not_found', 'Convidado não encontrado.')
    const before = guest.name
    if (patch.name !== undefined) {
      const validated = validateName(patch.name)
      if (draft.guests.some((g) => g.id !== id && g.normalizedName === validated.normalizedName)) {
        throw new AppError(409, 'duplicate_guest', `Já existe outro convidado com o nome "${validated.name}".`)
      }
      guest.name = validated.name
      guest.normalizedName = validated.normalizedName
    }
    if (patch.phone !== undefined) guest.phone = optionalText(patch.phone, 40)
    if (patch.note !== undefined) guest.note = optionalText(patch.note, 400)
    if (patch.table !== undefined) guest.table = cleanTable(patch.table)
    guest.updatedAt = now
    nameChanged = guest.name !== before
    draft.updatedAt = now
    validateGuestsFile(draft)
    updated = structuredClone(guest)
  })

  if (!updated) throw new AppError(404, 'guest_not_found', 'Convidado não encontrado.')
  const finalGuest: Guest = updated

  if (nameChanged) {
    await invitationsStore.update((draft) => {
      let changed = false
      for (const inv of draft.invitations) {
        if (inv.guestId === id) {
          inv.guestName = finalGuest.name
          changed = true
        }
      }
      if (changed) draft.updatedAt = nowIso()
    })
  }

  await addLog({
    type: 'guest',
    action: 'guest_updated',
    actor,
    message: `Convidado "${finalGuest.name}" actualizado.`,
    meta: { guestId: id },
  })
  return finalGuest
}

export async function deleteGuest(id: string, actor: string): Promise<void> {
  const { guests } = await guestsStore.read()
  const guest = guests.find((g) => g.id === id)
  if (!guest) throw new AppError(404, 'guest_not_found', 'Convidado não encontrado.')

  const { invitations } = await invitationsStore.read()
  const related = invitations.filter((inv) => inv.guestId === id)
  if (related.some((inv) => inv.status === 'active')) {
    throw new AppError(
      409,
      'guest_has_active_invitation',
      'Este convidado tem um convite ativo. Cancele o convite antes de eliminar o convidado.',
    )
  }
  if (related.some((inv) => inv.status === 'used')) {
    throw new AppError(409, 'guest_already_validated', 'Este convidado já tem uma entrada validada e não pode ser eliminado.')
  }

  const cancelled = related.filter((inv) => inv.status === 'cancelled')
  if (cancelled.length > 0) {
    await invitationsStore.update((draft) => {
      draft.invitations = draft.invitations.filter((inv) => inv.guestId !== id || inv.status !== 'cancelled')
      draft.updatedAt = nowIso()
    })
    for (const inv of cancelled) {
      const imageFile = path.resolve(STORAGE_DIR, inv.imagePath)
      if (imageFile.startsWith(path.resolve(STORAGE_DIR) + path.sep)) {
        await fs.rm(imageFile, { force: true }).catch(() => undefined)
      }
    }
  }

  await guestsStore.update((draft) => {
    draft.guests = draft.guests.filter((g) => g.id !== id)
    draft.updatedAt = nowIso()
    validateGuestsFile(draft)
  })

  await addLog({
    type: 'guest',
    action: 'guest_deleted',
    actor,
    message: `Convidado "${guest.name}" eliminado.`,
    meta: { guestId: id },
  })
}

/* ------------------------------------------------------------------ */
/* Importação CSV                                                      */
/* ------------------------------------------------------------------ */

const HEADER_SYNONYMS: Record<string, 'name' | 'phone' | 'table' | 'note'> = {
  nome: 'name',
  nomes: 'name',
  nomecompleto: 'name',
  name: 'name',
  convidado: 'name',
  convidada: 'name',
  convidados: 'name',
  guest: 'name',
  guests: 'name',
  telefone: 'phone',
  telemovel: 'phone',
  contacto: 'phone',
  contactos: 'phone',
  phone: 'phone',
  celular: 'phone',
  whatsapp: 'phone',
  numero: 'phone',
  mesa: 'table',
  mesas: 'table',
  table: 'table',
  observacao: 'note',
  observacoes: 'note',
  nota: 'note',
  notas: 'note',
  obs: 'note',
  note: 'note',
  notes: 'note',
  comentario: 'note',
  comentarios: 'note',
}

function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function importNameCheck(raw: string): { ok: true; normalized: string; name: string } | { ok: false; reason: string } {
  const name = cleanGuestName(raw)
  if (!name) return { ok: false, reason: 'Nome em falta.' }
  if (name.length < 2) return { ok: false, reason: 'Nome demasiado curto.' }
  if (name.length > 160) return { ok: false, reason: 'Nome demasiado longo (máximo 160 caracteres).' }
  if (!/[A-Za-zÀ-ÿ]/.test(name)) return { ok: false, reason: 'O nome deve conter letras.' }
  const normalized = normalizeName(name)
  if (normalized.length < 2) return { ok: false, reason: 'Nome inválido.' }
  return { ok: true, normalized, name }
}

/** Analisa um CSV e devolve uma pré-visualização com deteção de duplicados (sem gravar). */
export async function previewGuestsImport(csvText: string): Promise<ImportPreview> {
  if (typeof csvText !== 'string' || csvText.trim().length === 0) {
    throw new AppError(400, 'empty_csv', 'O ficheiro CSV está vazio.')
  }
  if (csvText.length > 3_000_000) {
    throw new AppError(413, 'csv_too_large', 'O ficheiro CSV é demasiado grande.')
  }
  const delimiter = detectDelimiter(csvText)
  const matrix = parseCsv(csvText, delimiter)
  if (matrix.length === 0) throw new AppError(400, 'empty_csv', 'O ficheiro CSV não contém linhas.')

  const firstRow = matrix[0]
  const headerMap: Partial<Record<'name' | 'phone' | 'table' | 'note', number>> = {}
  const mappedHeaders = firstRow.map((cell) => HEADER_SYNONYMS[normalizeHeader(cell)])
  const hasHeader = mappedHeaders.some((role) => role === 'name')
  let dataRows: string[][]
  let headersDetected = false

  if (hasHeader) {
    mappedHeaders.forEach((role, index) => {
      if (role && headerMap[role] === undefined) headerMap[role] = index
    })
    headersDetected = true
    dataRows = matrix.slice(1)
  } else {
    headerMap.name = 0
    headerMap.phone = 1
    headerMap.table = 2
    headerMap.note = 3
    dataRows = matrix
  }

  if (dataRows.length === 0) {
    throw new AppError(400, 'empty_csv', 'O ficheiro CSV não contém convidados.')
  }
  if (dataRows.length > 5000) {
    throw new AppError(413, 'too_many_rows', 'O ficheiro CSV excede o limite de 5000 linhas.')
  }

  const { guests } = await guestsStore.read()
  const existing = new Set(guests.map((g) => g.normalizedName))
  const seenInFile = new Set<string>()
  const offset = headersDetected ? 2 : 1

  const rows: ImportRow[] = dataRows.map((row, index) => {
    const cell = (role: 'name' | 'phone' | 'table' | 'note'): string => {
      const col = headerMap[role]
      return col !== undefined && col < row.length ? (row[col] ?? '') : ''
    }
    const nameRaw = cell('name')
    const check = importNameCheck(nameRaw)
    const normalized = check.ok ? check.normalized : null
    const duplicateExisting = normalized !== null && existing.has(normalized)
    const duplicateInFile = normalized !== null && seenInFile.has(normalized)
    if (normalized) seenInFile.add(normalized)
    return {
      rowNumber: offset + index,
      name: check.ok ? check.name : cleanGuestName(nameRaw),
      phone: cell('phone').replace(/[ \t]+/g, ' ').trim().slice(0, 40),
      table: cell('table').replace(/[ \t]+/g, ' ').trim().slice(0, 60),
      note: cell('note').replace(/[ \t]+/g, ' ').trim().slice(0, 400),
      valid: check.ok,
      reason: check.ok ? null : check.reason,
      duplicateExisting,
      duplicateInFile,
    }
  })

  return {
    rows,
    totalRows: rows.length,
    validRows: rows.filter((r) => r.valid).length,
    duplicateRows: rows.filter((r) => r.duplicateExisting || r.duplicateInFile).length,
    invalidRows: rows.filter((r) => !r.valid).length,
    delimiter,
    headersDetected,
  }
}

export interface ImportConfirmRow {
  name?: unknown
  phone?: unknown
  table?: unknown
  note?: unknown
}

export interface ImportConfirmResult {
  added: number
  skipped: number
  errors: Array<{ rowNumber: number; name: string; reason: string }>
}

/** Confirma a importação em massa (revalida tudo no servidor e ignora duplicados). */
export async function importGuests(rowsInput: unknown, actor: string): Promise<ImportConfirmResult> {
  if (!Array.isArray(rowsInput)) throw new AppError(400, 'invalid_rows', 'Lista de convidados inválida.')
  if (rowsInput.length === 0) throw new AppError(400, 'invalid_rows', 'Não há convidados para importar.')
  if (rowsInput.length > 5000) throw new AppError(413, 'too_many_rows', 'Máximo de 5000 convidados por importação.')

  const now = nowIso()
  const result: ImportConfirmResult = { added: 0, skipped: 0, errors: [] }

  await guestsStore.update((draft: EventFile) => {
    result.added = 0
    result.skipped = 0
    result.errors = []
    const seen = new Set(draft.guests.map((g) => g.normalizedName))

    rowsInput.forEach((raw, index) => {
      const row = (raw ?? {}) as ImportConfirmRow
      const rawName = typeof row.name === 'string' ? row.name : ''
      const check = importNameCheck(rawName)
      if (!check.ok) {
        result.skipped += 1
        if (result.errors.length < 100) {
          result.errors.push({ rowNumber: index + 1, name: cleanGuestName(rawName), reason: check.reason })
        }
        return
      }
      if (seen.has(check.normalized)) {
        result.skipped += 1
        if (result.errors.length < 100) {
          result.errors.push({ rowNumber: index + 1, name: check.name, reason: 'Nome duplicado (já existe ou repetido na lista).' })
        }
        return
      }
      seen.add(check.normalized)
      const guest: Guest = {
        id: generateId(),
        eventId: EVENT_ID,
        name: check.name,
        normalizedName: check.normalized,
        phone: optionalText(row.phone, 40),
        table: cleanTable(row.table),
        note: optionalText(row.note, 400),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      }
      validateGuest(guest)
      draft.guests.push(guest)
      result.added += 1
    })
    draft.updatedAt = now
    validateGuestsFile(draft)
  })

  await addLog({
    type: 'guest',
    action: 'guests_imported',
    actor,
    message: `Importação de convidados: ${result.added} adicionados, ${result.skipped} ignorados.`,
    meta: { added: result.added, skipped: result.skipped },
  })
  return result
}

/* ------------------------------------------------------------------ */
/* Exportações                                                         */
/* ------------------------------------------------------------------ */

export function guestsCsvTemplate(): string {
  return toCsv([
    ['nome', 'telefone', 'mesa', 'observacao'],
    ['João Manuel', '', '1', ''],
    ['Maria dos Santos', '', '2', ''],
  ])
}

export async function exportGuestsCsv(): Promise<string> {
  const { guests } = await guestsStore.read()
  const { invitations } = await invitationsStore.read()
  const byGuest = new Map<string, Invitation[]>()
  for (const inv of invitations) {
    const list = byGuest.get(inv.guestId) ?? []
    list.push(inv)
    byGuest.set(inv.guestId, list)
  }
  const priority: Record<Invitation['status'], number> = { used: 3, active: 2, cancelled: 1 }
  const latestFor = (guestId: string): Invitation | null => {
    const list = (byGuest.get(guestId) ?? []).slice().sort((a, b) => {
      const p = priority[b.status] - priority[a.status]
      return p !== 0 ? p : b.createdAt.localeCompare(a.createdAt)
    })
    return list[0] ?? null
  }

  const rows: Array<Array<string | number | null | undefined>> = [
    ['Nome', 'Telefone', 'Mesa', 'Observação', 'Estado', 'Estado do convite', 'Ficheiro', 'Código', 'Criado em', 'Validado em'],
  ]
  for (const guest of guests) {
    const inv = latestFor(guest.id)
    rows.push([
      guest.name,
      guest.phone,
      guest.table,
      guest.note,
      GUEST_STATUS_LABELS[guest.status],
      inv ? INVITATION_STATUS_LABELS[inv.status] : 'Sem convite',
      inv?.fileName ?? '',
      inv?.token ?? '',
      guest.createdAt,
      inv?.usedAt ?? '',
    ])
  }
  return toCsv(rows)
}

/* ------------------------------------------------------------------ */
/* Reconciliação de estados                                            */
/* ------------------------------------------------------------------ */

/**
 * Garante que o estado de cada convidado está coerente com os convites emitidos.
 * Executado no arranque e após restauro de backups.
 */
export async function reconcileGuestStatuses(): Promise<number> {
  const { guests } = await guestsStore.read()
  const { invitations } = await invitationsStore.read()
  const now = nowIso()

  const desired = new Map<string, GuestStatus>()
  for (const guest of guests) {
    const related = invitations.filter((inv) => inv.guestId === guest.id)
    let status: GuestStatus = 'pending'
    if (related.some((inv) => inv.status === 'used')) status = 'validated'
    else if (related.some((inv) => inv.status === 'active')) status = 'invitation_generated'
    else if (related.some((inv) => inv.status === 'cancelled')) status = 'cancelled'
    desired.set(guest.id, status)
  }

  let changed = 0
  for (const guest of guests) {
    if (desired.get(guest.id) !== guest.status) changed += 1
  }
  if (changed === 0) return 0

  await guestsStore.update((draft) => {
    for (const guest of draft.guests) {
      const status = desired.get(guest.id)
      if (status && guest.status !== status) {
        guest.status = status
        guest.updatedAt = now
      }
    }
    draft.updatedAt = now
    validateGuestsFile(draft)
  })
  return changed
}
