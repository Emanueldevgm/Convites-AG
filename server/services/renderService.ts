import fs from 'node:fs/promises'
import path from 'node:path'
import {
  createCanvas,
  GlobalFonts,
  loadImage,
  type CanvasRenderingContext2D as Ctx,
  type Image,
} from '@napi-rs/canvas'
import QRCode from 'qrcode'
import type {
  EventRecord,
  FieldRole,
  FieldSpec,
  TemplateRecord,
} from '../../shared/types.js'
import { FONT_FAMILIES, FONT_FILES } from '../../shared/types.js'
import { FONTS_DIR, PUBLIC_TEMPLATES_DIR } from '../config.js'
import { FIELD_ROLES } from '../lib/validators.js'

/** Largura de exportação dos convites (4K, proporção 2:3 → 2160×3240 nos modelos base). */
export const INVITATION_EXPORT_WIDTH = 2160

const fontsRegistered = new Set<string>()

function ensureFonts(): void {
  if (fontsRegistered.has('done')) return
  for (const [role, file] of Object.entries(FONT_FILES)) {
    const family = FONT_FAMILIES[role as keyof typeof FONT_FAMILIES]
    const fullPath = path.join(FONTS_DIR, file)
    try {
      GlobalFonts.registerFromPath(fullPath, family)
      fontsRegistered.add(family)
    } catch (error) {
      console.error(`[render] Falha ao registar fonte ${file}:`, error)
    }
  }
  fontsRegistered.add('done')
}

const backgroundCache = new Map<string, Promise<Image>>()

async function loadBackground(template: TemplateRecord): Promise<Image> {
  if (!template.backgroundUrl.startsWith('/templates/')) {
    throw new Error('O fundo do modelo deve estar em /templates/.')
  }
  const relative = template.backgroundUrl.replace(/^\/templates\//, '')
  const absolute = path.resolve(PUBLIC_TEMPLATES_DIR, relative)
  if (!absolute.startsWith(path.resolve(PUBLIC_TEMPLATES_DIR) + path.sep)) {
    throw new Error('Caminho de fundo inválido.')
  }
  let cached = backgroundCache.get(absolute)
  if (!cached) {
    cached = loadImage(await fs.readFile(absolute)).catch((error) => {
      backgroundCache.delete(absolute)
      throw error
    })
    backgroundCache.set(absolute, cached)
  }
  return cached
}

/** Limpa a cache de imagens de fundo (usar quando um modelo é actualizado). */
export function clearBackgroundCache(): void {
  backgroundCache.clear()
}

/* ------------------------------------------------------------------ */
/* Formatação                                                          */
/* ------------------------------------------------------------------ */

const MONTHS = [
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

/** Converte "2027-01-30" em "30 de Janeiro de 2027". */
export function formatEventDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return isoDate
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12) return isoDate
  return `${day} de ${MONTHS[month - 1]} de ${year}`
}

/** Converte "19:30" em "19h30". */
export function formatEventTime(time: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(time)
  if (!match) return time
  return `${match[1]}h${match[2]}`
}

/** Data de hoje por extenso para cartas/convites (ex.: "26 de Dezembro de 2026"). */
export function formatDatePtLong(date: Date = new Date()): string {
  return `${date.getDate()} de ${MONTHS[date.getMonth()]} de ${date.getFullYear()}`
}

function fieldContent(
  role: FieldRole,
  template: TemplateRecord,
  event: EventRecord,
  guest: { name: string; table: string },
): string {
  const t = template.texts
  switch (role) {
    case 'heading':
      return t.heading
    case 'subheading':
      return t.subheading
    case 'intro':
      return t.intro
    case 'ceremonyTitle':
      return event.name
    case 'lead':
      return t.lead
    case 'groomName':
      return event.hostName
    case 'ampersand':
      return t.ampersand
    case 'brideName':
      return event.coHostName
    case 'dateLabel':
      return t.labels.date
    case 'dateValue':
      return formatEventDate(event.date)
    case 'timeLabel':
      return t.labels.time
    case 'timeValue':
      return formatEventTime(event.time)
    case 'venueLabel':
      return t.labels.venue
    case 'venueValue':
      return [event.venue, event.address].filter((s) => s.trim().length > 0).join('\n')
    case 'message':
      return t.message
    case 'quote':
      return t.quote
    case 'guestLabel':
      return t.labels.guest
    case 'guestName':
      return guest.name
    case 'tableValue': {
      const label = t.labels.table.replace(/:\s*$/, '')
      const table = (guest.table || '').trim() || '____'
      return `${label}: ${table}`
    }
    case 'footer':
      return t.footer
    default:
      return ''
  }
}

/* ------------------------------------------------------------------ */
/* Desenho de texto                                                    */
/* ------------------------------------------------------------------ */

function setFont(ctx: Ctx, spec: FieldSpec, size: number): void {
  let family = FONT_FAMILIES[spec.font]
  if (spec.italic && spec.font === 'serif') family = FONT_FAMILIES.serifItalic
  ctx.font = `${size}px "${family}"`
  ctx.letterSpacing = `${spec.letterSpacing ?? 0}px`
}

function wrapParagraph(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (measure(candidate) <= maxWidth || current === '') {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

/** Wrap com equilíbrio de linhas: evita últimas linhas muito curtas. */
function wrapBalanced(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: (text: string) => number,
): string[] {
  const greedy = wrapParagraph(ctx, text, maxWidth, measure)
  if (greedy.length <= 1 || greedy.length > maxLines) return greedy

  let longestWord = 0
  for (const word of text.split(/\s+/).filter(Boolean)) longestWord = Math.max(longestWord, measure(word))
  let low = longestWord
  let high = maxWidth
  let best = greedy
  for (let i = 0; i < 18; i += 1) {
    const mid = (low + high) / 2
    const attempt = wrapParagraph(ctx, text, mid, measure)
    if (attempt.length <= greedy.length && attempt.every((line) => measure(line) <= mid + 0.5)) {
      best = attempt
      high = mid
    } else {
      low = mid
    }
  }
  return best
}

function ellipsize(ctx: Ctx, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let result = text
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1)
  }
  return `${result.trimEnd()}…`
}

interface LaidOutText {
  lines: string[]
  fontSize: number
  lineHeight: number
}

function layoutFieldText(ctx: Ctx, rawText: string, spec: FieldSpec): LaidOutText {
  let text = rawText
  if (spec.uppercase) text = text.toUpperCase()
  const maxLines = Math.max(1, spec.maxLines ?? 6)
  const minSize = spec.minFontSize ?? Math.max(8, Math.round(spec.fontSize * 0.5))
  let size = spec.fontSize
  let lines: string[] = []

  for (;;) {
    setFont(ctx, spec, size)
    const measure = (s: string) => ctx.measureText(s).width
    const paragraphs = text.split('\n')
    const produced: string[] = []
    for (const paragraph of paragraphs) {
      if (paragraph.trim().length === 0) {
        produced.push('')
        continue
      }
      const wrapped = wrapBalanced(ctx, paragraph.trim(), spec.maxWidth, maxLines, measure)
      produced.push(...wrapped)
    }
    // Reduz se alguma palavra isolada excede a largura máxima
    const overflows = produced.some((line) => measure(line) > spec.maxWidth + 0.75)
    const tooMany = produced.length > maxLines
    lines = produced
    if ((!overflows && !tooMany) || size <= minSize) break
    size = Math.max(minSize, size - Math.max(1, Math.round(spec.fontSize * 0.025)))
  }

  setFont(ctx, spec, size)
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    lines[maxLines - 1] = ellipsize(ctx, lines[maxLines - 1], spec.maxWidth)
  }
  const measure = (s: string) => ctx.measureText(s).width
  lines = lines.map((line) => (measure(line) > spec.maxWidth + 1 ? ellipsize(ctx, line, spec.maxWidth) : line))

  return {
    lines,
    fontSize: size,
    lineHeight: size * (spec.lineHeight ?? 1.2),
  }
}

function drawTextField(
  ctx: Ctx,
  role: FieldRole,
  rawText: string,
  spec: FieldSpec,
  options: { dryRun?: boolean } = {},
): void {
  if (!rawText || rawText.trim().length === 0) return
  const layout = layoutFieldText(ctx, rawText, spec)
  if (options.dryRun) return

  ctx.save()
  setFont(ctx, spec, layout.fontSize)
  ctx.fillStyle = spec.color
  ctx.textAlign = spec.align
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'

  // Sombra muito subtil para legibilidade sobre papel texturado
  const anchorX = spec.align === 'left' ? spec.x : spec.align === 'right' ? spec.x : spec.x
  let y = spec.y
  for (const line of layout.lines) {
    if (line.length > 0) {
      ctx.fillText(line, anchorX, y)
    }
    y += layout.lineHeight
  }
  ctx.restore()
  void role
}

/* ------------------------------------------------------------------ */
/* Elementos gráficos                                                  */
/* ------------------------------------------------------------------ */

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function drawDivider(
  ctx: Ctx,
  divider: TemplateRecord['layout']['dividers'][number],
  canvasWidth: number,
): void {
  ctx.save()
  ctx.strokeStyle = divider.color
  ctx.fillStyle = divider.color
  ctx.lineWidth = divider.lineWidth ?? 1.5
  const cx = (divider.x1 + divider.x2) / 2
  if (divider.ornament) {
    const gap = 44
    const fade = ctx.createLinearGradient(divider.x1, 0, divider.x2, 0)
    fade.addColorStop(0, 'rgba(0,0,0,0)')
    fade.addColorStop(0.12, divider.color)
    fade.addColorStop(0.88, divider.color)
    fade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.strokeStyle = fade
    ctx.beginPath()
    ctx.moveTo(divider.x1, divider.y)
    ctx.lineTo(cx - gap, divider.y)
    ctx.moveTo(cx + gap, divider.y)
    ctx.lineTo(divider.x2, divider.y)
    ctx.stroke()

    ctx.fillStyle = divider.color
    const diamond = (dx: number, r: number) => {
      ctx.save()
      ctx.translate(dx, divider.y)
      ctx.rotate(Math.PI / 4)
      ctx.fillRect(-r, -r, r * 2, r * 2)
      ctx.restore()
    }
    diamond(cx, 5.5)
    diamond(cx - 17, 3.2)
    diamond(cx + 17, 3.2)
  } else {
    const fade = ctx.createLinearGradient(divider.x1, 0, divider.x2, 0)
    fade.addColorStop(0, 'rgba(0,0,0,0)')
    fade.addColorStop(0.15, divider.color)
    fade.addColorStop(0.85, divider.color)
    fade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.strokeStyle = fade
    ctx.beginPath()
    ctx.moveTo(divider.x1, divider.y)
    ctx.lineTo(divider.x2, divider.y)
    ctx.stroke()
    // Pequeno losango central
    ctx.fillStyle = divider.color
    ctx.save()
    ctx.translate((divider.x1 + divider.x2) / 2, divider.y)
    ctx.rotate(Math.PI / 4)
    ctx.fillRect(-2.5, -2.5, 5, 5)
    ctx.restore()
  }
  void canvasWidth
  ctx.restore()
}

function drawTableBox(ctx: Ctx, box: NonNullable<TemplateRecord['layout']['tableBox']>): void {
  ctx.save()
  if (box.fill) {
    ctx.fillStyle = box.fill
    roundedRect(ctx, box.x, box.y, box.width, box.height, 16)
    ctx.fill()
  }
  ctx.strokeStyle = box.stroke
  ctx.lineWidth = 2.6
  roundedRect(ctx, box.x, box.y, box.width, box.height, 16)
  ctx.stroke()
  ctx.globalAlpha = 0.7
  ctx.lineWidth = 0.9
  roundedRect(ctx, box.x + 5, box.y + 5, box.width - 10, box.height - 10, 12)
  ctx.stroke()
  ctx.restore()
}

function drawIcons(ctx: Ctx, template: TemplateRecord): void {
  const icons = template.layout.icons
  if (!icons || !icons.enabled) return
  const fields = template.layout.fields
  const size = icons.size
  const cy = icons.y + size / 2
  const stroke = icons.color

  const iconAt = (x: number, kind: 'calendar' | 'clock' | 'pin') => {
    ctx.save()
    ctx.translate(x, cy)
    ctx.strokeStyle = stroke
    ctx.fillStyle = stroke
    ctx.lineWidth = Math.max(1.6, size * 0.075)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const s = size / 2

    if (kind === 'calendar') {
      const w = s * 1.55
      const h = s * 1.4
      const top = -h * 0.38
      roundedRect(ctx, -w / 2, top, w, h, s * 0.18)
      ctx.stroke()
      // argolas
      ctx.beginPath()
      ctx.moveTo(-w * 0.28, top - s * 0.28)
      ctx.lineTo(-w * 0.28, top + s * 0.22)
      ctx.moveTo(w * 0.28, top - s * 0.28)
      ctx.lineTo(w * 0.28, top + s * 0.22)
      // linha do cabeçalho
      ctx.moveTo(-w / 2, top + s * 0.5)
      ctx.lineTo(w / 2, top + s * 0.5)
      ctx.stroke()
      // dias
      ctx.fillStyle = stroke
      for (let row = 0; row < 2; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const dx = -w * 0.28 + col * w * 0.28
          const dy = top + s * 0.86 + row * s * 0.42
          ctx.beginPath()
          ctx.arc(dx, dy, s * 0.075, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    } else if (kind === 'clock') {
      ctx.beginPath()
      ctx.arc(0, 0, s * 0.92, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, -s * 0.56)
      ctx.moveTo(0, 0)
      ctx.lineTo(s * 0.42, s * 0.22)
      ctx.stroke()
    } else {
      // Pin de localização preenchido
      ctx.beginPath()
      ctx.moveTo(0, s * 1.05)
      ctx.bezierCurveTo(-s * 0.95, s * 0.1, -s * 0.9, -s * 1.02, 0, -s * 1.02)
      ctx.bezierCurveTo(s * 0.9, -s * 1.02, s * 0.95, s * 0.1, 0, s * 1.05)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#FFF9EE'
      ctx.beginPath()
      ctx.arc(0, -s * 0.3, s * 0.34, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  iconAt(fields.dateLabel.x, 'calendar')
  iconAt(fields.timeLabel.x, 'clock')
  iconAt(fields.venueLabel.x, 'pin')
}

/* ------------------------------------------------------------------ */
/* Render principal                                                    */
/* ------------------------------------------------------------------ */

export interface RenderResult {
  buffer: Buffer
  width: number
  height: number
}

/**
 * Compõe a imagem PNG final do convite:
 * fundo do modelo + textos dinâmicos + nome do convidado + QR Code exclusivo.
 */
export async function renderInvitation(options: {
  template: TemplateRecord
  event: EventRecord
  guestName: string
  guestTable?: string
  qrPayload: string
  scale?: number
}): Promise<RenderResult> {
  ensureFonts()
  const { template, event, qrPayload } = options
  // Por omissão exporta em 4K (largura 2160 px). Os previews passam uma escala explícita.
  const scale = options.scale ?? INVITATION_EXPORT_WIDTH / template.width
  const guest = { name: options.guestName || 'Nome do Convidado', table: options.guestTable || '' }

  const canvas = createCanvas(Math.round(template.width * scale), Math.round(template.height * scale))
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // 1. Fundo
  const background = await loadBackground(template)
  ctx.drawImage(background, 0, 0, template.width, template.height)

  const layout = template.layout

  // 2. Ícones e divisórias decorativas
  drawIcons(ctx, template)
  for (const divider of layout.dividers) drawDivider(ctx, divider, template.width)

  // 3. Caixa da mesa
  if (layout.tableBox) drawTableBox(ctx, layout.tableBox)

  // 4. Campos de texto
  for (const role of FIELD_ROLES) {
    const spec = layout.fields[role]
    if (!spec) continue
    const content = fieldContent(role, template, event, guest)
    drawTextField(ctx, role, content, spec)
  }

  // 5. QR Code — desenhado em píxeis físicos (1:1) para máxima nitidez no PNG 4K.
  const qr = layout.qr
  const qrX = qr.x * scale
  const qrY = qr.y * scale
  const qrSize = qr.size * scale
  const qrRadius = 10 * scale
  const innerPhysical = Math.max(64, Math.round((qr.size - qr.margin * 2) * scale))
  const qrBuffer = await QRCode.toBuffer(qrPayload, {
    errorCorrectionLevel: 'M',
    margin: 0,
    width: innerPhysical,
    color: { dark: qr.dark, light: qr.background },
  })
  const qrImage = await loadImage(qrBuffer)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  roundedRect(ctx, qrX, qrY, qrSize, qrSize, qrRadius)
  ctx.fillStyle = qr.background
  ctx.fill()
  ctx.strokeStyle = 'rgba(120, 90, 40, 0.22)'
  ctx.lineWidth = Math.max(1, scale)
  roundedRect(ctx, qrX, qrY, qrSize, qrSize, qrRadius)
  ctx.stroke()
  // Alinhado ao píxel inteiro e sem reamostragem para os módulos do QR não perderem definição.
  const innerX = Math.round(qrX + qr.margin * scale)
  const innerY = Math.round(qrY + qr.margin * scale)
  const qrOffsetX = Math.floor((innerPhysical - qrImage.width) / 2)
  const qrOffsetY = Math.floor((innerPhysical - qrImage.height) / 2)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(qrImage, innerX + qrOffsetX, innerY + qrOffsetY, qrImage.width, qrImage.height)
  ctx.restore()

  return {
    buffer: canvas.toBuffer('image/png'),
    width: canvas.width,
    height: canvas.height,
  }
}

/** Renderiza uma pré-visualização (miniatura 512px de largura por omissão). */
export async function renderPreview(options: {
  template: TemplateRecord
  event: EventRecord
  sampleGuestName?: string
  sampleTable?: string
  qrPayload?: string
  targetWidth?: number
}): Promise<Buffer> {
  const { template, event } = options
  const targetWidth = options.targetWidth ?? 512
  const scale = Math.min(1, targetWidth / template.width)
  const result = await renderInvitation({
    template,
    event,
    guestName: options.sampleGuestName ?? 'Nome do Convidado',
    guestTable: options.sampleTable ?? '12',
    qrPayload: options.qrPayload ?? 'CONVITE-PRE-VISUALIZACAO',
    scale,
  })
  return result.buffer
}

/** Gera e grava o preview público de um modelo em public/templates/<id>/preview.png. */
export async function writeTemplatePreview(template: TemplateRecord, event: EventRecord): Promise<string> {
  const safeId = template.id.replace(/[^a-zA-Z0-9_-]/g, '')
  if (!safeId) throw new Error('Modelo inválido.')
  const dir = path.join(PUBLIC_TEMPLATES_DIR, safeId)
  await fs.mkdir(dir, { recursive: true })
  const buffer = await renderPreview({ template, event })
  const file = path.join(dir, 'preview.png')
  await fs.writeFile(file, buffer)
  return `/templates/${safeId}/preview.png`
}
