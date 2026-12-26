/**
 * Tipos de domínio partilhados entre o servidor (Node/Express) e o frontend (React).
 * A persistência é feita exclusivamente em ficheiros JSON (ver server/lib/jsonStore.ts).
 */

export type GuestStatus = 'pending' | 'invitation_generated' | 'validated' | 'cancelled'
export type InvitationStatus = 'active' | 'used' | 'cancelled'

export type FontRole = 'script' | 'serif' | 'serifBold' | 'serifItalic'
export type TextAlign = 'left' | 'center' | 'right'

export type FieldRole =
  | 'heading'
  | 'subheading'
  | 'intro'
  | 'ceremonyTitle'
  | 'lead'
  | 'groomName'
  | 'ampersand'
  | 'brideName'
  | 'dateLabel'
  | 'dateValue'
  | 'timeLabel'
  | 'timeValue'
  | 'venueLabel'
  | 'venueValue'
  | 'message'
  | 'quote'
  | 'guestLabel'
  | 'guestName'
  | 'tableValue'
  | 'footer'

export interface FieldSpec {
  x: number
  y: number
  maxWidth: number
  font: FontRole
  fontSize: number
  minFontSize?: number
  color: string
  align: TextAlign
  lineHeight?: number
  letterSpacing?: number
  uppercase?: boolean
  maxLines?: number
  italic?: boolean
}

export interface DividerSpec {
  x1: number
  x2: number
  y: number
  color: string
  lineWidth?: number
  ornament?: boolean
}

export interface TableBoxSpec {
  x: number
  y: number
  width: number
  height: number
  stroke: string
  fill?: string
}

export interface TemplateLayout {
  fields: Record<FieldRole, FieldSpec>
  qr: {
    x: number
    y: number
    size: number
    margin: number
    background: string
    dark: string
  }
  tableBox: TableBoxSpec | null
  icons: { enabled: boolean; color: string; size: number; y: number } | null
  dividers: DividerSpec[]
  accentColor: string
}

export interface TemplateTexts {
  heading: string
  subheading: string
  intro: string
  lead: string
  message: string
  quote: string
  footer: string
  ampersand: string
  labels: {
    date: string
    time: string
    venue: string
    table: string
    guest: string
  }
}

export interface TemplateRecord {
  id: string
  name: string
  description: string
  backgroundUrl: string
  previewUrl: string
  width: number
  height: number
  format: 'PNG'
  fonts: Record<FontRole, string>
  texts: TemplateTexts
  layout: TemplateLayout
  builtIn: boolean
  createdAt: string
  updatedAt: string
}

export interface EventRecord {
  id: string
  slug: string
  /** Nome do evento / cerimónia (ex.: "Cerimónia de Pedido") */
  name: string
  /** Anfitrião / proprietário do evento */
  hostName: string
  /** Segunda pessoa homenageada (ex.: noiva) */
  coHostName: string
  date: string
  time: string
  venue: string
  address: string
  extraInfo: string
  selectedTemplateId: string | null
  createdAt: string
  updatedAt: string
}

export interface Guest {
  id: string
  eventId: string
  name: string
  normalizedName: string
  phone: string
  note: string
  table: string
  status: GuestStatus
  createdAt: string
  updatedAt: string
}

export interface Invitation {
  id: string
  eventId: string
  guestId: string
  guestName: string
  token: string
  templateId: string
  templateName: string
  fileName: string
  /** Caminho relativo ao diretório de armazenamento, ex.: generated/evento-principal/convites/x.png */
  imagePath: string
  qrUrl: string
  status: InvitationStatus
  createdAt: string
  usedAt: string | null
  usedBy: string | null
  cancelledAt: string | null
}

export interface EventFile {
  eventId: string
  guests: Guest[]
  updatedAt: string
}

export interface InvitationsFile {
  eventId: string
  invitations: Invitation[]
  updatedAt: string
}

export interface TemplatesFile {
  templates: TemplateRecord[]
}

export type LogType = 'auth' | 'event' | 'guest' | 'template' | 'invitation' | 'validation' | 'system' | 'backup'

export interface LogEntry {
  id: string
  at: string
  type: LogType
  action: string
  actor: string
  message: string
  meta?: Record<string, string | number | boolean | null>
}

export interface LogsFile {
  logs: LogEntry[]
}

export interface UserRecord {
  id: string
  username: string
  displayName: string
  role: 'owner' | 'admin'
  passwordHash: string
  passwordSalt: string
  recoveryHash: string
  recoverySalt: string
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
}

export interface UsersFile {
  users: UserRecord[]
}

export interface SessionRecord {
  id: string
  userId: string
  csrfToken: string
  createdAt: string
  expiresAt: string
  lastSeenAt: string
  ip: string
  userAgent: string
}

export interface SessionsFile {
  sessions: SessionRecord[]
}

export interface SettingsFile {
  initializedAt: string
  appName: string
}

/* ------------------------------------------------------------------ */
/* DTOs da API                                                         */
/* ------------------------------------------------------------------ */

export interface PublicUser {
  id: string
  username: string
  displayName: string
  role: 'owner' | 'admin'
  lastLoginAt: string | null
}

export interface DashboardStats {
  totalGuests: number
  pendingGuests: number
  totalInvitations: number
  activeInvitations: number
  usedInvitations: number
  cancelledInvitations: number
  cancelledGuests: number
  attendanceRate: number
  usageRate: number
  usedGuests: number
  generatedNotUsedGuests: number
}

export interface DashboardData {
  stats: DashboardStats
  event: EventRecord
  selectedTemplate: TemplateRecord | null
  recentLogs: LogEntry[]
  recentInvitations: Invitation[]
  recentValidations: Invitation[]
  activityByDay: Array<{ date: string; issued: number; validated: number }>
}

export interface GuestRow extends Guest {
  invitation: {
    id: string
    status: InvitationStatus
    fileName: string | null
    createdAt: string
    usedAt: string | null
    token: string
  } | null
}

export interface ImportRow {
  rowNumber: number
  name: string
  phone: string
  table: string
  note: string
  valid: boolean
  reason: string | null
  duplicateExisting: boolean
  duplicateInFile: boolean
}

export interface ImportPreview {
  rows: ImportRow[]
  totalRows: number
  validRows: number
  duplicateRows: number
  invalidRows: number
  delimiter: string
  headersDetected: boolean
}

export interface ValidationResult {
  result: 'approved' | 'already_used' | 'invalid' | 'cancelled'
  message: string
  guestName?: string
  eventName?: string
  validatedAt?: string
  firstUsedAt?: string
  invitationId?: string
}

export interface GenerationJob {
  id: string
  status: 'running' | 'completed' | 'failed'
  total: number
  done: number
  succeeded: number
  failed: number
  errors: Array<{ guestId: string; guestName: string; message: string }>
  createdIds: string[]
  createdAt: string
  finishedAt: string | null
}

export interface ReportData {
  stats: DashboardStats
  event: EventRecord
  byTemplate: Array<{
    templateId: string
    templateName: string
    issued: number
    used: number
    active: number
    cancelled: number
    usageRate: number
  }>
  validations: Invitation[]
  guestsWithoutInvitation: number
}

export interface BackupEntry {
  store: string
  file: string
  size: number
  createdAt: string
  manual: boolean
}

export const FONT_FAMILIES: Record<FontRole, string> = {
  script: 'GreatVibes',
  serif: 'OldStandard',
  serifBold: 'OldStandardBold',
  serifItalic: 'OldStandardItalic',
}

export const FONT_FILES: Record<FontRole, string> = {
  script: 'GreatVibes-Regular.ttf',
  serif: 'OldStandard-Regular.ttf',
  serifBold: 'OldStandard-Bold.ttf',
  serifItalic: 'OldStandard-Italic.ttf',
}

export const GUEST_STATUS_LABELS: Record<GuestStatus, string> = {
  pending: 'Pendente',
  invitation_generated: 'Convite gerado',
  validated: 'Validado',
  cancelled: 'Cancelado',
}

export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
  active: 'Não utilizado',
  used: 'Validado',
  cancelled: 'Cancelado',
}
