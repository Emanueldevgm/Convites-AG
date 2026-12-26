import type { EventRecord } from '../../shared/types.js'
import { AppError } from '../lib/errors.js'
import { validateEventRecord } from '../lib/validators.js'
import { addLog } from './logService.js'
import { eventStore } from './stores.js'

export interface EventInput {
  name?: unknown
  hostName?: unknown
  coHostName?: unknown
  date?: unknown
  time?: unknown
  venue?: unknown
  address?: unknown
  extraInfo?: unknown
}

export async function getEvent(): Promise<EventRecord> {
  return eventStore.read()
}

function invalidEvent(message: string): never {
  throw new AppError(400, 'invalid_event', message)
}

function textField(value: unknown, label: string, max: number, required: boolean): string {
  if (value === undefined || value === null) {
    if (required) invalidEvent(`${label} é obrigatório.`)
    return ''
  }
  if (typeof value !== 'string') invalidEvent(`${label} deve ser texto.`)
  const cleaned = value.replace(/[ \t]+/g, ' ').trim()
  if (required && cleaned.length === 0) invalidEvent(`${label} é obrigatório.`)
  if (cleaned.length > max) invalidEvent(`${label} deve ter no máximo ${max} caracteres.`)
  return cleaned
}

function isValidDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** Atualiza os dados do evento (sem necessidade de recriar a plataforma). */
export async function updateEvent(input: EventInput, actor: string): Promise<EventRecord> {
  const current = await eventStore.read()

  const name = textField(input.name ?? current.name, 'Nome do evento', 120, true)
  const hostName = textField(input.hostName ?? current.hostName, 'Nome do anfitrião', 120, true)
  const coHostName = textField(input.coHostName ?? current.coHostName, 'Nome da co-anfitriã', 120, false)
  const date = textField(input.date ?? current.date, 'Data', 10, true)
  const time = textField(input.time ?? current.time, 'Horário', 5, true)
  const venue = textField(input.venue ?? current.venue, 'Local', 160, true)
  const address = textField(input.address ?? current.address, 'Endereço', 240, false)
  const extraInfo = textField(input.extraInfo ?? current.extraInfo, 'Informação adicional', 1000, false)

  if (!isValidDate(date)) invalidEvent('Data inválida. Utilize o formato AAAA-MM-DD.')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) invalidEvent('Horário inválido. Utilize o formato HH:MM.')

  const updated: EventRecord = {
    ...current,
    name,
    hostName,
    coHostName,
    date,
    time,
    venue,
    address,
    extraInfo,
    updatedAt: new Date().toISOString(),
  }
  try {
    validateEventRecord(updated)
  } catch (error) {
    throw new AppError(400, 'invalid_event', error instanceof Error ? error.message : 'Dados do evento inválidos.')
  }
  await eventStore.replace(updated)
  await addLog({
    type: 'event',
    action: 'event_updated',
    actor,
    message: 'Dados do evento actualizados.',
    meta: { name, date, time },
  })
  return updated
}
