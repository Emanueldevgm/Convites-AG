import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Palette,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type { TemplateRecord } from '../../../shared/types'
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
  cn,
} from '../../components/ui'
import TemplateEditor from '../../components/TemplateEditor'
import { useToast } from '../../components/Toast'
import {
  apiDelete,
  apiGet,
  apiPost,
  errorMessage,
  readFileAsDataUrl,
} from '../../lib/api'
import { formatDateTimeShort } from '../../lib/format'

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp']

function previewSrc(template: TemplateRecord): string {
  return `${template.previewUrl}?v=${encodeURIComponent(template.updatedAt)}`
}

/* ------------------------------------------------------------------ */
/* Modal: novo modelo a partir de imagem de fundo                      */
/* ------------------------------------------------------------------ */

function CreateTemplateModal({
  open,
  templates,
  defaultBaseId,
  onClose,
  onCreated,
}: {
  open: boolean
  templates: TemplateRecord[]
  defaultBaseId: string | null
  onClose: () => void
  onCreated: (template: TemplateRecord) => void
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [baseId, setBaseId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const previewRef = useRef<string | null>(null)

  const clearPreview = useCallback(() => {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current)
      previewRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const fallbackBase =
      templates.find((t) => t.id === defaultBaseId) ?? templates.find((t) => t.builtIn) ?? templates[0] ?? null
    setName('')
    setDescription('')
    setBaseId(fallbackBase?.id ?? '')
    setFile(null)
    clearPreview()
    setImagePreview(null)
    setNameError(null)
    setFileError(null)
    setFormError(null)
    setSubmitting(false)
    setDragging(false)
  }, [open, templates, defaultBaseId, clearPreview])

  useEffect(() => () => clearPreview(), [clearPreview])

  const acceptFile = (candidate: File) => {
    setFileError(null)
    setFormError(null)
    if (!ACCEPTED_TYPES.includes(candidate.type)) {
      setFileError('Formato não suportado. Utilize uma imagem PNG, JPG ou WEBP.')
      return
    }
    if (candidate.size > MAX_UPLOAD_BYTES) {
      setFileError('A imagem excede 12 MB. Utilize um ficheiro mais pequeno.')
      return
    }
    clearPreview()
    const url = URL.createObjectURL(candidate)
    previewRef.current = url
    setFile(candidate)
    setImagePreview(url)
  }

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const candidate = event.target.files?.[0]
    if (candidate) acceptFile(candidate)
    event.target.value = ''
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const candidate = event.dataTransfer.files?.[0]
    if (candidate) acceptFile(candidate)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    const cleanName = name.replace(/\s+/g, ' ').trim()
    let invalid = false
    if (cleanName.length < 2) {
      setNameError('Indique um nome para o modelo (mínimo 2 caracteres).')
      invalid = true
    } else if (cleanName.length > 120) {
      setNameError('O nome deve ter no máximo 120 caracteres.')
      invalid = true
    } else {
      setNameError(null)
    }
    if (!file) {
      setFileError('Escolha uma imagem de fundo para o modelo (PNG, JPG ou WEBP).')
      invalid = true
    }
    if (invalid) return

    setSubmitting(true)
    try {
      const backgroundDataUrl = await readFileAsDataUrl(file as File)
      const response = await apiPost<{ template: TemplateRecord }>('/api/templates', {
        name: cleanName,
        description: description.trim(),
        baseTemplateId: baseId || undefined,
        backgroundDataUrl,
      })
      toast.success(
        'Modelo criado',
        `“${response.template.name}” foi adicionado à galeria. Personalize agora os textos e as posições.`,
      )
      onCreated(response.template)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const base = templates.find((t) => t.id === baseId) ?? null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo modelo personalizado"
      description="Envie uma imagem de fundo em alta resolução (2160 × 3240 px recomendado) e escolha um modelo base para herdar a disposição dos textos."
      icon={ImagePlus}
      size="lg"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" form="create-template-form" icon={ImagePlus} loading={submitting}>
            {submitting ? 'A criar modelo...' : 'Criar modelo'}
          </Button>
        </>
      }
    >
      <form id="create-template-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {formError ? (
          <Alert tone="danger" title="Não foi possível criar o modelo">
            {formError}
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome do modelo" htmlFor="new-template-name" required error={nameError}>
            <Input
              id="new-template-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setNameError(null)
              }}
              maxLength={120}
              placeholder="Ex.: Elegante Verde & Ouro"
              invalid={Boolean(nameError)}
              autoComplete="off"
            />
          </Field>
          <Field label="Modelo base" htmlFor="new-template-base" hint="Herda a disposição dos campos e estilos.">
            <Select id="new-template-base" value={baseId} onChange={(event) => setBaseId(event.target.value)}>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                  {template.builtIn ? ' (integrado)' : ''}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Descrição" htmlFor="new-template-description" optional hint={`${description.length}/400 caracteres.`}>
          <Textarea
            id="new-template-description"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={400}
            placeholder="Breve descrição do estilo do modelo."
          />
        </Field>

        <div className="space-y-1.5">
          <p className="text-[13px] font-medium text-ink">
            Imagem de fundo <span className="text-wine">*</span>
          </p>
          <div
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'rounded-2xl border-2 border-dashed p-4 transition',
              dragging ? 'border-gold bg-gold-50' : 'border-line bg-cream/40',
              fileError && 'border-danger/50 bg-danger-50/40',
            )}
          >
            {imagePreview && file ? (
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <div className="relative shrink-0 overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-sm">
                  <img
                    src={imagePreview}
                    alt="Pré-visualização da imagem de fundo selecionada"
                    className="block h-[150px] w-auto max-w-[150px] rounded-lg object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <p className="break-words text-sm font-medium text-ink">{file.name}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB · será ajustada para a exportação 4K
                    {base ? ` (2160 × ${Math.round(2160 * (base.height / base.width))} px)` : ''}
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                    <Button variant="outline" size="sm" icon={Upload} onClick={() => inputRef.current?.click()}>
                      Trocar imagem
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={X}
                      onClick={() => {
                        clearPreview()
                        setImagePreview(null)
                        setFile(null)
                      }}
                    >
                      Remover
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center py-5 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-gold-dark shadow-sm">
                  <ImageIcon className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-medium text-ink">Arraste a imagem de fundo para aqui</p>
                <p className="mt-1 text-xs text-ink-muted">PNG, JPG ou WEBP · máx. 12 MB · mínimo 300 × 300 px</p>
                <Button variant="outline" size="sm" className="mt-4" icon={Upload} onClick={() => inputRef.current?.click()}>
                  Escolher imagem
                </Button>
              </div>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={onFileChange}
              aria-label="Escolher imagem de fundo"
            />
          </div>
          {fileError ? (
            <p className="text-xs font-medium text-danger" role="alert">
              {fileError}
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-ink-muted">
              Dica: evite colocar texto na imagem de fundo. Os textos, nomes, data, local e QR Code são desenhados por
              cima, de forma nítida e editável. A imagem não deve conter dados pessoais de convidados.
            </p>
          )}
        </div>

        {base ? (
          <div className="flex items-start gap-3 rounded-xl border border-line/80 bg-cream/50 px-3.5 py-3">
            <img
              src={previewSrc(base)}
              alt={`Miniatura do modelo base ${base.name}`}
              className="h-[84px] w-[56px] shrink-0 rounded-md border border-line object-cover"
            />
            <p className="text-xs leading-relaxed text-ink-muted">
              <strong className="font-medium text-ink-soft">Modelo base: {base.name}.</strong> O novo modelo começa com
              os mesmos textos, posições e cores, que poderá ajustar de seguida no editor visual.
            </p>
          </div>
        ) : null}
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Modal: pré-visualização ampliada                                    */
/* ------------------------------------------------------------------ */

function TemplateLightbox({
  template,
  isSelected,
  selecting,
  onClose,
  onSelect,
  onEdit,
}: {
  template: TemplateRecord | null
  isSelected: boolean
  selecting: boolean
  onClose: () => void
  onSelect: () => void
  onEdit: () => void
}) {
  return (
    <Modal
      open={template !== null}
      onClose={onClose}
      title={template ? template.name : 'Pré-visualização'}
      description={template?.description || undefined}
      icon={Eye}
      size="xl"
      footer={
        template ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Fechar
            </Button>
            <Button variant="outline" icon={Pencil} onClick={onEdit}>
              Personalizar
            </Button>
            {!isSelected ? (
              <Button icon={Check} loading={selecting} onClick={onSelect}>
                Selecionar como modelo ativo
              </Button>
            ) : (
              <Badge tone="success" dot>
                Modelo ativo
              </Badge>
            )}
          </>
        ) : null
      }
    >
      {template ? (
        <div className="grid gap-6 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <div className="mx-auto w-full max-w-[300px]">
            <img
              src={previewSrc(template)}
              alt={`Pré-visualização do modelo ${template.name}`}
              className="block h-auto w-full rounded-xl border border-line shadow-card"
            />
          </div>
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge tone={isSelected ? 'success' : 'neutral'} dot={isSelected}>
                {isSelected ? 'Modelo ativo' : 'Não selecionado'}
              </Badge>
              <Badge tone={template.builtIn ? 'gold' : 'info'}>{template.builtIn ? 'Integrado' : 'Personalizado'}</Badge>
              <Badge tone="neutral">
                {template.width} × {template.height} px · PNG
              </Badge>
            </div>
            <dl className="grid gap-2.5 rounded-xl border border-line/80 bg-cream/50 p-3.5 text-[13px]">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-ink-muted">Identificador</dt>
                <dd className="break-all text-right font-mono text-xs text-ink-soft">{template.id}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-ink-muted">Título</dt>
                <dd className="text-right text-ink">{template.texts.heading}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-ink-muted">Introdução</dt>
                <dd className="max-w-[280px] text-right leading-snug text-ink-soft">{template.texts.intro}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-ink-muted">Mensagem</dt>
                <dd className="max-w-[280px] text-right leading-snug text-ink-soft">{template.texts.message}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-ink-muted">Atualizado</dt>
                <dd className="text-right text-ink-soft">{formatDateTimeShort(template.updatedAt)}</dd>
              </div>
            </dl>
            <Alert tone="info">
              Os convites são gerados com o modelo indicado como ativo. Alterar o modelo ativo aplica-se apenas a
              convites novos ou novamente gerados; convites já emitidos mantêm a imagem original.
            </Alert>
          </div>
        </div>
      ) : null}
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function Templates() {
  const toast = useToast()
  const [templates, setTemplates] = useState<TemplateRecord[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<TemplateRecord | null>(null)
  const [lightboxId, setLightboxId] = useState<string | null>(null)
  const [selectingId, setSelectingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TemplateRecord | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const response = await apiGet<{ templates: TemplateRecord[]; selectedTemplateId: string | null }>(
        '/api/templates',
      )
      setTemplates(response.templates)
      setSelectedId(response.selectedTemplateId)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === selectedId) ?? null,
    [templates, selectedId],
  )
  const lightbox = useMemo(
    () => templates.find((template) => template.id === lightboxId) ?? null,
    [templates, lightboxId],
  )

  const handleSelect = async (template: TemplateRecord) => {
    if (template.id === selectedId) return
    setSelectingId(template.id)
    try {
      await apiPost(`/api/templates/${template.id}/select`)
      setSelectedId(template.id)
      toast.success('Modelo ativo atualizado', `“${template.name}” será usado nos próximos convites gerados.`)
    } catch (err) {
      toast.error('Não foi possível selecionar o modelo', errorMessage(err))
    } finally {
      setSelectingId(null)
    }
  }

  const handleSaved = useCallback((saved: TemplateRecord) => {
    setTemplates((current) => current.map((template) => (template.id === saved.id ? saved : template)))
  }, [])

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await apiDelete(`/api/templates/${deleteTarget.id}`)
      toast.success('Modelo eliminado', `“${deleteTarget.name}” foi removido da galeria.`)
      setDeleteTarget(null)
      await load(true)
    } catch (err) {
      setDeleteError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const openEditorFor = (template: TemplateRecord) => {
    setLightboxId(null)
    setEditing(template)
  }

  const handleCreated = (created: TemplateRecord) => {
    setCreateOpen(false)
    setTemplates((current) => [...current, created])
    setEditing(created)
  }

  const builtInCount = templates.filter((template) => template.builtIn).length
  const customCount = templates.length - builtInCount

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Galeria e personalização"
        title="Modelos de convite"
        subtitle="Escolha o modelo ativo, personalize textos, posições, cores e tipografia, ou crie modelos próprios a partir de uma imagem de fundo."
        actions={
          <>
            <Button variant="outline" icon={RefreshCw} loading={refreshing} onClick={() => void load(true)}>
              Atualizar
            </Button>
            <Button icon={ImagePlus} onClick={() => setCreateOpen(true)} disabled={templates.length === 0}>
              Novo modelo
            </Button>
          </>
        }
      />

      {/* Modelo ativo em destaque */}
      {!loading && !error && selectedTemplate ? (
        <section className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-wine-deeper via-wine-dark to-[#4A0E19] text-cream shadow-lift">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-gold-light/15" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-24 left-1/4 h-56 w-56 rounded-full border border-gold-light/10" aria-hidden="true" />
          <div className="relative flex flex-col gap-6 p-5 sm:p-7 md:flex-row md:items-center">
            <button
              type="button"
              onClick={() => setLightboxId(selectedTemplate.id)}
              className="group relative mx-auto block w-[132px] shrink-0 overflow-hidden rounded-xl ring-1 ring-gold-light/40 shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light sm:w-[150px] md:mx-0"
              aria-label={`Ampliar pré-visualização do modelo ativo ${selectedTemplate.name}`}
            >
              <img
                src={previewSrc(selectedTemplate)}
                alt={`Modelo ativo: ${selectedTemplate.name}`}
                className="block aspect-[2/3] w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-wine-deeper/0 opacity-0 transition group-hover:bg-wine-deeper/35 group-hover:opacity-100">
                <Eye className="h-6 w-6 text-white" aria-hidden="true" />
              </span>
            </button>
            <div className="min-w-0 flex-1 text-center md:text-left">
              <p className="inline-flex items-center gap-2 rounded-full border border-gold-light/30 bg-white/[0.06] px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.22em] text-gold-light">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Modelo ativo
              </p>
              <h2 className="mt-3 font-display text-[28px] font-semibold leading-tight text-cream sm:text-3xl">
                {selectedTemplate.name}
              </h2>
              <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-cream/70 md:mx-0">
                {selectedTemplate.description || 'Sem descrição.'}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2 md:justify-start">
                <Button
                  variant="gold"
                  icon={Pencil}
                  onClick={() => openEditorFor(selectedTemplate)}
                  className="border-0"
                >
                  Personalizar modelo ativo
                </Button>
                <Button
                  variant="outline"
                  icon={Eye}
                  onClick={() => setLightboxId(selectedTemplate.id)}
                  className="border-gold-light/35 bg-transparent text-cream hover:border-gold-light hover:bg-white/10 hover:text-white"
                >
                  Ver em tamanho maior
                </Button>
              </div>
            </div>
            <div className="hidden shrink-0 flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 text-xs text-cream/70 lg:flex">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-gold-light" aria-hidden="true" />
                Aplicado aos novos convites
              </span>
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-gold-light" aria-hidden="true" />
                QR Code e nome do convidado automáticos
              </span>
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-gold-light" aria-hidden="true" />
                Exportação em PNG 4K de alta qualidade
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* Galeria */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-semibold text-ink">Galeria</h2>
            <Badge tone="neutral">{templates.length} modelo(s)</Badge>
            {builtInCount > 0 ? <Badge tone="gold">{builtInCount} integrado(s)</Badge> : null}
            {customCount > 0 ? <Badge tone="info">{customCount} personalizado(s)</Badge> : null}
          </div>
          <Link
            to="/admin/evento"
            className="text-[13px] font-medium text-wine underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            Editar dados do evento
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="animate-pulse rounded-2xl border border-line/70 bg-white p-4">
                <div className="mx-auto aspect-[2/3] w-full max-w-[230px] rounded-xl bg-cream-dark" />
                <div className="mx-auto mt-4 h-5 w-2/3 rounded bg-cream-dark" />
                <div className="mt-2 h-3 w-full rounded bg-cream" />
                <div className="mt-5 h-10 w-full rounded-xl bg-cream" />
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Não foi possível carregar os modelos"
            description={error}
            action={
              <Button icon={RefreshCw} onClick={() => void load()}>
                Tentar novamente
              </Button>
            }
          />
        ) : templates.length === 0 ? (
          <EmptyState
            icon={Palette}
            title="Sem modelos disponíveis"
            description="Não existem modelos na galeria. Crie um novo modelo a partir de uma imagem de fundo."
            action={
              <Button icon={ImagePlus} onClick={() => setCreateOpen(true)}>
                Novo modelo
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-5 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
            {templates.map((template) => {
              const isSelected = template.id === selectedId
              const selecting = selectingId === template.id
              return (
                <li
                  key={template.id}
                  className={cn(
                    'flex flex-col overflow-hidden rounded-2xl border bg-white shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift',
                    isSelected ? 'border-gold ring-1 ring-gold/40' : 'border-line/80',
                  )}
                >
                  <div className="relative bg-gradient-to-b from-cream to-cream-dark/70 p-4">
                    <div className="mx-auto flex max-w-[220px] items-center justify-center">
                      <button
                        type="button"
                        onClick={() => setLightboxId(template.id)}
                        className="group relative block w-full overflow-hidden rounded-lg bg-white shadow-lift ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
                        aria-label={`Ver pré-visualização ampliada do modelo ${template.name}`}
                        title="Ver em tamanho maior"
                      >
                        <img
                          src={previewSrc(template)}
                          alt={`Pré-visualização do modelo ${template.name}`}
                          className="block aspect-[2/3] w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                          loading="lazy"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-wine-deeper/0 opacity-0 transition group-hover:bg-wine-deeper/35 group-hover:opacity-100">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium text-wine shadow-sm">
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Ampliar
                          </span>
                        </span>
                      </button>
                    </div>
                    <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
                      {isSelected ? (
                        <Badge tone="success" dot>
                          Ativo
                        </Badge>
                      ) : null}
                    </div>
                    <div className="absolute right-3 top-3">
                      <Badge tone={template.builtIn ? 'gold' : 'info'}>{template.builtIn ? 'Integrado' : 'Personalizado'}</Badge>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="font-display text-[21px] font-semibold leading-tight text-ink">{template.name}</h3>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                      {template.description || 'Sem descrição.'}
                    </p>
                    <p className="mt-2 text-[11px] text-ink-muted">
                      {template.width} × {template.height} px · atualizado {formatDateTimeShort(template.updatedAt)}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/60 pt-4">
                      {isSelected ? (
                        <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-success-50 px-3 text-[13px] font-medium text-success">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Modelo ativo
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          icon={Check}
                          loading={selecting}
                          disabled={selectingId !== null}
                          onClick={() => void handleSelect(template)}
                        >
                          Selecionar
                        </Button>
                      )}
                      <Button size="sm" variant="outline" icon={Pencil} onClick={() => openEditorFor(template)}>
                        Personalizar
                      </Button>
                      {!template.builtIn ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={Trash2}
                          className="ml-auto text-danger/80 hover:bg-danger-50 hover:text-danger"
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(template)
                          }}
                          aria-label={`Eliminar modelo ${template.name}`}
                          title="Eliminar modelo"
                        />
                      ) : null}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-line/80 bg-white/70 px-4 py-3.5 text-[13px] leading-relaxed text-ink-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
        <p>
          Os modelos integrados não podem ser eliminados, mas podem ser personalizados livremente. Modelos personalizados
          podem ser removidos enquanto não estiverem selecionados para o evento nem associados a convites emitidos.
        </p>
      </div>

      <CreateTemplateModal
        open={createOpen}
        templates={templates}
        defaultBaseId={selectedId}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />

      <TemplateEditor
        open={editing !== null}
        template={editing}
        onClose={() => setEditing(null)}
        onSaved={(saved) => {
          handleSaved(saved)
          setEditing((current) => (current && current.id === saved.id ? saved : current))
        }}
      />

      <TemplateLightbox
        template={lightbox}
        isSelected={lightbox ? lightbox.id === selectedId : false}
        selecting={lightbox ? selectingId === lightbox.id : false}
        onClose={() => setLightboxId(null)}
        onSelect={() => {
          if (lightbox) void handleSelect(lightbox)
        }}
        onEdit={() => {
          if (lightbox) openEditorFor(lightbox)
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Eliminar modelo"
        description={
          deleteTarget
            ? `Tem a certeza de que pretende eliminar o modelo “${deleteTarget.name}”? A imagem de fundo e a pré-visualização serão removidas. Esta ação não pode ser anulada.`
            : undefined
        }
        confirmLabel="Eliminar modelo"
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
      >
        {deleteError ? (
          <Alert tone="danger" title="Não foi possível eliminar">
            {deleteError}
          </Alert>
        ) : null}
      </ConfirmDialog>

      {/* Indicador de carregamento acessível */}
      {loading ? (
        <span className="sr-only" role="status">
          <Spinner className="h-4 w-4" /> A carregar modelos...
        </span>
      ) : null}
    </div>
  )
}
