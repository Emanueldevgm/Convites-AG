const MONTHS_LONG = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

/** Converte "2027-01-30" em "30 de Janeiro de 2027". */
export function formatDateLong(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (!match) return isoDate
  const month = Number(match[2])
  if (month < 1 || month > 12) return isoDate
  return `${Number(match[3])} de ${MONTHS_LONG[month - 1]} de ${match[1]}`
}

/** Converte "2027-01-30" em "30/01/2027". */
export function formatDateShort(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (!match) return isoDate
  return `${match[3]}/${match[2]}/${match[1]}`
}

/** Converte "19:30" em "19h30". */
export function formatTime(time: string | null | undefined): string {
  if (!time) return '—'
  const match = /^(\d{1,2}):(\d{2})/.exec(time)
  if (!match) return time
  return `${match[1].padStart(2, '0')}h${match[2]}`
}

/** Data/hora ISO → "30/01/2027 às 19:30" (hora local). */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const d = String(date.getDate()).padStart(2, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${d}/${m}/${date.getFullYear()} às ${h}:${min}`
}

/** Data/hora curta: "30 Jan, 19:30". */
export function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const d = String(date.getDate()).padStart(2, '0')
  const m = MONTHS_SHORT[date.getMonth()]
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${d} ${m} ${date.getFullYear()}, ${h}:${min}`
}

/** Tempo relativo em português ("há 5 minutos", "dentro de 2 dias"). */
export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const diff = Date.now() - date.getTime()
  const future = diff < 0
  const seconds = Math.round(Math.abs(diff) / 1000)
  let value: string
  if (seconds < 45) value = 'alguns segundos'
  else if (seconds < 120) value = '1 minuto'
  else if (seconds < 3600) value = `${Math.round(seconds / 60)} minutos`
  else if (seconds < 7200) value = '1 hora'
  else if (seconds < 86400) value = `${Math.round(seconds / 3600)} horas`
  else if (seconds < 172800) value = '1 dia'
  else if (seconds < 2592000) value = `${Math.round(seconds / 86400)} dias`
  else if (seconds < 5184000) value = '1 mês'
  else if (seconds < 31536000) value = `${Math.round(seconds / 2592000)} meses`
  else value = `${Math.round(seconds / 31536000)} ano(s)`
  return future ? `dentro de ${value}` : `há ${value}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

/** Iniciais para avatares (primeira + última palavra). */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 1)
  if (parts.length === 0) return name.trim().slice(0, 2).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

/** Primeiro nome (para saudações). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

export function formatDayLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return isoDate
  return `${Number(match[3])} ${MONTHS_SHORT[Number(match[2]) - 1]}`
}

/** Escapa texto para uso em CSV (cliente). */
export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text))
  }
  return Promise.resolve(fallbackCopy(text))
}

function fallbackCopy(text: string): boolean {
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.focus()
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}
