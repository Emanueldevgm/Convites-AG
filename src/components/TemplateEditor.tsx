import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
} from 'react'
import {
  AlertTriangle,
  Check,
  Eye,
  Image as ImageIcon,
  LayoutTemplate,
  ListPlus,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Type as TypeIcon,
} from 'lucide-react'
import type {
  FieldRole,
  FieldSpec,
  FontRole,
  TemplateRecord,
  TextAlign,
} from '../../shared/types'
import {
  Alert,
  Button,
  Checkbox,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  cn,
} from './ui'
import { useToast } from './Toast'
import { apiBlob, apiPut, errorMessage } from '../lib/api'

/* ------------------------------------------------------------------ */
/* Metadados dos campos                                                */
/* ------------------------------------------------------------------ */

const FIELD_GROUPS: Array<{ group: string; roles: Array<{ role: FieldRole; label: string }> }> = [
  {
    group: 'Cabeçalho e apresentação',
    roles: [
      { role: 'heading', label: 'Título' },
      { role: 'subheading', label: 'Subtítulo' },
      { role: 'intro', label: 'Introdução' },
      { role: 'ceremonyTitle', label: 'Nome da cerimónia (automático)' },
      { role: 'lead', label: 'Texto de ligação' },
    ],
  },
  {
    group: 'Nomes dos anfitriões',
    roles: [
      { role: 'groomName', label: 'Nome do anfitrião (automático)' },
      { role: 'ampersand', label: 'Símbolo &' },
      { role: 'brideName', label: 'Nome da homenageada (automático)' },
    ],
  },
  {
    group: 'Data, horário e local',
    roles: [
      { role: 'dateLabel', label: 'Rótulo da data' },
      { role: 'dateValue', label: 'Data (automático)' },
      { role: 'timeLabel', label: 'Rótulo do horário' },
      { role: 'timeValue', label: 'Horário (automático)' },
      { role: 'venueLabel', label: 'Rótulo do local' },
      { role: 'venueValue', label: 'Local e endereço (automático)' },
    ],
  },
  {
    group: 'Mensagem e rodapé',
    roles: [
      { role: 'message', label: 'Mensagem' },
      { role: 'quote', label: 'Frase / citação' },
      { role: 'footer', label: 'Rodapé' },
    ],
  },
  {
    group: 'Convidado e mesa',
    roles: [
      { role: 'guestLabel', label: 'Rótulo do convidado' },
      { role: 'guestName', label: 'Nome do convidado (automático)' },
      { role: 'tableValue', label: 'Mesa (automático)' },
    ],
  },
]

const FIELD_LABELS: Record<FieldRole, string> = FIELD_GROUPS.reduce(
  (acc, group) => {
    for (const item of group.roles) acc[item.role] = item.label
    return acc
  },
  {} as Record<FieldRole, string>,
)

const FONT_OPTIONS: Array<{ value: FontRole; label: string }> = [
  { value: 'script', label: 'Manuscrita (Great Vibes)' },
  { value: 'serif', label: 'Serifada (Old Standard)' },
  { value: 'serifBold', label: 'Serifada negrito' },
  { value: 'serifItalic', label: 'Serifada itálico' },
]

const ALIGN_OPTIONS: Array<{ value: TextAlign; label: string }> = [
  { value: 'left', label: 'Esquerda' },
  { value: 'center', label: 'Centro' },
  { value: 'right', label: 'Direita' },
]

type EditTab = 'texts' | 'fields' | 'elements' | 'general'

const TABS: Array<{ id: EditTab; label: string; icon: typeof TypeIcon }> = [
  { id: 'texts', label: 'Textos', icon: TypeIcon },
  { id: 'fields', label: 'Campos', icon: SlidersHorizontal },
  { id: 'elements', label: 'Elementos', icon: LayoutTemplate },
  { id: 'general', label: 'Geral', icon: Palette },
]

const DEFAULT_DIVIDER = { x1: 262, x2: 762, y: 1050, color: '#B58B3A', lineWidth: 1.6, ornament: true }
const DEFAULT_ICONS = { enabled: true, color: '#A51C24', size: 46, y: 814 }
const DEFAULT_TABLE_BOX = {
  x: 312,
  y: 1222,
  width: 400,
  height: 56,
  stroke: '#C9AE84',
  fill: 'rgba(255, 255, 255, 0.65)',
}

/* ------------------------------------------------------------------ */
/* Controlos auxiliares                                                */
/* ------------------------------------------------------------------ */

interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'id' | 'min' | 'max' | 'step'> {
  id?: string
  value: number | undefined
  onChange: (value: number | undefined) => void
  min?: number
  max?: number
  optional?: boolean
}

function NumberInput({ value, onChange, min, max, optional = false, ...rest }: NumberInputProps) {
  const [text, setText] = useState(value === undefined ? '' : String(value))
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setText(value === undefined ? '' : String(value))
  }, [value])

  const normalized = text.trim().replace(',', '.')
  const parsed = normalized === '' ? undefined : Number(normalized)
  const valid =
    parsed !== undefined &&
    Number.isFinite(parsed) &&
    (min === undefined || parsed >= min) &&
    (max === undefined || parsed <= max)
  const invalid = text.trim() !== '' && !valid
  const rangeLabel =
    min !== undefined && max !== undefined
      ? `${min}–${max}`
      : min !== undefined
        ? `≥ ${min}`
        : max !== undefined
          ? `≤ ${max}`
          : null

  return (
    <Input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      value={text}
      invalid={invalid}
      title={invalid && rangeLabel ? `Valor entre ${rangeLabel}` : undefined}
      onFocus={(event) => {
        focused.current = true
        rest.onFocus?.(event)
      }}
      onBlur={(event) => {
        focused.current = false
        if (!valid) {
          if (optional && text.trim() === '') onChange(undefined)
          setText(value === undefined ? '' : String(value))
        } else if (value !== parsed) {
          onChange(parsed)
        }
        rest.onBlur?.(event)
      }}
      onChange={(event) => {
        const raw = event.target.value
        setText(raw)
        if (raw.trim() === '') {
          if (optional) onChange(undefined)
          return
        }
        const n = Number(raw.trim().replace(',', '.'))
        if (Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)) {
          onChange(n)
        }
      }}
    />
  )
}

function ColorControl({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  value: string
  onChange: (value: string) => void
}) {
  const isHex6 = /^#[0-9a-fA-F]{6}$/.test(value)
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex items-center gap-2">
        <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <span className="absolute inset-0" style={{ background: value }} aria-hidden="true" />
          {isHex6 ? (
            <input
              type="color"
              value={value}
              onChange={(event) => onChange(event.target.value.toUpperCase())}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label={`Escolher cor: ${label}`}
              tabIndex={-1}
            />
          ) : null}
        </span>
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="font-mono text-[13px]"
          spellCheck={false}
          autoComplete="off"
          placeholder="#B58B3A"
        />
      </div>
    </Field>
  )
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line/80 bg-cream/40 px-3.5 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{description}</span> : null}
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span
          className={cn(
            'block h-6 w-11 rounded-full transition-colors',
            checked ? 'bg-wine' : 'bg-line',
          )}
          aria-hidden="true"
        />
        <span
          className={cn(
            'pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
          aria-hidden="true"
        />
      </span>
    </label>
  )
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

export default function TemplateEditor({
  open,
  template,
  onClose,
  onSaved,
}: {
  open: boolean
  template: TemplateRecord | null
  onClose: () => void
  onSaved: (template: TemplateRecord) => void
}) {
  const toast = useToast()
  const [base, setBase] = useState<TemplateRecord | null>(null)
  const [draft, setDraft] = useState<TemplateRecord | null>(null)
  const [tab, setTab] = useState<EditTab>('texts')
  const [selectedRole, setSelectedRole] = useState<FieldRole>('guestName')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const [guestName, setGuestName] = useState('Maria dos Santos')
  const [guestTable, setGuestTable] = useState('12')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewNonce, setPreviewNonce] = useState(0)
  const previewUrlRef = useRef<string | null>(null)

  // Sincronizar o rascunho quando o modelo em edição muda
  useEffect(() => {
    if (!open || !template) {
      setBase(null)
      setDraft(null)
      return
    }
    const clone = structuredClone(template)
    setBase(clone)
    setDraft(structuredClone(clone))
    setTab('texts')
    setSaveError(null)
    setConfirmDiscard(false)
    setSaving(false)
  }, [open, template])

  const dirty = useMemo(() => {
    if (!base || !draft) return false
    return JSON.stringify(base) !== JSON.stringify(draft)
  }, [base, draft])

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }, [])

  const replacePreview = useCallback(
    (url: string | null) => {
      revokePreview()
      previewUrlRef.current = url
      setPreviewUrl(url)
    },
    [revokePreview],
  )

  // Limpar URL temporário ao fechar / desmontar
  useEffect(() => {
    if (!open) {
      replacePreview(null)
      setPreviewError(null)
      setPreviewLoading(false)
    }
  }, [open, replacePreview])

  useEffect(() => () => revokePreview(), [revokePreview])

  // Pré-visualização em direto (com atraso)
  useEffect(() => {
    if (!open || !draft) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true)
      setPreviewError(null)
      try {
        const { blob } = await apiBlob('/api/templates/preview', {
          method: 'POST',
          body: { template: draft, guestName: guestName.trim() || undefined, guestTable: guestTable.trim() || undefined },
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        replacePreview(URL.createObjectURL(blob))
      } catch (error) {
        if (controller.signal.aborted || (error as Error)?.name === 'AbortError') return
        setPreviewError(errorMessage(error))
      } finally {
        if (!controller.signal.aborted) setPreviewLoading(false)
      }
    }, 550)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [draft, guestName, guestTable, open, previewNonce, replacePreview])

  // Aviso ao fechar/recarregar o separador com alterações por guardar
  useEffect(() => {
    if (!open || !dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [open, dirty])

  const requestClose = useCallback(() => {
    if (saving) return
    if (dirty) {
      setConfirmDiscard(true)
      return
    }
    onClose()
  }, [dirty, onClose, saving])

  /* ----------------------------- Edição ---------------------------- */

  const patchDraft = useCallback((patch: Partial<TemplateRecord>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current))
    setSaveError(null)
  }, [])

  const updateText = (field: string, value: string) => {
    setDraft((current) => (current ? { ...current, texts: { ...current.texts, [field]: value } } : current))
    setSaveError(null)
  }

  const updateLabel = (field: keyof TemplateRecord['texts']['labels'], value: string) => {
    setDraft((current) =>
      current
        ? { ...current, texts: { ...current.texts, labels: { ...current.texts.labels, [field]: value } } }
        : current,
    )
    setSaveError(null)
  }

  const updateFieldSpec = (role: FieldRole, patch: Partial<FieldSpec>) => {
    setDraft((current) => {
      if (!current) return current
      const layout = current.layout
      return {
        ...current,
        layout: {
          ...layout,
          fields: { ...layout.fields, [role]: { ...layout.fields[role], ...patch } },
        },
      }
    })
    setSaveError(null)
  }

  const updateQr = (patch: Partial<TemplateRecord['layout']['qr']>) => {
    setDraft((current) =>
      current ? { ...current, layout: { ...current.layout, qr: { ...current.layout.qr, ...patch } } } : current,
    )
    setSaveError(null)
  }

  const updateLayout = (patch: Partial<TemplateRecord['layout']>) => {
    setDraft((current) => (current ? { ...current, layout: { ...current.layout, ...patch } } : current))
    setSaveError(null)
  }

  const updateDivider = (index: number, patch: Partial<TemplateRecord['layout']['dividers'][number]>) => {
    setDraft((current) => {
      if (!current) return current
      const dividers = current.layout.dividers.map((item, i) => (i === index ? { ...item, ...patch } : item))
      return { ...current, layout: { ...current.layout, dividers } }
    })
    setSaveError(null)
  }

  const addDivider = () => {
    setDraft((current) => {
      if (!current) return current
      const dividers = [...current.layout.dividers, { ...DEFAULT_DIVIDER }]
      return { ...current, layout: { ...current.layout, dividers } }
    })
    setSaveError(null)
  }

  const removeDivider = (index: number) => {
    setDraft((current) => {
      if (!current) return current
      const dividers = current.layout.dividers.filter((_, i) => i !== index)
      return { ...current, layout: { ...current.layout, dividers } }
    })
    setSaveError(null)
  }

  const handleReset = () => {
    if (!base) return
    setDraft(structuredClone(base))
    setSaveError(null)
    toast.info('Alterações descartadas', 'O modelo foi reposto com os valores guardados.')
  }

  const handleSave = async () => {
    if (!draft) return
    if (draft.name.trim().length < 2) {
      setSaveError('O nome do modelo deve ter pelo menos 2 caracteres.')
      setTab('general')
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      const response = await apiPut<{ template: TemplateRecord }>(`/api/templates/${draft.id}`, {
        name: draft.name.trim(),
        description: draft.description.trim(),
        texts: draft.texts,
        layout: draft.layout,
        fonts: draft.fonts,
        width: draft.width,
        height: draft.height,
      })
      const saved = structuredClone(response.template)
      setBase(saved)
      setDraft(structuredClone(saved))
      onSaved(saved)
      toast.success('Modelo atualizado', `As alterações a “${saved.name}” foram guardadas e a pré-visualização foi regenerada.`)
    } catch (error) {
      setSaveError(errorMessage(error))
      toast.error('Não foi possível guardar o modelo', errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  if (!open || !template || !draft) return null

  const fieldSpec = draft.layout.fields[selectedRole]
  const icons = draft.layout.icons
  const tableBox = draft.layout.tableBox

  return (
    <>
      <Modal
        open={open}
        onClose={requestClose}
        title={`Personalizar — ${template.name}`}
        description="Ajuste os textos, posições, cores e elementos do convite. A pré-visualização é atualizada à medida que edita."
        icon={Palette}
        size="full"
        closeOnBackdrop={!saving}
        hideClose={saving}
        footer={
          <>
            <span className="mr-auto hidden items-center gap-2 text-xs text-ink-muted sm:inline-flex">
              {dirty ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
                  Alterações por guardar
                </>
              ) : (
                <>
                  <Check className="h-4 w-4 text-success" aria-hidden="true" />
                  Sem alterações por guardar
                </>
              )}
            </span>
            <Button variant="outline" icon={RotateCcw} onClick={handleReset} disabled={!dirty || saving}>
              Repor
            </Button>
            <Button variant="outline" onClick={requestClose} disabled={saving}>
              Fechar
            </Button>
            <Button icon={Save} loading={saving} disabled={!dirty} onClick={() => void handleSave()}>
              {saving ? 'A guardar...' : 'Guardar alterações'}
            </Button>
          </>
        }
      >
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[minmax(0,1fr)_370px]">
          {/* Coluna de edição */}
          <div className="min-w-0">
            <div className="scroll-slim -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Secções de personalização">
              {TABS.map((item) => {
                const Icon = item.icon
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      'inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold',
                      active
                        ? 'bg-wine text-white shadow-sm'
                        : 'border border-line/80 bg-white text-ink-soft hover:border-gold/60 hover:text-wine',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </button>
                )
              })}
            </div>

            {saveError ? (
              <Alert tone="danger" title="Não foi possível guardar as alterações" className="mb-4">
                {saveError}
              </Alert>
            ) : null}

            {/* ----------------------------- TEXTOS ----------------------------- */}
            {tab === 'texts' ? (
              <div className="space-y-5" role="tabpanel">
                <Alert tone="info">
                  Os campos marcados como <strong>automáticos</strong> são preenchidos com os dados do evento e de cada
                  convidado. Pode ajustar a posição, o tamanho e a cor desses campos no separador{' '}
                  <button
                    type="button"
                    onClick={() => setTab('fields')}
                    className="font-medium text-wine underline underline-offset-2"
                  >
                    Campos
                  </button>
                  .
                </Alert>

                <section className="space-y-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Cabeçalho e apresentação</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Título" htmlFor="tpl-heading" hint="Linha curta no topo (ex.: Convite Especial).">
                      <Input
                        id="tpl-heading"
                        value={draft.texts.heading}
                        onChange={(event) => updateText('heading', event.target.value)}
                        maxLength={120}
                      />
                    </Field>
                    <Field label="Subtítulo" htmlFor="tpl-subheading" hint="Segunda linha do cabeçalho.">
                      <Input
                        id="tpl-subheading"
                        value={draft.texts.subheading}
                        onChange={(event) => updateText('subheading', event.target.value)}
                        maxLength={120}
                      />
                    </Field>
                  </div>
                  <Field label="Introdução" htmlFor="tpl-intro" hint={`${draft.texts.intro.length}/600 caracteres.`}>
                    <Textarea
                      id="tpl-intro"
                      rows={3}
                      value={draft.texts.intro}
                      onChange={(event) => updateText('intro', event.target.value)}
                      maxLength={600}
                    />
                  </Field>
                  <Field label="Texto de ligação" htmlFor="tpl-lead" hint={`${draft.texts.lead.length}/600 caracteres.`}>
                    <Textarea
                      id="tpl-lead"
                      rows={2}
                      value={draft.texts.lead}
                      onChange={(event) => updateText('lead', event.target.value)}
                      maxLength={600}
                    />
                  </Field>
                </section>

                <div className="gold-rule" aria-hidden="true" />

                <section className="space-y-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Mensagem e rodapé</h3>
                  <Field label="Mensagem" htmlFor="tpl-message" hint={`${draft.texts.message.length}/400 caracteres.`}>
                    <Textarea
                      id="tpl-message"
                      rows={2}
                      value={draft.texts.message}
                      onChange={(event) => updateText('message', event.target.value)}
                      maxLength={400}
                    />
                  </Field>
                  <Field label="Frase / citação" htmlFor="tpl-quote" hint={`${draft.texts.quote.length}/600 caracteres.`}>
                    <Textarea
                      id="tpl-quote"
                      rows={2}
                      value={draft.texts.quote}
                      onChange={(event) => updateText('quote', event.target.value)}
                      maxLength={600}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Rodapé" htmlFor="tpl-footer">
                      <Input
                        id="tpl-footer"
                        value={draft.texts.footer}
                        onChange={(event) => updateText('footer', event.target.value)}
                        maxLength={120}
                      />
                    </Field>
                    <Field label="Símbolo entre nomes" htmlFor="tpl-ampersand" hint="Habitualmente “&”.">
                      <Input
                        id="tpl-ampersand"
                        value={draft.texts.ampersand}
                        onChange={(event) => updateText('ampersand', event.target.value)}
                        maxLength={10}
                      />
                    </Field>
                  </div>
                </section>

                <div className="gold-rule" aria-hidden="true" />

                <section className="space-y-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Rótulos</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Rótulo da data" htmlFor="tpl-label-date">
                      <Input
                        id="tpl-label-date"
                        value={draft.texts.labels.date}
                        onChange={(event) => updateLabel('date', event.target.value)}
                        maxLength={60}
                      />
                    </Field>
                    <Field label="Rótulo do horário" htmlFor="tpl-label-time">
                      <Input
                        id="tpl-label-time"
                        value={draft.texts.labels.time}
                        onChange={(event) => updateLabel('time', event.target.value)}
                        maxLength={60}
                      />
                    </Field>
                    <Field label="Rótulo do local" htmlFor="tpl-label-venue">
                      <Input
                        id="tpl-label-venue"
                        value={draft.texts.labels.venue}
                        onChange={(event) => updateLabel('venue', event.target.value)}
                        maxLength={60}
                      />
                    </Field>
                    <Field label="Rótulo do convidado" htmlFor="tpl-label-guest">
                      <Input
                        id="tpl-label-guest"
                        value={draft.texts.labels.guest}
                        onChange={(event) => updateLabel('guest', event.target.value)}
                        maxLength={80}
                      />
                    </Field>
                    <Field label="Rótulo da mesa" htmlFor="tpl-label-table" hint="O valor da mesa é acrescentado automaticamente.">
                      <Input
                        id="tpl-label-table"
                        value={draft.texts.labels.table}
                        onChange={(event) => updateLabel('table', event.target.value)}
                        maxLength={60}
                      />
                    </Field>
                  </div>
                </section>
              </div>
            ) : null}

            {/* ----------------------------- CAMPOS ----------------------------- */}
            {tab === 'fields' ? (
              <div className="space-y-4" role="tabpanel">
                <Field
                  label="Campo a personalizar"
                  htmlFor="tpl-field-select"
                  hint="Selecione o elemento do convite e ajuste a posição (em píxeis, a partir do canto superior esquerdo), as dimensões e o estilo do texto."
                >
                  <Select
                    id="tpl-field-select"
                    value={selectedRole}
                    onChange={(event) => setSelectedRole(event.target.value as FieldRole)}
                  >
                    {FIELD_GROUPS.map((group) => (
                      <optgroup key={group.group} label={group.group}>
                        {group.roles.map((item) => (
                          <option key={item.role} value={item.role}>
                            {item.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>

                <div className="rounded-2xl border border-line/80 bg-cream/40 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-lg font-semibold text-ink">{FIELD_LABELS[selectedRole]}</p>
                    <code className="rounded-md bg-white px-2 py-0.5 text-[11px] text-ink-muted">{selectedRole}</code>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Posição horizontal (X)" htmlFor="field-x" hint="0–1024 (centro em 512).">
                      <NumberInput
                        id="field-x"
                        value={fieldSpec.x}
                        onChange={(value) => updateFieldSpec(selectedRole, { x: value ?? 0 })}
                        min={-10000}
                        max={20000}
                      />
                    </Field>
                    <Field label="Posição vertical (Y)" htmlFor="field-y" hint="Linha de base do texto.">
                      <NumberInput
                        id="field-y"
                        value={fieldSpec.y}
                        onChange={(value) => updateFieldSpec(selectedRole, { y: value ?? 0 })}
                        min={-10000}
                        max={20000}
                      />
                    </Field>
                    <Field label="Largura máxima" htmlFor="field-max-width" hint="Largura da caixa de texto em píxeis.">
                      <NumberInput
                        id="field-max-width"
                        value={fieldSpec.maxWidth}
                        onChange={(value) => updateFieldSpec(selectedRole, { maxWidth: value ?? 1 })}
                        min={1}
                        max={20000}
                      />
                    </Field>
                    <Field label="Alinhamento" htmlFor="field-align">
                      <Select
                        id="field-align"
                        value={fieldSpec.align}
                        onChange={(event) => updateFieldSpec(selectedRole, { align: event.target.value as TextAlign })}
                      >
                        {ALIGN_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Tipo de letra" htmlFor="field-font">
                      <Select
                        id="field-font"
                        value={fieldSpec.font}
                        onChange={(event) => updateFieldSpec(selectedRole, { font: event.target.value as FontRole })}
                      >
                        {FONT_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <ColorControl
                      id="field-color"
                      label="Cor do texto"
                      value={fieldSpec.color}
                      onChange={(value) => updateFieldSpec(selectedRole, { color: value })}
                    />
                    <Field label="Tamanho da letra" htmlFor="field-font-size" hint="4–600 px.">
                      <NumberInput
                        id="field-font-size"
                        value={fieldSpec.fontSize}
                        onChange={(value) => updateFieldSpec(selectedRole, { fontSize: value ?? 4 })}
                        min={4}
                        max={600}
                      />
                    </Field>
                    <Field
                      label="Tamanho mínimo (redução automática)"
                      htmlFor="field-min-font-size"
                      optional
                      hint="Se o texto não couber, reduz até este tamanho."
                    >
                      <NumberInput
                        id="field-min-font-size"
                        value={fieldSpec.minFontSize}
                        onChange={(value) => updateFieldSpec(selectedRole, { minFontSize: value })}
                        min={4}
                        max={600}
                        optional
                      />
                    </Field>
                    <Field label="Altura da linha" htmlFor="field-line-height" optional hint="Multiplicador do tamanho da letra (ex.: 1,2).">
                      <NumberInput
                        id="field-line-height"
                        value={fieldSpec.lineHeight}
                        onChange={(value) => updateFieldSpec(selectedRole, { lineHeight: value })}
                        min={0.5}
                        max={6}
                        optional
                      />
                    </Field>
                    <Field label="Espaçamento entre letras" htmlFor="field-letter-spacing" optional hint="Em píxeis (ex.: 2).">
                      <NumberInput
                        id="field-letter-spacing"
                        value={fieldSpec.letterSpacing}
                        onChange={(value) => updateFieldSpec(selectedRole, { letterSpacing: value })}
                        min={-50}
                        max={200}
                        optional
                      />
                    </Field>
                    <Field label="Máximo de linhas" htmlFor="field-max-lines" optional hint="1–20 linhas.">
                      <NumberInput
                        id="field-max-lines"
                        value={fieldSpec.maxLines}
                        onChange={(value) =>
                          updateFieldSpec(selectedRole, { maxLines: value === undefined ? undefined : Math.round(value) })
                        }
                        min={1}
                        max={20}
                        optional
                      />
                    </Field>
                  </div>

                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                    <Checkbox
                      label="Texto em maiúsculas"
                      checked={Boolean(fieldSpec.uppercase)}
                      onChange={(event) => updateFieldSpec(selectedRole, { uppercase: event.target.checked })}
                    />
                    <Checkbox
                      label="Itálico (apenas serifada)"
                      checked={Boolean(fieldSpec.italic)}
                      onChange={(event) => updateFieldSpec(selectedRole, { italic: event.target.checked })}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {/* ----------------------------- ELEMENTOS ----------------------------- */}
            {tab === 'elements' ? (
              <div className="space-y-5" role="tabpanel">
                <section className="rounded-2xl border border-line/80 bg-cream/40 p-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Código QR</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    Cada convite recebe um QR Code exclusivo do convidado nesta posição.
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Field label="Posição X" htmlFor="qr-x">
                      <NumberInput
                        id="qr-x"
                        value={draft.layout.qr.x}
                        onChange={(value) => updateQr({ x: value ?? 0 })}
                        min={-10000}
                        max={20000}
                      />
                    </Field>
                    <Field label="Posição Y" htmlFor="qr-y">
                      <NumberInput
                        id="qr-y"
                        value={draft.layout.qr.y}
                        onChange={(value) => updateQr({ y: value ?? 0 })}
                        min={-10000}
                        max={20000}
                      />
                    </Field>
                    <Field label="Tamanho" htmlFor="qr-size" hint="40–4000 px.">
                      <NumberInput
                        id="qr-size"
                        value={draft.layout.qr.size}
                        onChange={(value) => updateQr({ size: value ?? 40 })}
                        min={40}
                        max={4000}
                      />
                    </Field>
                    <Field label="Margem interior" htmlFor="qr-margin" hint="0–200 px.">
                      <NumberInput
                        id="qr-margin"
                        value={draft.layout.qr.margin}
                        onChange={(value) => updateQr({ margin: value ?? 0 })}
                        min={0}
                        max={200}
                      />
                    </Field>
                    <ColorControl
                      id="qr-background"
                      label="Fundo do QR"
                      value={draft.layout.qr.background}
                      onChange={(value) => updateQr({ background: value })}
                    />
                    <ColorControl
                      id="qr-dark"
                      label="Cor dos módulos do QR"
                      value={draft.layout.qr.dark}
                      onChange={(value) => updateQr({ dark: value })}
                    />
                  </div>
                </section>

                <section className="rounded-2xl border border-line/80 bg-cream/40 p-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Caixa da mesa</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    Moldura desenhada atrás do texto “Mesa: 12”.
                  </p>
                  <div className="mt-3">
                    <ToggleRow
                      label="Mostrar caixa da mesa"
                      checked={tableBox !== null}
                      onChange={(checked) => updateLayout({ tableBox: checked ? { ...DEFAULT_TABLE_BOX } : null })}
                    />
                  </div>
                  {tableBox ? (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Field label="Posição X" htmlFor="table-x">
                        <NumberInput
                          id="table-x"
                          value={tableBox.x}
                          onChange={(value) => updateLayout({ tableBox: { ...tableBox, x: value ?? 0 } })}
                        />
                      </Field>
                      <Field label="Posição Y" htmlFor="table-y">
                        <NumberInput
                          id="table-y"
                          value={tableBox.y}
                          onChange={(value) => updateLayout({ tableBox: { ...tableBox, y: value ?? 0 } })}
                        />
                      </Field>
                      <Field label="Largura" htmlFor="table-width">
                        <NumberInput
                          id="table-width"
                          value={tableBox.width}
                          onChange={(value) => updateLayout({ tableBox: { ...tableBox, width: value ?? 1 } })}
                          min={1}
                          max={20000}
                        />
                      </Field>
                      <Field label="Altura" htmlFor="table-height">
                        <NumberInput
                          id="table-height"
                          value={tableBox.height}
                          onChange={(value) => updateLayout({ tableBox: { ...tableBox, height: value ?? 1 } })}
                          min={1}
                          max={20000}
                        />
                      </Field>
                      <ColorControl
                        id="table-stroke"
                        label="Cor da moldura"
                        value={tableBox.stroke}
                        onChange={(value) => updateLayout({ tableBox: { ...tableBox, stroke: value } })}
                      />
                      <ColorControl
                        id="table-fill"
                        label="Cor de preenchimento"
                        hint="Aceita rgba() para transparência."
                        value={tableBox.fill ?? 'rgba(255, 255, 255, 0.6)'}
                        onChange={(value) => updateLayout({ tableBox: { ...tableBox, fill: value } })}
                      />
                    </div>
                  ) : null}
                </section>

                <section className="rounded-2xl border border-line/80 bg-cream/40 p-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Ícones decorativos</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    Ícones de calendário, relógio e localização desenhados na linha de Y indicada.
                  </p>
                  <div className="mt-3">
                    <ToggleRow
                      label="Mostrar ícones"
                      checked={Boolean(icons)}
                      onChange={(checked) => updateLayout({ icons: checked ? { ...DEFAULT_ICONS } : null })}
                    />
                  </div>
                  {icons ? (
                    <div className="mt-4 grid gap-4 sm:grid-cols-3">
                      <Field label="Posição Y" htmlFor="icons-y">
                        <NumberInput
                          id="icons-y"
                          value={icons.y}
                          onChange={(value) => updateLayout({ icons: { ...icons, y: value ?? 0 } })}
                        />
                      </Field>
                      <Field label="Tamanho" htmlFor="icons-size" hint="4–300 px.">
                        <NumberInput
                          id="icons-size"
                          value={icons.size}
                          onChange={(value) => updateLayout({ icons: { ...icons, size: value ?? 4 } })}
                          min={4}
                          max={300}
                        />
                      </Field>
                      <ColorControl
                        id="icons-color"
                        label="Cor"
                        value={icons.color}
                        onChange={(value) => updateLayout({ icons: { ...icons, color: value } })}
                      />
                    </div>
                  ) : null}
                </section>

                <section className="rounded-2xl border border-line/80 bg-cream/40 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-ink">Separadores ornamentais</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                        Linhas decorativas com motivo central, definidas por X inicial/final e Y.
                      </p>
                    </div>
                    <Button variant="outline" size="sm" icon={ListPlus} onClick={addDivider}>
                      Adicionar separador
                    </Button>
                  </div>

                  {draft.layout.dividers.length === 0 ? (
                    <p className="mt-4 rounded-xl border border-dashed border-line bg-white/70 px-4 py-5 text-center text-xs text-ink-muted">
                      Sem separadores. Use “Adicionar separador” para inserir uma linha decorativa.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {draft.layout.dividers.map((divider, index) => (
                        <li key={index} className="rounded-xl border border-line/80 bg-white p-3.5">
                          <div className="mb-3 flex items-center justify-between gap-2">
                            <p className="text-[13px] font-medium text-ink">Separador {index + 1}</p>
                            <Button
                              variant="ghost"
                              size="icon"
                              icon={Trash2}
                              className="text-danger/80 hover:bg-danger-50 hover:text-danger"
                              onClick={() => removeDivider(index)}
                              aria-label={`Remover separador ${index + 1}`}
                              title="Remover separador"
                            />
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <Field label="X inicial" htmlFor={`divider-${index}-x1`}>
                              <NumberInput
                                id={`divider-${index}-x1`}
                                value={divider.x1}
                                onChange={(value) => updateDivider(index, { x1: value ?? 0 })}
                              />
                            </Field>
                            <Field label="X final" htmlFor={`divider-${index}-x2`}>
                              <NumberInput
                                id={`divider-${index}-x2`}
                                value={divider.x2}
                                onChange={(value) => updateDivider(index, { x2: value ?? 0 })}
                              />
                            </Field>
                            <Field label="Posição Y" htmlFor={`divider-${index}-y`}>
                              <NumberInput
                                id={`divider-${index}-y`}
                                value={divider.y}
                                onChange={(value) => updateDivider(index, { y: value ?? 0 })}
                              />
                            </Field>
                            <Field label="Espessura" htmlFor={`divider-${index}-line`} hint="0,1–50 px.">
                              <NumberInput
                                id={`divider-${index}-line`}
                                value={divider.lineWidth ?? 1.5}
                                onChange={(value) => updateDivider(index, { lineWidth: value ?? 0.1 })}
                                min={0.1}
                                max={50}
                              />
                            </Field>
                            <ColorControl
                              id={`divider-${index}-color`}
                              label="Cor"
                              value={divider.color}
                              onChange={(value) => updateDivider(index, { color: value })}
                            />
                            <div className="flex items-end pb-1 sm:col-span-1 lg:col-span-3">
                              <Checkbox
                                label="Motivo central ornamentado"
                                description="Losangos e linha com esbatimento nas extremidades."
                                checked={Boolean(divider.ornament)}
                                onChange={(event) => updateDivider(index, { ornament: event.target.checked })}
                              />
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-2xl border border-line/80 bg-cream/40 p-4">
                  <h3 className="font-display text-lg font-semibold text-ink">Cor de destaque</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    Identifica a cor principal do modelo nos ecrãs de gestão.
                  </p>
                  <div className="mt-3 max-w-xs">
                    <ColorControl
                      id="accent-color"
                      label="Cor de destaque"
                      value={draft.layout.accentColor}
                      onChange={(value) => updateLayout({ accentColor: value })}
                    />
                  </div>
                </section>
              </div>
            ) : null}

            {/* ----------------------------- GERAL ----------------------------- */}
            {tab === 'general' ? (
              <div className="space-y-5" role="tabpanel">
                <Field label="Nome do modelo" htmlFor="tpl-name" required>
                  <Input
                    id="tpl-name"
                    value={draft.name}
                    onChange={(event) => patchDraft({ name: event.target.value })}
                    maxLength={120}
                    invalid={draft.name.trim().length < 2}
                  />
                </Field>
                <Field label="Descrição" htmlFor="tpl-description" optional hint={`${draft.description.length}/400 caracteres.`}>
                  <Textarea
                    id="tpl-description"
                    rows={3}
                    value={draft.description}
                    onChange={(event) => patchDraft({ description: event.target.value })}
                    maxLength={400}
                  />
                </Field>

                <div className="gold-rule" aria-hidden="true" />

                <section className="space-y-3">
                  <h3 className="font-display text-lg font-semibold text-ink">Dimensões do convite</h3>
                  <Alert tone="warn" title="Alterar as dimensões redimensiona o fundo">
                    O fundo é esticado para as novas medidas e as posições dos elementos são mantidas em píxeis. O
                    recomendado é manter 1024 × 1536 px; se alterar, reveja todos os campos no separador Campos.
                  </Alert>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Largura (px)" htmlFor="tpl-width" hint="400–3000 px.">
                      <NumberInput
                        id="tpl-width"
                        value={draft.width}
                        onChange={(value) => patchDraft({ width: Math.round(value ?? draft.width) })}
                        min={400}
                        max={3000}
                      />
                    </Field>
                    <Field label="Altura (px)" htmlFor="tpl-height" hint="400–3000 px.">
                      <NumberInput
                        id="tpl-height"
                        value={draft.height}
                        onChange={(value) => patchDraft({ height: Math.round(value ?? draft.height) })}
                        min={400}
                        max={3000}
                      />
                    </Field>
                  </div>
                </section>

                <div className="gold-rule" aria-hidden="true" />

                <section className="rounded-2xl border border-line/80 bg-cream/40 p-4 text-xs leading-relaxed text-ink-muted">
                  <p>
                    <strong className="font-medium text-ink-soft">Imagem de fundo:</strong>{' '}
                    <code className="rounded bg-white px-1.5 py-0.5">{draft.backgroundUrl}</code>
                  </p>
                  <p className="mt-1.5">
                    Para usar outra imagem de fundo, crie um novo modelo na galeria a partir de uma imagem PNG, JPG ou
                    WEBP. Os modelos integrados mantêm o fundo original.
                  </p>
                </section>
              </div>
            ) : null}
          </div>

          {/* Pré-visualização */}
          <aside className="lg:sticky lg:top-0">
            <div className="overflow-hidden rounded-2xl border border-line/80 bg-white shadow-card">
              <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
                <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
                  <Eye className="h-4 w-4 text-gold-dark" aria-hidden="true" />
                  Pré-visualização em direto
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={RefreshCw}
                  onClick={() => setPreviewNonce((value) => value + 1)}
                  aria-label="Atualizar pré-visualização"
                >
                  Atualizar
                </Button>
              </div>

              <div className="relative flex min-h-[300px] items-center justify-center bg-cream/70 p-3.5">
                {previewError ? (
                  <Alert tone="danger" title="Pré-visualização indisponível" className="w-full">
                    {previewError}
                  </Alert>
                ) : previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`Pré-visualização do modelo ${draft.name}`}
                    className="block h-auto max-h-[540px] w-auto max-w-full rounded-lg shadow-card"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-3 py-10 text-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-gold-dark shadow-sm">
                      <ImageIcon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <p className="text-sm text-ink-muted">A gerar pré-visualização...</p>
                    <Spinner className="text-wine" />
                  </div>
                )}
                {previewLoading && previewUrl ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/55 backdrop-blur-[1px]">
                    <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-card">
                      <Spinner className="h-4 w-4 text-wine" /> A atualizar...
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-3 border-t border-line/70 px-4 py-3.5">
                <p className="text-xs leading-relaxed text-ink-muted">
                  A pré-visualização usa um convidado de exemplo. O QR apresentado é ilustrativo — cada convite real tem
                  o seu código único.
                </p>
                <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
                  <Field label="Convidado de exemplo" htmlFor="tpl-sample-guest">
                    <Input
                      id="tpl-sample-guest"
                      value={guestName}
                      onChange={(event) => setGuestName(event.target.value)}
                      maxLength={80}
                      className="h-11 text-[13px] sm:h-9"
                      autoComplete="off"
                    />
                  </Field>
                  <Field label="Mesa" htmlFor="tpl-sample-table">
                    <Input
                      id="tpl-sample-table"
                      value={guestTable}
                      onChange={(event) => setGuestTable(event.target.value)}
                      maxLength={20}
                      className="h-11 text-[13px] sm:h-9"
                      autoComplete="off"
                    />
                  </Field>
                </div>
                {previewError ? (
                  <p className="flex items-start gap-1.5 text-xs leading-relaxed text-warn">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Corrija os valores assinalados (por exemplo, cores inválidas) para voltar a ver a pré-visualização.
                  </p>
                ) : null}
              </div>
            </div>
          </aside>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDiscard}
        title="Descartar alterações?"
        description="Existem alterações por guardar neste modelo. Se fechar agora, essas alterações serão perdidas."
        confirmLabel="Descartar e fechar"
        cancelLabel="Continuar a editar"
        tone="danger"
        onConfirm={() => {
          setConfirmDiscard(false)
          onClose()
        }}
        onClose={() => setConfirmDiscard(false)}
      />
    </>
  )
}
