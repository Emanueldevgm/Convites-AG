import type {
  DashboardData,
  DashboardStats,
  EventRecord,
  Guest,
  Invitation,
  ReportData,
  TemplateRecord,
} from '../../shared/types.js'
import { listLogs } from './logService.js'
import { eventStore, guestsStore, invitationsStore, templatesStore } from './stores.js'

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export function computeStats(guests: Guest[], invitations: Invitation[]): DashboardStats {
  const totalGuests = guests.length
  const pendingGuests = guests.filter((g) => g.status === 'pending').length
  const cancelledGuests = guests.filter((g) => g.status === 'cancelled').length
  const usedGuests = guests.filter((g) => g.status === 'validated').length
  const generatedNotUsedGuests = guests.filter((g) => g.status === 'invitation_generated').length

  const totalInvitations = invitations.length
  const activeInvitations = invitations.filter((i) => i.status === 'active').length
  const usedInvitations = invitations.filter((i) => i.status === 'used').length
  const cancelledInvitations = invitations.filter((i) => i.status === 'cancelled').length

  const validIssued = activeInvitations + usedInvitations
  return {
    totalGuests,
    pendingGuests,
    totalInvitations,
    activeInvitations,
    usedInvitations,
    cancelledInvitations,
    cancelledGuests,
    usedGuests,
    generatedNotUsedGuests,
    attendanceRate: totalGuests > 0 ? round1((usedGuests / totalGuests) * 100) : 0,
    usageRate: validIssued > 0 ? round1((usedInvitations / validIssued) * 100) : 0,
  }
}

function localDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function activityByDay(invitations: Invitation[], days = 14): Array<{ date: string; issued: number; validated: number }> {
  const result: Array<{ date: string; issued: number; validated: number }> = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const keys: string[] = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = localDateKey(d)
    keys.push(key)
    result.push({ date: key, issued: 0, validated: 0 })
  }
  const index = new Map(keys.map((key, i) => [key, i]))
  for (const inv of invitations) {
    const issuedKey = localDateKey(new Date(inv.createdAt))
    const issuedIndex = index.get(issuedKey)
    if (issuedIndex !== undefined) result[issuedIndex].issued += 1
    if (inv.usedAt) {
      const usedKey = localDateKey(new Date(inv.usedAt))
      const usedIndex = index.get(usedKey)
      if (usedIndex !== undefined) result[usedIndex].validated += 1
    }
  }
  return result
}

export async function getDashboard(): Promise<DashboardData> {
  const [event, guestsFile, invitationsFile, templatesFile, recentLogs] = await Promise.all([
    eventStore.read(),
    guestsStore.read(),
    invitationsStore.read(),
    templatesStore.read(),
    listLogs(8),
  ])
  const invitations = invitationsFile.invitations
  const stats = computeStats(guestsFile.guests, invitations)
  const sortedByCreated = [...invitations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const recentInvitations = sortedByCreated.slice(0, 6)
  const recentValidations = invitations
    .filter((i) => i.status === 'used' && i.usedAt)
    .sort((a, b) => (b.usedAt ?? '').localeCompare(a.usedAt ?? ''))
    .slice(0, 6)

  return {
    stats,
    event,
    selectedTemplate:
      templatesFile.templates.find((t) => t.id === event.selectedTemplateId) ?? null,
    recentLogs,
    recentInvitations,
    recentValidations,
    activityByDay: activityByDay(invitations),
  }
}

export async function getReport(): Promise<ReportData> {
  const [event, guestsFile, invitationsFile, templatesFile] = await Promise.all([
    eventStore.read(),
    guestsStore.read(),
    invitationsStore.read(),
    templatesStore.read(),
  ])
  const invitations = invitationsFile.invitations
  const guests = guestsFile.guests
  const stats = computeStats(guests, invitations)

  const byTemplateMap = new Map<
    string,
    { templateId: string; templateName: string; issued: number; used: number; active: number; cancelled: number; usageRate: number }
  >()
  for (const template of templatesFile.templates as TemplateRecord[]) {
    byTemplateMap.set(template.id, {
      templateId: template.id,
      templateName: template.name,
      issued: 0,
      used: 0,
      active: 0,
      cancelled: 0,
      usageRate: 0,
    })
  }
  for (const inv of invitations) {
    let row = byTemplateMap.get(inv.templateId)
    if (!row) {
      row = {
        templateId: inv.templateId,
        templateName: inv.templateName,
        issued: 0,
        used: 0,
        active: 0,
        cancelled: 0,
        usageRate: 0,
      }
      byTemplateMap.set(inv.templateId, row)
    }
    row.issued += 1
    if (inv.status === 'used') row.used += 1
    else if (inv.status === 'active') row.active += 1
    else if (inv.status === 'cancelled') row.cancelled += 1
  }
  const byTemplate = [...byTemplateMap.values()].map((row) => {
    const valid = row.used + row.active
    return { ...row, usageRate: valid > 0 ? round1((row.used / valid) * 100) : 0 }
  })

  const guestsWithValidInvite = new Set(
    invitations.filter((i) => i.status === 'active' || i.status === 'used').map((i) => i.guestId),
  )
  const guestsWithoutInvitation = guests.filter((g) => !guestsWithValidInvite.has(g.id)).length

  const validations = invitations
    .filter((i) => i.status === 'used' && i.usedAt)
    .sort((a, b) => (b.usedAt ?? '').localeCompare(a.usedAt ?? ''))

  return {
    stats,
    event: event as EventRecord,
    byTemplate,
    validations,
    guestsWithoutInvitation,
  }
}

export function reportCsvRows(report: ReportData): string[][] {
  return [
    ['Relatório do Evento', report.event.name],
    ['Data do evento', `${report.event.date} ${report.event.time}`.trim()],
    ['Local', `${report.event.venue}${report.event.address ? ` — ${report.event.address}` : ''}`],
    [],
    ['Indicador', 'Valor'],
    ['Total de convidados', String(report.stats.totalGuests)],
    ['Convidados pendentes (sem convite)', String(report.guestsWithoutInvitation)],
    ['Convites emitidos (total)', String(report.stats.totalInvitations)],
    ['Convites válidos não utilizados', String(report.stats.activeInvitations)],
    ['Convites validados', String(report.stats.usedInvitations)],
    ['Convites cancelados', String(report.stats.cancelledInvitations)],
    ['Taxa de comparência (%)', String(report.stats.attendanceRate)],
    ['Taxa de utilização dos convites válidos (%)', String(report.stats.usageRate)],
    [],
    ['Modelo', 'Emitidos', 'Utilizados', 'Não utilizados', 'Cancelados', 'Taxa de utilização (%)'],
    ...report.byTemplate.map((t) => [
      t.templateName,
      String(t.issued),
      String(t.used),
      String(t.active),
      String(t.cancelled),
      String(t.usageRate),
    ]),
    [],
    ['Validações (convites utilizados)'],
    ['Convidado', 'Modelo', 'Validado em', 'Validado por', 'Código'],
    ...report.validations.map((v) => [v.guestName, v.templateName, v.usedAt ?? '', v.usedBy ?? '', v.token]),
  ]
}
