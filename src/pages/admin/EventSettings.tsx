import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarHeart,
  Clock,
  Eye,
  Image as ImageIcon,
  MapPin,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Type as TypeIcon,
} from 'lucide-react'
import type { EventRecord, TemplateRecord } from '../../../shared/types'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  Spinner,
  Textarea,
} from '../../components/ui'
import { useToast } from '../../components/Toast'
import { apiBlob, apiGet, apiPut, errorMessage } from '../../lib/api'

interface FormState {
  name: string
  hostName: string
  coHostName: string
  date: string
  time: string
  venue: string
  address: string
  extraInfo: string
}

type FormErrors = Partial<Record<keyof FormState, string>>

const EMPTY_FORM: FormState = {
  name: '',
  hostName: '',
  coHostName: '',
  date: '',
  time: '',
  venue: '',
  address: '',
  extraInfo: '',
}

function eventToForm(event: EventRecord): FormState {
  return {
    name: event.name,
    hostName: event.hostName,
    coHostName: event.coHostName,
    date: event.date,
    time: event.time,
    venue: event.venue,
    address: event.address,
    extraInfo: event.extraInfo,
  }
}

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {}
  if (form.name.trim().length < 2) errors.name = 'Indique o nome do evento.'
  else if (form.name.trim().length > 120) errors.name = 'Máximo de 120 caracteres.'
  if (form.hostName.trim().length < 2) errors.hostName = 'Indique o nome do anfitrião.'
  if (form.coHostName.trim().length > 120) errors.coHostName = 'Máximo de 120 caracteres.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) errors.date = 'Indique uma data válida.'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) errors.time = 'Indique um horário válido (HH:MM).'
  if (form.venue.trim().length < 2) errors.venue = 'Indique o local do evento.'
  if (form.venue.trim().length > 160) errors.venue = 'Máximo de 160 caracteres.'
  if (form.extraInfo.length > 1000) errors.extraInfo = 'Máximo de 1000 caracteres.'
  return errors
}

export default function EventSettings() {
  const toast = useToast()
  const [saved, setSaved] = useState<EventRecord | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [templates, setTemplates] = useState<TemplateRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)

  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewNonce, setPreviewNonce] = useState(0)
  const previewUrlRef = useRef<string | null>(null)

  const replacePreviewUrl = useCallback((url: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = url
    setPreviewUrl(url)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [eventResponse, templatesResponse] = await Promise.all([
        apiGet<{ event: EventRecord }>('/api/event'),
        apiGet<{ templates: TemplateRecord[]; selectedTemplateId: string | null }>('/api/templates'),
      ])
      setSaved(eventResponse.event)
      setForm(eventToForm(eventResponse.event))
      setTemplates(templatesResponse.templates)
      setErrors({})
    } catch (err) {
      setLoadError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  const dirty = useMemo(() => {
    if (!saved) return false
    return JSON.stringify(eventToForm(saved)) !== JSON.stringify(form)
  }, [saved, form])

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  // Pré-visualização em tempo real (com atraso para não renderizar a cada tecla)
  useEffect(() => {
    if (loading || !saved) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true)
      setPreviewError(null)
      try {
        const { blob } = await apiBlob('/api/event/preview', {
          method: 'POST',
          body: { ...form },
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        replacePreviewUrl(URL.createObjectURL(blob))
      } catch (err) {
        if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return
        setPreviewError(errorMessage(err))
      } finally {
        if (!controller.signal.aborted) setPreviewLoading(false)
      }
    }, 650)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [form, loading, saved, previewNonce, replacePreviewUrl])

  const update = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const handleReset = () => {
    if (!saved) return
    setForm(eventToForm(saved))
    setErrors({})
    toast.info('Alterações descartadas', 'O formulário foi reposto com os dados guardados.')
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const found = validate(form)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      toast.error('Verifique os campos assinalados', 'Existem dados obrigatórios em falta ou inválidos.')
      return
    }
    setSaving(true)
    try {
      const response = await apiPut<{ event: EventRecord }>('/api/event', {
        ...form,
        name: form.name.trim(),
        hostName: form.hostName.trim(),
        coHostName: form.coHostName.trim(),
        venue: form.venue.trim(),
        address: form.address.trim(),
        extraInfo: form.extraInfo.trim(),
      })
      setSaved(response.event)
      setForm(eventToForm(response.event))
      toast.success('Evento atualizado', 'Os novos dados já estão a ser usados nos convites e na página pública.')
    } catch (err) {
      toast.error('Não foi possível guardar', errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const selectedTemplate =
    templates.find((t) => t.id === saved?.selectedTemplateId) ??
    templates.find((t) => t.builtIn) ??
    templates[0] ??
    null

  if (loading) {
    return (
      <div>
        <PageHeader eyebrow="Configuração do evento" title="Evento" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="h-[540px] animate-pulse bg-white/70" />
          <Card className="h-[460px] animate-pulse bg-white/70" />
        </div>
      </div>
    )
  }

  if (loadError || !saved) {
    return (
      <div>
        <PageHeader eyebrow="Configuração do evento" title="Evento" />
        <Alert tone="danger" title="Não foi possível carregar os dados do evento">
          {loadError ?? 'Evento não encontrado.'}
        </Alert>
        <Button className="mt-4" icon={RefreshCw} onClick={() => void load()}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Configuração do evento"
        title="Evento"
        subtitle="Atualize os dados da cerimónia. Todas as alterações são refletidas nos convites gerados e na página pública."
        actions={
          <>
            <Badge tone={dirty ? 'warn' : 'success'} dot>
              {dirty ? 'Alterações por guardar' : 'Tudo guardado'}
            </Badge>
            <Button variant="outline" icon={RotateCcw} onClick={handleReset} disabled={!dirty || saving}>
              Repor
            </Button>
            <Button type="submit" form="event-form" icon={Save} loading={saving}>
              Guardar alterações
            </Button>
          </>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_410px]">
        <Card>
          <CardHeader
            icon={CalendarHeart}
            title="Dados do evento"
            description="Estes campos alimentam automaticamente o título, os nomes, a data, o horário e o local em cada convite."
          />
          <form id="event-form" onSubmit={handleSubmit} className="space-y-6 p-5 sm:p-6" noValidate>
            <section className="space-y-4">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <TypeIcon className="h-4 w-4 text-gold-dark" aria-hidden="true" />
                Identidade
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome do evento" htmlFor="event-name" required error={errors.name} hint="Ex.: Cerimónia de Pedido" className="sm:col-span-2">
                  <Input
                    id="event-name"
                    value={form.name}
                    onChange={(e) => update('name', e.target.value)}
                    maxLength={120}
                    invalid={Boolean(errors.name)}
                    placeholder="Cerimónia de Pedido"
                  />
                </Field>
                <Field label="Nome do anfitrião" htmlFor="event-host" required error={errors.hostName}>
                  <Input
                    id="event-host"
                    value={form.hostName}
                    onChange={(e) => update('hostName', e.target.value)}
                    maxLength={120}
                    invalid={Boolean(errors.hostName)}
                    placeholder="Manuel Alexandre Girão"
                  />
                </Field>
                <Field label="Nome da co-anfitriã" htmlFor="event-cohost" optional error={errors.coHostName}>
                  <Input
                    id="event-cohost"
                    value={form.coHostName}
                    onChange={(e) => update('coHostName', e.target.value)}
                    maxLength={120}
                    invalid={Boolean(errors.coHostName)}
                    placeholder="Joelma Marisa Afonso Canga"
                  />
                </Field>
              </div>
            </section>

            <div className="gold-rule" aria-hidden="true" />

            <section className="space-y-4">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <MapPin className="h-4 w-4 text-gold-dark" aria-hidden="true" />
                Data e local
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Data" htmlFor="event-date" required error={errors.date} hint="Formato: dia / mês / ano">
                  <Input
                    id="event-date"
                    type="date"
                    value={form.date}
                    onChange={(e) => update('date', e.target.value)}
                    invalid={Boolean(errors.date)}
                  />
                </Field>
                <Field label="Horário" htmlFor="event-time" required error={errors.time} hint="Hora local de Angola (WAT)">
                  <Input
                    id="event-time"
                    type="time"
                    value={form.time}
                    onChange={(e) => update('time', e.target.value)}
                    invalid={Boolean(errors.time)}
                  />
                </Field>
                <Field label="Local" htmlFor="event-venue" required error={errors.venue} className="sm:col-span-2">
                  <Input
                    id="event-venue"
                    value={form.venue}
                    onChange={(e) => update('venue', e.target.value)}
                    maxLength={160}
                    invalid={Boolean(errors.venue)}
                    placeholder="Salão do Complexo Escolar São Francisco de Assis"
                  />
                </Field>
                <Field label="Endereço / localidade" htmlFor="event-address" optional error={errors.address} className="sm:col-span-2">
                  <Input
                    id="event-address"
                    value={form.address}
                    onChange={(e) => update('address', e.target.value)}
                    maxLength={240}
                    placeholder="Negage (Missão)"
                  />
                </Field>
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-cream/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-dark" aria-hidden="true" />
                <p>
                  A data e o horário são apresentados por extenso nos convites (ex.: “30 de Janeiro de 2027” e “19h30”)
                  e alimentam a contagem decrescente da página pública.
                </p>
              </div>
            </section>

            <div className="gold-rule" aria-hidden="true" />

            <section className="space-y-4">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <Sparkles className="h-4 w-4 text-gold-dark" aria-hidden="true" />
                Mensagem
              </h3>
              <Field
                label="Informação adicional / mensagem aos convidados"
                htmlFor="event-extra"
                optional
                error={errors.extraInfo}
                hint={`${form.extraInfo.length}/1000 caracteres · apresentada em destaque na página pública do convite.`}
              >
                <Textarea
                  id="event-extra"
                  rows={3}
                  value={form.extraInfo}
                  onChange={(e) => update('extraInfo', e.target.value)}
                  maxLength={1000}
                  invalid={Boolean(errors.extraInfo)}
                  placeholder="A vossa presença será uma honra e uma grande alegria para nós."
                />
              </Field>
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 pt-5">
              <Button variant="outline" icon={RotateCcw} onClick={handleReset} disabled={!dirty || saving}>
                Repor
              </Button>
              <Button type="submit" icon={Save} loading={saving}>
                {saving ? 'A guardar...' : 'Guardar alterações'}
              </Button>
            </div>
          </form>
        </Card>

        {/* Coluna lateral: pré-visualização + modelo */}
        <div className="space-y-4 lg:sticky lg:top-6">
          <Card className="overflow-hidden">
            <CardHeader
              icon={Eye}
              title="Pré-visualização em direto"
              description="Veja como o convite ficará com os dados atuais, mesmo antes de guardar."
              actions={
                <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => setPreviewNonce((n) => n + 1)} aria-label="Atualizar pré-visualização">
                  Atualizar
                </Button>
              }
            />
            <div className="relative flex min-h-[320px] items-center justify-center bg-cream/70 p-4">
              {previewError ? (
                <Alert tone="danger" title="Não foi possível gerar a pré-visualização" className="w-full">
                  {previewError}
                </Alert>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Pré-visualização do convite com os dados do evento"
                  className="block max-h-[600px] w-auto max-w-full rounded-lg shadow-card"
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
            <div className="flex items-center justify-between gap-3 border-t border-line/70 px-4 py-3 text-xs text-ink-muted">
              <span>Convidado de exemplo · Mesa 12</span>
              <span className="truncate font-medium text-ink-soft">{selectedTemplate?.name ?? 'Sem modelo'}</span>
            </div>
          </Card>

          <Card>
            <CardHeader
              icon={Palette}
              title="Modelo ativo"
              description="O modelo escolhido é aplicado a todos os novos convites."
            />
            <div className="flex items-center gap-4 p-4 sm:p-5">
              {selectedTemplate ? (
                <>
                  <img
                    src={selectedTemplate.previewUrl}
                    alt={`Miniatura do modelo ${selectedTemplate.name}`}
                    className="h-[104px] w-[72px] shrink-0 rounded-lg border border-line object-cover shadow-sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-lg font-semibold text-ink">{selectedTemplate.name}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">{selectedTemplate.description}</p>
                    <Link
                      to="/admin/modelos"
                      className="mt-2 inline-flex text-[13px] font-medium text-wine underline-offset-2 hover:underline"
                    >
                      Gerir modelos
                    </Link>
                  </div>
                </>
              ) : (
                <div className="w-full text-center text-sm text-ink-muted">
                  Nenhum modelo selecionado.{' '}
                  <Link to="/admin/modelos" className="font-medium text-wine hover:underline">
                    Escolher modelo
                  </Link>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
