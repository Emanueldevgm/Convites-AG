import fs from 'node:fs/promises'
import path from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import type { TemplateRecord } from '../../shared/types.js'
import { PUBLIC_TEMPLATES_DIR, STORAGE_DIR } from '../config.js'
import { AppError } from '../lib/errors.js'
import { validateTemplateRecord, validateTemplatesFile } from '../lib/validators.js'
import { addLog } from './logService.js'
import {
  INVITATION_EXPORT_WIDTH,
  clearBackgroundCache,
  renderPreview,
  writeTemplatePreview,
} from './renderService.js'
import { eventStore, templatesStore } from './stores.js'

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

function templateError(message: string, status = 400, code = 'invalid_template'): never {
  throw new AppError(status, code, message)
}

/** Converte erros de validação estrutural em erros 400 legíveis para o cliente. */
function rethrowTemplateValidation(error: unknown, fallback: string): never {
  if (error instanceof AppError) throw error
  throw new AppError(400, 'invalid_template', error instanceof Error ? error.message : fallback)
}

function safeIdPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

function templateDir(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, '')
  if (!safe || safe !== id) templateError('Identificador de modelo inválido.')
  const dir = path.join(PUBLIC_TEMPLATES_DIR, safe)
  if (!dir.startsWith(path.resolve(PUBLIC_TEMPLATES_DIR) + path.sep)) {
    templateError('Caminho de modelo inválido.')
  }
  return dir
}

export async function listTemplates(): Promise<TemplateRecord[]> {
  const { templates } = await templatesStore.read()
  return [...templates].sort((a, b) => {
    if (a.builtIn !== b.builtIn) return a.builtIn ? -1 : 1
    return a.createdAt.localeCompare(b.createdAt)
  })
}

export async function getTemplate(id: string): Promise<TemplateRecord | null> {
  const { templates } = await templatesStore.read()
  return templates.find((t) => t.id === id) ?? null
}

interface UploadedBackground {
  pngBuffer: Buffer
  width: number
  height: number
  sourceWidth: number
  sourceHeight: number
}

async function decodeAndNormalizeBackground(
  dataUrl: string,
  targetWidth: number,
  targetHeight: number,
): Promise<UploadedBackground> {
  if (typeof dataUrl !== 'string') templateError('Imagem de fundo em falta.')
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl)
  if (!match) templateError('Formato de imagem inválido. Utilize PNG, JPG ou WEBP.')
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
  if (buffer.length === 0) templateError('Imagem vazia.')
  if (buffer.length > MAX_UPLOAD_BYTES) templateError('A imagem excede o limite de 15 MB.')

  let image
  try {
    image = await loadImage(buffer)
  } catch {
    templateError('Não foi possível ler a imagem enviada.')
  }
  const sourceWidth = image.width
  const sourceHeight = image.height
  if (sourceWidth < 300 || sourceHeight < 300) {
    templateError('A imagem é demasiado pequena (mínimo 300×300 px).')
  }
  if (sourceWidth > 5000 || sourceHeight > 5000) {
    templateError('A imagem é demasiado grande (máximo 5000×5000 px).')
  }

  // Redimensiona em modo "cover" para as dimensões do modelo base (sem distorção).
  const canvas = createCanvas(targetWidth, targetHeight)
  const ctx = canvas.getContext('2d')
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight)
  const drawW = sourceWidth * scale
  const drawH = sourceHeight * scale
  const dx = (targetWidth - drawW) / 2
  const dy = (targetHeight - drawH) / 2
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, dx, dy, drawW, drawH)
  return {
    pngBuffer: canvas.toBuffer('image/png'),
    width: targetWidth,
    height: targetHeight,
    sourceWidth,
    sourceHeight,
  }
}

export interface CreateTemplateInput {
  name: unknown
  description?: unknown
  backgroundDataUrl: unknown
  baseTemplateId?: unknown
}

/** Cria um novo modelo a partir de uma imagem de fundo enviada pelo administrador. */
export async function createTemplate(input: CreateTemplateInput, actor: string): Promise<TemplateRecord> {
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (name.length < 2) templateError('Indique um nome para o modelo (mínimo 2 caracteres).')
  if (name.length > 120) templateError('O nome do modelo deve ter no máximo 120 caracteres.')
  const description =
    typeof input.description === 'string' ? input.description.trim().slice(0, 400) : 'Modelo personalizado.'

  const { templates } = await templatesStore.read()
  const base =
    templates.find((t) => t.id === input.baseTemplateId) ??
    templates.find((t) => t.builtIn) ??
    templates[0]
  if (!base) templateError('Não existe nenhum modelo base para clonar.')

  // Guarda o fundo personalizado na resolução de exportação 4K (2160 px de largura),
  // mantendo as coordenadas lógicas do modelo base (1024×1536).
  const exportWidth = INVITATION_EXPORT_WIDTH
  const exportHeight = Math.round(exportWidth * (base.height / base.width))
  const normalized = await decodeAndNormalizeBackground(
    String(input.backgroundDataUrl ?? ''),
    exportWidth,
    exportHeight,
  )

  // Gera um identificador único (verifica registo e pasta existente)
  const baseSlug = safeIdPart(name) || 'modelo'
  let id = `personalizado-${baseSlug}`
  let counter = 2
  const existingIds = new Set(templates.map((t) => t.id))
  for (;;) {
    let dirExists = false
    try {
      await fs.access(templateDir(id))
      dirExists = true
    } catch {
      dirExists = false
    }
    if (!existingIds.has(id) && !dirExists) break
    id = `personalizado-${baseSlug}-${counter}`
    counter += 1
  }

  const dir = templateDir(id)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'background.png'), normalized.pngBuffer)

  const now = new Date().toISOString()
  const clone = structuredClone(base)
  const template: TemplateRecord = {
    ...clone,
    id,
    name,
    description,
    backgroundUrl: `/templates/${id}/background.png`,
    previewUrl: `/templates/${id}/preview.png`,
    width: base.width,
    height: base.height,
    format: 'PNG',
    builtIn: false,
    createdAt: now,
    updatedAt: now,
  }
  try {
    validateTemplateRecord(template)
  } catch (error) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
    rethrowTemplateValidation(error, 'Modelo inválido.')
  }

  const event = await eventStore.read()
  const previewUrl = await writeTemplatePreview(template, event)
  template.previewUrl = previewUrl

  await templatesStore.update((draft) => {
    try {
      validateTemplatesFile({ templates: [...draft.templates, template] })
    } catch (error) {
      rethrowTemplateValidation(error, 'Modelo inválido.')
    }
    draft.templates.push(template)
  })

  await addLog({
    type: 'template',
    action: 'template_created',
    actor,
    message: `Novo modelo "${template.name}" adicionado.`,
    meta: { templateId: template.id },
  })
  return template
}

export interface UpdateTemplateInput {
  name?: unknown
  description?: unknown
  texts?: unknown
  layout?: unknown
  fonts?: unknown
  width?: unknown
  height?: unknown
}

/** Atualiza a configuração de um modelo (textos, posições, tipografia, cores, dimensões). */
export async function updateTemplate(
  id: string,
  patch: UpdateTemplateInput,
  actor: string,
): Promise<TemplateRecord> {
  const existing = await getTemplate(id)
  if (!existing) throw new AppError(404, 'template_not_found', 'Modelo não encontrado.')

  const candidate = structuredClone(existing) as unknown as Record<string, unknown>
  if (patch.name !== undefined) {
    if (typeof patch.name !== 'string' || patch.name.trim().length < 2) {
      templateError('Nome do modelo inválido.')
    }
    candidate.name = patch.name.trim().slice(0, 120)
  }
  if (patch.description !== undefined) {
    if (typeof patch.description !== 'string') templateError('Descrição inválida.')
    candidate.description = patch.description.trim().slice(0, 400)
  }
  if (patch.texts !== undefined) {
    if (typeof patch.texts !== 'object' || patch.texts === null || Array.isArray(patch.texts)) {
      templateError('Textos inválidos.')
    }
    const incoming = patch.texts as Record<string, unknown>
    const currentTexts = existing.texts as unknown as Record<string, unknown>
    const currentLabels = currentTexts.labels as Record<string, unknown>
    const incomingLabels = (incoming.labels ?? {}) as Record<string, unknown>
    candidate.texts = {
      ...currentTexts,
      ...incoming,
      labels: { ...currentLabels, ...incomingLabels },
    }
  }
  if (patch.layout !== undefined) {
    candidate.layout = patch.layout
  }
  if (patch.fonts !== undefined) {
    if (typeof patch.fonts !== 'object' || patch.fonts === null || Array.isArray(patch.fonts)) {
      templateError('Tipos de letra inválidos.')
    }
    candidate.fonts = { ...(existing.fonts as unknown as Record<string, unknown>), ...(patch.fonts as Record<string, unknown>) }
  }
  if (patch.width !== undefined) {
    if (typeof patch.width !== 'number' || !Number.isFinite(patch.width)) templateError('Largura inválida.')
    candidate.width = Math.round(patch.width)
  }
  if (patch.height !== undefined) {
    if (typeof patch.height !== 'number' || !Number.isFinite(patch.height)) templateError('Altura inválida.')
    candidate.height = Math.round(patch.height)
  }
  candidate.updatedAt = new Date().toISOString()

  let validated: TemplateRecord
  try {
    validated = validateTemplateRecord(candidate)
  } catch (error) {
    rethrowTemplateValidation(error, 'Modelo inválido.')
  }
  if (validated.width < 400 || validated.width > 3000 || validated.height < 400 || validated.height > 3000) {
    templateError('As dimensões devem estar entre 400 e 3000 píxeis.')
  }

  const event = await eventStore.read()
  // Gera primeiro o preview para não guardar um modelo cujo render falhe.
  const previewUrl = await writeTemplatePreview(validated, event)
  validated.previewUrl = previewUrl

  await templatesStore.update((draft) => {
    const index = draft.templates.findIndex((t) => t.id === id)
    if (index === -1) throw new AppError(404, 'template_not_found', 'Modelo não encontrado.')
    draft.templates[index] = validated
  })

  await addLog({
    type: 'template',
    action: 'template_updated',
    actor,
    message: `Modelo "${validated.name}" actualizado.`,
    meta: { templateId: id },
  })
  return validated
}

export async function selectTemplate(id: string, actor: string): Promise<TemplateRecord> {
  const template = await getTemplate(id)
  if (!template) throw new AppError(404, 'template_not_found', 'Modelo não encontrado.')
  await eventStore.update((draft) => {
    draft.selectedTemplateId = id
    draft.updatedAt = new Date().toISOString()
  })
  await addLog({
    type: 'template',
    action: 'template_selected',
    actor,
    message: `Modelo "${template.name}" seleccionado para o evento.`,
    meta: { templateId: id },
  })
  return template
}

export async function deleteTemplate(id: string, actor: string): Promise<void> {
  const { templates } = await templatesStore.read()
  const template = templates.find((t) => t.id === id)
  if (!template) throw new AppError(404, 'template_not_found', 'Modelo não encontrado.')
  if (template.builtIn) {
    templateError('Os modelos integrados não podem ser eliminados.', 409, 'template_builtin')
  }
  const event = await eventStore.read()
  if (event.selectedTemplateId === id) {
    templateError(
      'Este modelo está seleccionado para o evento. Seleccione outro antes de o eliminar.',
      409,
      'template_selected',
    )
  }
  const { invitations } = await import('./stores.js').then((m) => m.invitationsStore.read())
  if (invitations.some((inv) => inv.templateId === id)) {
    templateError(
      'Existem convites emitidos com este modelo; não é possível eliminá-lo.',
      409,
      'template_in_use',
    )
  }
  await templatesStore.update((draft) => {
    draft.templates = draft.templates.filter((t) => t.id !== id)
  })
  const dir = templateDir(id)
  await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
  await addLog({
    type: 'template',
    action: 'template_deleted',
    actor,
    message: `Modelo "${template.name}" eliminado.`,
    meta: { templateId: id },
  })
}

/** Recria pré-visualizações em falta (arranque do servidor). */
export async function ensureTemplatePreviews(): Promise<void> {
  const event = await eventStore.read()
  const { templates } = await templatesStore.read()
  for (const template of templates) {
    const safe = template.id.replace(/[^a-zA-Z0-9_-]/g, '')
    if (!safe) continue
    const previewPath = path.join(PUBLIC_TEMPLATES_DIR, safe, 'preview.png')
    try {
      await fs.access(previewPath)
    } catch {
      try {
        await writeTemplatePreview(template, event)
      } catch (error) {
        console.error(`[templates] Não foi possível gerar preview de ${template.id}:`, error)
      }
    }
  }
}

/** Gera um preview a partir de um modelo em rascunho (sem gravar). */
export async function previewDraftTemplate(draft: unknown, guestName?: string, guestTable?: string): Promise<Buffer> {
  let candidate: TemplateRecord
  try {
    candidate = validateTemplateRecord(draft)
  } catch (error) {
    rethrowTemplateValidation(error, 'Modelo inválido para pré-visualização.')
  }
  if (!candidate.backgroundUrl.startsWith('/templates/')) {
    templateError('O fundo do modelo deve estar em /templates/.')
  }
  const safeDraft = { ...candidate, backgroundUrl: candidate.backgroundUrl }
  const event = await eventStore.read()
  return renderPreview({
    template: safeDraft,
    event,
    sampleGuestName: guestName || 'Nome do Convidado',
    sampleTable: guestTable || '12',
    qrPayload: 'CONVITE-PRE-VISUALIZACAO',
  })
}

/** Gera um preview usando o evento actual e um convidado de exemplo (para o painel do evento). */
export async function previewEventInvitation(guestName?: string, guestTable?: string): Promise<Buffer> {
  const event = await eventStore.read()
  const { templates } = await templatesStore.read()
  const template =
    templates.find((t) => t.id === event.selectedTemplateId) ?? templates.find((t) => t.builtIn) ?? templates[0]
  if (!template) templateError('Nenhum modelo disponível.')
  return renderPreview({
    template,
    event,
    sampleGuestName: guestName || 'Nome do Convidado',
    sampleTable: guestTable || '12',
    qrPayload: 'CONVITE-PRE-VISUALIZACAO',
  })
}

/** Garante que a pasta de armazenamento base existe (usado no arranque). */
export async function ensureStorageDirs(): Promise<void> {
  await fs.mkdir(STORAGE_DIR, { recursive: true })
}
