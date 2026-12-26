import type {
  EventFile,
  EventRecord,
  FieldRole,
  FieldSpec,
  Guest,
  Invitation,
  InvitationStatus,
  InvitationsFile,
  LogEntry,
  LogsFile,
  SessionRecord,
  SessionsFile,
  SettingsFile,
  TemplateLayout,
  TemplateRecord,
  TemplatesFile,
  TextAlign,
  FontRole,
  UsersFile,
  UserRecord,
  GuestStatus,
} from '../../shared/types.js'

type Dict = Record<string, unknown>

export function isRecord(value: unknown): value is Dict {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(label: string, detail = 'valor inválido'): never {
  throw new Error(`Dados inválidos (${label}): ${detail}`)
}

function str(value: unknown, label: string, max = 2000, min = 0): string {
  if (typeof value !== 'string') fail(label, 'deve ser texto')
  const trimmed = value.trim()
  if (trimmed.length < min) fail(label, `mínimo ${min} caracteres`)
  if (value.length > max) fail(label, `máximo ${max} caracteres`)
  return value
}

function num(value: unknown, label: string, min = -100000, max = 100000): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(label, 'deve ser número')
  if (value < min || value > max) fail(label, `fora do intervalo [${min}, ${max}]`)
  return value
}

function bool(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') fail(label, 'deve ser booleano')
  return value
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    fail(label, `deve ser um de: ${allowed.join(', ')}`)
  }
  return value as T
}

function arr(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) fail(label, 'deve ser uma lista')
  return value
}

/* ------------------------------------------------------------------ */
/* Normalização de nomes                                               */
/* ------------------------------------------------------------------ */

/** Remove acentos, pontuação e espaços múltiplos — usado para detectar duplicados. */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

/** Limpa espaços mantendo acentos e pontuação original do nome. */
export function cleanGuestName(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/* ------------------------------------------------------------------ */
/* Constantes                                                          */
/* ------------------------------------------------------------------ */

export const FIELD_ROLES: FieldRole[] = [
  'heading',
  'subheading',
  'intro',
  'ceremonyTitle',
  'lead',
  'groomName',
  'ampersand',
  'brideName',
  'dateLabel',
  'dateValue',
  'timeLabel',
  'timeValue',
  'venueLabel',
  'venueValue',
  'message',
  'quote',
  'guestLabel',
  'guestName',
  'tableValue',
  'footer',
]

const FONT_ROLES: FontRole[] = ['script', 'serif', 'serifBold', 'serifItalic']
const ALIGNS: TextAlign[] = ['left', 'center', 'right']
const GUEST_STATUSES: GuestStatus[] = ['pending', 'invitation_generated', 'validated', 'cancelled']
const INVITATION_STATUSES: InvitationStatus[] = ['active', 'used', 'cancelled']

const COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.,\s%]+\))$/

function color(value: unknown, label: string): string {
  const c = str(value, label, 40, 3)
  if (!COLOR_RE.test(c.trim())) fail(label, 'cor inválida')
  return c.trim()
}

/* ------------------------------------------------------------------ */
/* Validação de modelos (templates)                                    */
/* ------------------------------------------------------------------ */

function validateField(value: unknown, label: string, required = true): FieldSpec {
  if (!isRecord(value)) fail(label, 'deve ser objeto')
  if (!required && Object.keys(value).length === 0) {
    return value as unknown as FieldSpec
  }
  const spec: FieldSpec = {
    x: num(value.x, `${label}.x`, -10000, 20000),
    y: num(value.y, `${label}.y`, -10000, 20000),
    maxWidth: num(value.maxWidth, `${label}.maxWidth`, 1, 20000),
    font: oneOf(value.font, FONT_ROLES, `${label}.font`),
    fontSize: num(value.fontSize, `${label}.fontSize`, 4, 600),
    minFontSize:
      value.minFontSize === undefined ? undefined : num(value.minFontSize, `${label}.minFontSize`, 4, 600),
    color: color(value.color, `${label}.color`),
    align: oneOf(value.align, ALIGNS, `${label}.align`),
    lineHeight:
      value.lineHeight === undefined ? undefined : num(value.lineHeight, `${label}.lineHeight`, 0.5, 6),
    letterSpacing:
      value.letterSpacing === undefined ? undefined : num(value.letterSpacing, `${label}.letterSpacing`, -50, 200),
    uppercase: value.uppercase === undefined ? undefined : bool(value.uppercase, `${label}.uppercase`),
    maxLines: value.maxLines === undefined ? undefined : num(value.maxLines, `${label}.maxLines`, 1, 20),
    italic: value.italic === undefined ? undefined : bool(value.italic, `${label}.italic`),
  }
  return spec
}

function validateLayout(value: unknown): TemplateLayout {
  if (!isRecord(value)) fail('layout', 'deve ser objeto')
  const fieldsRaw = value.fields
  if (!isRecord(fieldsRaw)) fail('layout.fields', 'deve ser objeto')
  const fields = {} as Record<FieldRole, FieldSpec>
  for (const role of FIELD_ROLES) {
    fields[role] = validateField(fieldsRaw[role], `layout.fields.${role}`)
  }
  const qrRaw = value.qr
  if (!isRecord(qrRaw)) fail('layout.qr', 'deve ser objeto')
  const qr = {
    x: num(qrRaw.x, 'layout.qr.x', -10000, 20000),
    y: num(qrRaw.y, 'layout.qr.y', -10000, 20000),
    size: num(qrRaw.size, 'layout.qr.size', 40, 4000),
    margin: num(qrRaw.margin, 'layout.qr.margin', 0, 200),
    background: color(qrRaw.background, 'layout.qr.background'),
    dark: color(qrRaw.dark, 'layout.qr.dark'),
  }
  let tableBox: TemplateLayout['tableBox'] = null
  if (value.tableBox !== null && value.tableBox !== undefined) {
    if (!isRecord(value.tableBox)) fail('layout.tableBox', 'deve ser objeto ou null')
    tableBox = {
      x: num(value.tableBox.x, 'layout.tableBox.x'),
      y: num(value.tableBox.y, 'layout.tableBox.y'),
      width: num(value.tableBox.width, 'layout.tableBox.width', 1, 20000),
      height: num(value.tableBox.height, 'layout.tableBox.height', 1, 20000),
      stroke: color(value.tableBox.stroke, 'layout.tableBox.stroke'),
      fill: value.tableBox.fill === undefined ? undefined : color(value.tableBox.fill, 'layout.tableBox.fill'),
    }
  }
  let icons: TemplateLayout['icons'] = null
  if (value.icons !== null && value.icons !== undefined && value.icons !== false) {
    if (!isRecord(value.icons)) fail('layout.icons', 'deve ser objeto ou null')
    if (value.icons.enabled !== false) {
      icons = {
        enabled: true,
        color: color(value.icons.color, 'layout.icons.color'),
        size: num(value.icons.size, 'layout.icons.size', 4, 300),
        y: num(value.icons.y, 'layout.icons.y', -10000, 20000),
      }
    }
  }
  const dividers = arr(value.dividers ?? [], 'layout.dividers').map((item, index) => {
    if (!isRecord(item)) fail(`layout.dividers[${index}]`, 'deve ser objeto')
    return {
      x1: num(item.x1, `layout.dividers[${index}].x1`),
      x2: num(item.x2, `layout.dividers[${index}].x2`),
      y: num(item.y, `layout.dividers[${index}].y`),
      color: color(item.color, `layout.dividers[${index}].color`),
      lineWidth: item.lineWidth === undefined ? undefined : num(item.lineWidth, `layout.dividers[${index}].lineWidth`, 0.1, 50),
      ornament: item.ornament === undefined ? undefined : bool(item.ornament, `layout.dividers[${index}].ornament`),
    }
  })
  return {
    fields,
    qr,
    tableBox,
    icons,
    dividers,
    accentColor: color(value.accentColor, 'layout.accentColor'),
  }
}

function validateTexts(value: unknown): TemplateRecord['texts'] {
  if (!isRecord(value)) fail('texts', 'deve ser objeto')
  const labelsRaw = value.labels
  if (!isRecord(labelsRaw)) fail('texts.labels', 'deve ser objeto')
  return {
    heading: str(value.heading, 'texts.heading', 120),
    subheading: str(value.subheading, 'texts.subheading', 120),
    intro: str(value.intro, 'texts.intro', 600),
    lead: str(value.lead, 'texts.lead', 600),
    message: str(value.message, 'texts.message', 400),
    quote: str(value.quote, 'texts.quote', 600),
    footer: str(value.footer, 'texts.footer', 120),
    ampersand: str(value.ampersand, 'texts.ampersand', 10),
    labels: {
      date: str(labelsRaw.date, 'texts.labels.date', 60),
      time: str(labelsRaw.time, 'texts.labels.time', 60),
      venue: str(labelsRaw.venue, 'texts.labels.venue', 60),
      table: str(labelsRaw.table, 'texts.labels.table', 60),
      guest: str(labelsRaw.guest, 'texts.labels.guest', 80),
    },
  }
}

export function validateTemplateRecord(value: unknown): TemplateRecord {
  if (!isRecord(value)) fail('template', 'deve ser objeto')
  const fontsRaw = value.fonts
  if (!isRecord(fontsRaw)) fail('fonts', 'deve ser objeto')
  const fonts = {} as Record<FontRole, string>
  for (const role of FONT_ROLES) {
    fonts[role] = str(fontsRaw[role], `fonts.${role}`, 80, 1)
  }
  return {
    id: str(value.id, 'template.id', 80, 1),
    name: str(value.name, 'template.name', 120, 1),
    description: str(value.description ?? '', 'template.description', 400),
    backgroundUrl: str(value.backgroundUrl, 'template.backgroundUrl', 300, 1),
    previewUrl: str(value.previewUrl, 'template.previewUrl', 300, 1),
    width: num(value.width, 'template.width', 200, 6000),
    height: num(value.height, 'template.height', 200, 6000),
    format: oneOf(value.format, ['PNG'] as const, 'template.format'),
    fonts,
    texts: validateTexts(value.texts),
    layout: validateLayout(value.layout),
    builtIn: typeof value.builtIn === 'boolean' ? value.builtIn : false,
    createdAt: str(value.createdAt, 'template.createdAt', 50, 1),
    updatedAt: str(value.updatedAt, 'template.updatedAt', 50, 1),
  }
}

export function validateTemplatesFile(data: unknown): TemplatesFile {
  if (!isRecord(data)) fail('templates', 'deve ser objeto')
  const templates = arr(data.templates, 'templates.templates').map((item, i) => {
    if (!isRecord(item)) fail(`templates[${i}]`, 'deve ser objeto')
    return validateTemplateRecord(item)
  })
  const ids = new Set(templates.map((t) => t.id))
  if (ids.size !== templates.length) fail('templates', 'ids duplicados')
  return { templates }
}

/* ------------------------------------------------------------------ */
/* Evento                                                              */
/* ------------------------------------------------------------------ */

export function validateEventRecord(value: unknown): EventRecord {
  if (!isRecord(value)) fail('event', 'deve ser objeto')
  const date = str(value.date, 'event.date', 10, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('event.date', 'use o formato YYYY-MM-DD')
  const time = str(value.time, 'event.time', 5, 4)
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail('event.time', 'use o formato HH:MM')
  return {
    id: str(value.id, 'event.id', 80, 1),
    slug: str(value.slug, 'event.slug', 80, 1),
    name: str(value.name, 'event.name', 120, 1),
    hostName: str(value.hostName, 'event.hostName', 120, 1),
    coHostName: str(value.coHostName, 'event.coHostName', 120),
    date,
    time,
    venue: str(value.venue, 'event.venue', 160, 1),
    address: str(value.address, 'event.address', 240),
    extraInfo: str(value.extraInfo ?? '', 'event.extraInfo', 1000),
    selectedTemplateId:
      value.selectedTemplateId === null
        ? null
        : str(value.selectedTemplateId, 'event.selectedTemplateId', 80),
    createdAt: str(value.createdAt, 'event.createdAt', 50, 1),
    updatedAt: str(value.updatedAt, 'event.updatedAt', 50, 1),
  }
}

/* ------------------------------------------------------------------ */
/* Convidados                                                          */
/* ------------------------------------------------------------------ */

export function validateGuest(value: unknown): Guest {
  if (!isRecord(value)) fail('guest', 'deve ser objeto')
  return {
    id: str(value.id, 'guest.id', 80, 1),
    eventId: str(value.eventId, 'guest.eventId', 80, 1),
    name: str(value.name, 'guest.name', 160, 1),
    normalizedName: str(value.normalizedName, 'guest.normalizedName', 160, 1),
    phone: str(value.phone ?? '', 'guest.phone', 60),
    note: str(value.note ?? '', 'guest.note', 500),
    table: str(value.table ?? '', 'guest.table', 80),
    status: oneOf(value.status, GUEST_STATUSES, 'guest.status'),
    createdAt: str(value.createdAt, 'guest.createdAt', 50, 1),
    updatedAt: str(value.updatedAt, 'guest.updatedAt', 50, 1),
  }
}

export function validateGuestsFile(data: unknown): EventFile {
  if (!isRecord(data)) fail('guests', 'deve ser objeto')
  const guests = arr(data.guests, 'guests.guests').map(validateGuest)
  const names = new Set(guests.map((g) => g.normalizedName))
  if (names.size !== guests.length) fail('guests', 'existem nomes duplicados')
  const ids = new Set(guests.map((g) => g.id))
  if (ids.size !== guests.length) fail('guests', 'existem ids duplicados')
  return {
    eventId: str(data.eventId, 'guests.eventId', 80, 1),
    guests,
    updatedAt: str(data.updatedAt, 'guests.updatedAt', 50, 1),
  }
}

/* ------------------------------------------------------------------ */
/* Convites                                                            */
/* ------------------------------------------------------------------ */

export function validateInvitation(value: unknown): Invitation {
  if (!isRecord(value)) fail('invitation', 'deve ser objeto')
  const nullableString = (v: unknown, label: string): string | null =>
    v === null || v === undefined || v === '' ? null : str(v, label, 200)
  return {
    id: str(value.id, 'invitation.id', 80, 1),
    eventId: str(value.eventId, 'invitation.eventId', 80, 1),
    guestId: str(value.guestId, 'invitation.guestId', 80, 1),
    guestName: str(value.guestName, 'invitation.guestName', 160, 1),
    token: str(value.token, 'invitation.token', 200, 16),
    templateId: str(value.templateId, 'invitation.templateId', 80, 1),
    templateName: str(value.templateName, 'invitation.templateName', 120, 1),
    fileName: str(value.fileName, 'invitation.fileName', 200, 1),
    imagePath: str(value.imagePath, 'invitation.imagePath', 300, 1),
    qrUrl: str(value.qrUrl, 'invitation.qrUrl', 500, 1),
    status: oneOf(value.status, INVITATION_STATUSES, 'invitation.status'),
    createdAt: str(value.createdAt, 'invitation.createdAt', 50, 1),
    usedAt: nullableString(value.usedAt, 'invitation.usedAt'),
    usedBy: nullableString(value.usedBy, 'invitation.usedBy'),
    cancelledAt: nullableString(value.cancelledAt, 'invitation.cancelledAt'),
  }
}

export function validateInvitationsFile(data: unknown): InvitationsFile {
  if (!isRecord(data)) fail('invitations', 'deve ser objeto')
  const invitations = arr(data.invitations, 'invitations.invitations').map(validateInvitation)
  const tokens = new Set(invitations.map((inv) => inv.token))
  if (tokens.size !== invitations.length) fail('invitations', 'existem tokens duplicados')
  const ids = new Set(invitations.map((inv) => inv.id))
  if (ids.size !== invitations.length) fail('invitations', 'existem ids duplicados')
  // Regra fundamental: no máximo um convite ativo/utilizado por convidado no mesmo evento.
  const activeByGuest = new Map<string, number>()
  for (const inv of invitations) {
    if (inv.status !== 'cancelled') {
      const key = `${inv.eventId}:${inv.guestId}`
      const count = (activeByGuest.get(key) ?? 0) + 1
      activeByGuest.set(key, count)
      if (count > 1) fail('invitations', 'convidado com múltiplos convites ativos')
    }
  }
  return {
    eventId: str(data.eventId, 'invitations.eventId', 80, 1),
    invitations,
    updatedAt: str(data.updatedAt, 'invitations.updatedAt', 50, 1),
  }
}

/* ------------------------------------------------------------------ */
/* Logs / utilizadores / sessões / definições                          */
/* ------------------------------------------------------------------ */

export function validateLogsFile(data: unknown): LogsFile {
  if (!isRecord(data)) fail('logs', 'deve ser objeto')
  const logs = arr(data.logs, 'logs.logs').map((item, i) => {
    if (!isRecord(item)) fail(`logs[${i}]`, 'deve ser objeto')
    const entry: LogEntry = {
      id: str(item.id, `logs[${i}].id`, 80, 1),
      at: str(item.at, `logs[${i}].at`, 50, 1),
      type: oneOf(
        item.type,
        ['auth', 'event', 'guest', 'template', 'invitation', 'validation', 'system', 'backup'] as const,
        `logs[${i}].type`,
      ),
      action: str(item.action, `logs[${i}].action`, 100, 1),
      actor: str(item.actor, `logs[${i}].actor`, 120),
      message: str(item.message, `logs[${i}].message`, 600),
    }
    if (isRecord(item.meta)) {
      const meta: Record<string, string | number | boolean | null> = {}
      for (const [k, v] of Object.entries(item.meta)) {
        if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) meta[k] = v as string | number | boolean | null
      }
      entry.meta = meta
    }
    return entry
  })
  return { logs }
}

export function validateUserRecord(value: unknown): UserRecord {
  if (!isRecord(value)) fail('user', 'deve ser objeto')
  return {
    id: str(value.id, 'user.id', 80, 1),
    username: str(value.username, 'user.username', 80, 2),
    displayName: str(value.displayName, 'user.displayName', 120, 1),
    role: oneOf(value.role, ['owner', 'admin'] as const, 'user.role'),
    passwordHash: str(value.passwordHash, 'user.passwordHash', 300, 10),
    passwordSalt: str(value.passwordSalt, 'user.passwordSalt', 300, 10),
    recoveryHash: str(value.recoveryHash, 'user.recoveryHash', 300, 10),
    recoverySalt: str(value.recoverySalt, 'user.recoverySalt', 300, 10),
    createdAt: str(value.createdAt, 'user.createdAt', 50, 1),
    updatedAt: str(value.updatedAt, 'user.updatedAt', 50, 1),
    lastLoginAt: value.lastLoginAt === null ? null : str(value.lastLoginAt, 'user.lastLoginAt', 50, 1),
  }
}

export function validateUsersFile(data: unknown): UsersFile {
  if (!isRecord(data)) fail('users', 'deve ser objeto')
  const users = arr(data.users, 'users.users').map(validateUserRecord)
  const names = new Set(users.map((u) => u.username.toLowerCase()))
  if (names.size !== users.length) fail('users', 'nomes de utilizador duplicados')
  return { users }
}

export function validateSessionsFile(data: unknown): SessionsFile {
  if (!isRecord(data)) fail('sessions', 'deve ser objeto')
  const sessions = arr(data.sessions, 'sessions.sessions').map((item, i): SessionRecord => {
    if (!isRecord(item)) fail(`sessions[${i}]`, 'deve ser objeto')
    return {
      id: str(item.id, `sessions[${i}].id`, 200, 10),
      userId: str(item.userId, `sessions[${i}].userId`, 80, 1),
      csrfToken: str(item.csrfToken, `sessions[${i}].csrfToken`, 200, 10),
      createdAt: str(item.createdAt, `sessions[${i}].createdAt`, 50, 1),
      expiresAt: str(item.expiresAt, `sessions[${i}].expiresAt`, 50, 1),
      lastSeenAt: str(item.lastSeenAt, `sessions[${i}].lastSeenAt`, 50, 1),
      ip: str(item.ip ?? '', `sessions[${i}].ip`, 80),
      userAgent: str(item.userAgent ?? '', `sessions[${i}].userAgent`, 300),
    }
  })
  return { sessions }
}

export function validateSettingsFile(data: unknown): SettingsFile {
  if (!isRecord(data)) fail('settings', 'deve ser objeto')
  return {
    initializedAt: str(data.initializedAt, 'settings.initializedAt', 50, 1),
    appName: str(data.appName, 'settings.appName', 120, 1),
  }
}
