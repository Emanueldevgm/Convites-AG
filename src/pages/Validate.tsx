import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser'
import type { Exception, Result } from '@zxing/library'
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  History,
  KeyRound,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  UserRound,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import type { EventRecord, Invitation, ValidationResult } from '../../shared/types'
import { Alert, Badge, Button, Field, Input, Spinner, cn } from '../components/ui'
import { apiGet, apiPost, ApiError, errorMessage } from '../lib/api'
import { formatDateLong, formatDateTime, formatDateTimeShort, formatTime } from '../lib/format'

type CameraState = 'idle' | 'starting' | 'scanning' | 'error'
type ValidationSource = 'qr' | 'manual'

/* ------------------------------------------------------------------ */
/* Mensagens de erro da câmera                                         */
/* ------------------------------------------------------------------ */

function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? ''
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'Permissão de câmera negada. Autorize o acesso à câmera nas definições do navegador e tente novamente, ou introduza o código manualmente.'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Não foi encontrada nenhuma câmera neste dispositivo. Introduza o código do convite manualmente.'
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Não foi possível aceder à câmera. Esta pode estar a ser utilizada por outra aplicação. Feche-a e tente novamente.'
    case 'OverconstrainedError':
      return 'A câmera não suporta as configurações pedidas. Tente novamente ou introduza o código manualmente.'
    default:
      return 'Não foi possível iniciar a câmera. Verifique as permissões do navegador ou introduza o código manualmente.'
  }
}

/* ------------------------------------------------------------------ */
/* Cartão de resultado                                                 */
/* ------------------------------------------------------------------ */

const RESULT_META: Record<
  ValidationResult['result'],
  {
    eyebrow: string
    title: string
    Icon: LucideIcon
    card: string
    bar: string
    iconBg: string
    titleText: string
    eyebrowText: string
  }
> = {
  approved: {
    eyebrow: 'Aprovado',
    title: 'Entrada autorizada',
    Icon: CheckCircle2,
    card: 'border-success/45',
    bar: 'bg-success',
    iconBg: 'bg-success text-white shadow-[0_10px_25px_-8px_rgba(46,125,91,0.65)]',
    titleText: 'text-success',
    eyebrowText: 'text-success',
  },
  already_used: {
    eyebrow: 'Atenção',
    title: 'Convite já utilizado',
    Icon: AlertTriangle,
    card: 'border-warn/50',
    bar: 'bg-warn',
    iconBg: 'bg-warn text-white shadow-[0_10px_25px_-8px_rgba(180,113,26,0.65)]',
    titleText: 'text-warn',
    eyebrowText: 'text-warn',
  },
  cancelled: {
    eyebrow: 'Recusado',
    title: 'Convite cancelado',
    Icon: Ban,
    card: 'border-danger/45',
    bar: 'bg-danger',
    iconBg: 'bg-danger text-white shadow-[0_10px_25px_-8px_rgba(179,38,30,0.65)]',
    titleText: 'text-danger',
    eyebrowText: 'text-danger',
  },
  invalid: {
    eyebrow: 'Inválido',
    title: 'Convite inválido',
    Icon: XCircle,
    card: 'border-danger/45',
    bar: 'bg-danger',
    iconBg: 'bg-danger text-white shadow-[0_10px_25px_-8px_rgba(179,38,30,0.65)]',
    titleText: 'text-danger',
    eyebrowText: 'text-danger',
  },
}

function DetailRow({
  icon: Icon,
  label,
  children,
  tone = 'neutral',
}: {
  icon: LucideIcon
  label: string
  children: ReactNode
  tone?: 'neutral' | 'warn'
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon
        className={cn('mt-1 h-4 w-4 shrink-0', tone === 'warn' ? 'text-warn' : 'text-gold-dark')}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <dt className="label-caps">{label}</dt>
        <dd className="mt-0.5 text-[13.5px] leading-relaxed text-ink-soft">{children}</dd>
      </div>
    </div>
  )
}

function ResultCard({ result, onNext }: { result: ValidationResult; onNext: () => void }) {
  const meta = RESULT_META[result.result]
  const Icon = meta.Icon

  const hasDetails = Boolean(result.guestName || result.validatedAt || result.firstUsedAt)

  return (
    <section
      role="alert"
      aria-live="assertive"
      className={cn('animate-slide-up mb-5 overflow-hidden rounded-3xl border-2 bg-white shadow-lift', meta.card)}
    >
      <div className={cn('h-2 w-full', meta.bar)} aria-hidden="true" />
      <div className="px-5 pb-6 pt-7 text-center sm:px-7">
        <span className={cn('mx-auto flex h-[72px] w-[72px] items-center justify-center rounded-full', meta.iconBg)}>
          <Icon className="h-10 w-10" aria-hidden="true" />
        </span>
        <p className={cn('mt-4 text-[11px] font-semibold uppercase tracking-[0.24em]', meta.eyebrowText)}>
          {meta.eyebrow}
        </p>
        <h2 className={cn('mt-1 font-display text-[30px] font-semibold leading-[1.08] sm:text-[36px]', meta.titleText)}>
          {meta.title}
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-soft">{result.message}</p>
      </div>

      {hasDetails ? (
        <div className="border-t border-line/70 px-5 py-4 sm:px-7">
          <dl className="space-y-3.5">
            {result.guestName ? (
              <div className="flex items-start gap-3">
                <UserRound className="mt-1 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="label-caps">Convidado</dt>
                  <dd className="mt-0.5 break-words font-display text-[26px] font-semibold leading-tight text-ink">
                    {result.guestName}
                  </dd>
                </div>
              </div>
            ) : null}

            {result.result === 'approved' && result.validatedAt ? (
              <DetailRow icon={Clock} label="Validado em">
                {formatDateTime(result.validatedAt)}
              </DetailRow>
            ) : null}

            {result.result === 'already_used' && result.firstUsedAt ? (
              <DetailRow icon={Clock} label="Primeira utilização" tone="warn">
                <span className="font-medium text-warn">{formatDateTime(result.firstUsedAt)}</span>
              </DetailRow>
            ) : null}

            {result.result === 'already_used' ? (
              <p className="rounded-xl border border-warn/30 bg-warn-50 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft">
                A entrada já foi registada anteriormente. <strong className="font-medium text-warn">Não autorize uma segunda entrada</strong>{' '}
                com este código. Em caso de dúvida, confirme a identidade junto da receção.
              </p>
            ) : null}

            {result.result === 'cancelled' ? (
              <p className="rounded-xl border border-danger/25 bg-danger-50 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft">
                Este convite foi anulado pela organização e não permite a entrada. Oriente o convidado a contactar os
                anfitriões.
              </p>
            ) : null}
          </dl>
        </div>
      ) : null}

      <div className="border-t border-line/70 bg-cream/50 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7">
        <Button size="lg" icon={ScanLine} onClick={onNext} className="w-full">
          Validar próximo convite
        </Button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function Validate() {
  const { token: tokenParam } = useParams<{ token?: string }>()

  const [event, setEvent] = useState<EventRecord | null>(null)

  const [manualCode, setManualCode] = useState('')
  const [processing, setProcessing] = useState(false)
  const [lastSource, setLastSource] = useState<ValidationSource>('qr')
  const [result, setResult] = useState<ValidationResult | null>(null)
  const [requestError, setRequestError] = useState<string | null>(null)

  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [cameraError, setCameraError] = useState<string | null>(null)

  const [recent, setRecent] = useState<Invitation[]>([])
  const [recentLoading, setRecentLoading] = useState(true)
  const [recentRefreshing, setRecentRefreshing] = useState(false)
  const [recentError, setRecentError] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const scanGenerationRef = useRef(0)
  const scanHandledRef = useRef(true)
  const processingRef = useRef(false)
  const lastAttemptRef = useRef<{ raw: string; source: ValidationSource } | null>(null)
  const autoRanRef = useRef<string | null>(null)
  const recentRequestRef = useRef(0)

  /* --------------------------- Título e evento -------------------------- */

  useEffect(() => {
    const previous = document.title
    document.title = 'Validar convite — Manuel & Joelma'
    return () => {
      document.title = previous
    }
  }, [])

  useEffect(() => {
    let active = true
    apiGet<{ event: EventRecord }>('/api/event')
      .then((response) => {
        if (active) setEvent(response.event)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  /* ------------------------- Últimas validações ------------------------- */

  const loadRecent = useCallback(async (silent = false) => {
    const requestId = ++recentRequestRef.current
    if (silent) setRecentRefreshing(true)
    else setRecentLoading(true)
    setRecentError(null)
    try {
      const response = await apiGet<{ validations: Invitation[] }>('/api/validations/recent?limit=12')
      if (recentRequestRef.current !== requestId) return
      setRecent(response.validations)
    } catch (err) {
      if (recentRequestRef.current !== requestId) return
      setRecentError(errorMessage(err))
    } finally {
      if (recentRequestRef.current === requestId) {
        setRecentLoading(false)
        setRecentRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    void loadRecent()
  }, [loadRecent])

  /* ------------------------------- Câmera ------------------------------- */

  const releaseVideoStream = useCallback(() => {
    const video = videoRef.current
    const stream = video?.srcObject as MediaStream | null | undefined
    if (stream && typeof stream.getTracks === 'function') {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          /* ignorar */
        }
      }
    }
    if (video) {
      try {
        video.srcObject = null
      } catch {
        /* ignorar */
      }
    }
  }, [])

  const stopCamera = useCallback(() => {
    scanGenerationRef.current += 1
    scanHandledRef.current = true
    const controls = controlsRef.current
    controlsRef.current = null
    if (controls) {
      try {
        controls.stop()
      } catch {
        /* ignorar */
      }
    }
    releaseVideoStream()
  }, [releaseVideoStream])

  /* ----------------------------- Validação ------------------------------ */

  const processValidation = useCallback(
    async (raw: string, source: ValidationSource) => {
      const value = raw.trim()
      if (!value) return
      if (processingRef.current) return

      lastAttemptRef.current = { raw: value, source }
      processingRef.current = true

      // Parar a leitura enquanto o servidor decide (evita leituras repetidas do mesmo QR).
      stopCamera()
      setCameraState('idle')

      setProcessing(true)
      setLastSource(source)
      setRequestError(null)
      setResult(null)

      try {
        const response = await apiPost<ValidationResult>('/api/validate', { token: value, source })
        setResult(response)
        if (source === 'manual') setManualCode('')
        window.scrollTo({ top: 0, behavior: 'smooth' })
        void loadRecent(true)
      } catch (err) {
        let message = errorMessage(err)
        if (err instanceof ApiError && err.status === 429 && err.retryAfter) {
          message = `${message} Tente novamente dentro de ${err.retryAfter} segundos.`
        }
        setRequestError(message)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } finally {
        processingRef.current = false
        setProcessing(false)
      }
    },
    [loadRecent, stopCamera],
  )

  const handleDecodedText = useCallback(
    (text: string, callbackControls: IScannerControls, generation: number) => {
      if (scanGenerationRef.current !== generation) return
      if (scanHandledRef.current) return
      const trimmed = text.trim()
      if (!trimmed) return
      scanHandledRef.current = true
      try {
        callbackControls.stop()
      } catch {
        /* ignorar */
      }
      if (controlsRef.current === callbackControls) controlsRef.current = null
      releaseVideoStream()
      setCameraState('idle')
      void processValidation(trimmed, 'qr')
    },
    [processValidation, releaseVideoStream],
  )

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('error')
      setCameraError(
        'O acesso à câmera não está disponível neste contexto. Utilize uma ligação segura (HTTPS ou localhost) ou introduza o código manualmente.',
      )
      return
    }

    stopCamera()
    const generation = scanGenerationRef.current
    scanHandledRef.current = false
    setCameraError(null)
    setCameraState('starting')

    const video = videoRef.current
    if (!video) {
      scanHandledRef.current = true
      setCameraState('error')
      setCameraError('Não foi possível preparar o leitor de câmera. Tente novamente.')
      return
    }

    const reader = new BrowserQRCodeReader(undefined, {
      delayBetweenScanAttempts: 250,
      delayBetweenScanSuccess: 800,
    })

    const onDecode = (decoded: Result | undefined, _error: Exception | undefined, callbackControls: IScannerControls) => {
      if (!decoded) return
      handleDecodedText(decoded.getText(), callbackControls, generation)
    }

    try {
      let controls: IScannerControls
      try {
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } }, audio: false },
          video,
          onDecode,
        )
      } catch (firstError) {
        if (scanGenerationRef.current !== generation || scanHandledRef.current) return
        const name = (firstError as { name?: string } | null)?.name
        if (name !== 'OverconstrainedError' && name !== 'TypeError') throw firstError
        releaseVideoStream()
        controls = await reader.decodeFromConstraints({ video: true, audio: false }, video, onDecode)
      }

      if (scanGenerationRef.current !== generation || scanHandledRef.current) {
        try {
          controls.stop()
        } catch {
          /* ignorar */
        }
        return
      }
      controlsRef.current = controls
      setCameraState('scanning')
    } catch (error) {
      if (scanGenerationRef.current !== generation || scanHandledRef.current) return
      controlsRef.current = null
      releaseVideoStream()
      setCameraState('error')
      setCameraError(cameraErrorMessage(error))
    }
  }, [handleDecodedText, releaseVideoStream, stopCamera])

  // Libertar a câmera ao sair da página
  useEffect(() => () => stopCamera(), [stopCamera])

  const handleStartCamera = () => {
    if (processingRef.current) return
    setResult(null)
    setRequestError(null)
    void startCamera()
  }

  const handleStopCamera = () => {
    stopCamera()
    setCameraState('idle')
  }

  /* ---------------------- Validação automática (/:token) ----------------- */

  useEffect(() => {
    const candidate = tokenParam?.trim() ?? ''
    if (!candidate) return
    if (autoRanRef.current === candidate) return
    autoRanRef.current = candidate
    void processValidation(candidate, 'qr')
  }, [tokenParam, processValidation])

  /* ------------------------------ Manual -------------------------------- */

  const handleManualSubmit = (event: FormEvent) => {
    event.preventDefault()
    const value = manualCode.trim()
    if (!value) return
    void processValidation(value, 'manual')
  }

  const handleRetry = () => {
    const attempt = lastAttemptRef.current
    if (attempt) void processValidation(attempt.raw, attempt.source)
  }

  const eventName = event?.name ?? 'Cerimónia de Pedido'

  return (
    <div className="admin-canvas min-h-svh">
      {/* Cabeçalho fixo */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex min-h-16 w-full max-w-2xl items-center justify-between gap-2.5 px-4 py-2 sm:gap-3 sm:px-6">
          <Link
            to="/admin"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-line bg-white px-3 text-[13px] font-medium text-ink transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-10"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Painel
          </Link>
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-wine font-script text-[19px] leading-none text-gold-light min-[380px]:flex">
              M&amp;J
            </span>
            <div className="min-w-0 text-right">
              <p className="truncate font-display text-[16px] font-semibold leading-tight text-ink sm:text-[17px]">
                Controlo de entrada
              </p>
              <p className="truncate text-[9.5px] font-medium uppercase tracking-[0.14em] text-gold-dark sm:text-[10px] sm:tracking-[0.18em]">
                {eventName}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 pb-[max(5rem,calc(env(safe-area-inset-bottom)+3.5rem))] pt-5 sm:px-6 sm:pt-7">
        {/* Título */}
        <div className="mb-5">
          <p className="label-caps mb-1.5 text-gold-dark">Leitura de QR Code</p>
          <h1 className="font-display text-[clamp(28px,9vw,32px)] font-semibold leading-[1.05] tracking-tight text-ink sm:text-4xl">
            Validar convite
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ink-muted">
            Aponte a câmera ao QR Code do convite ou introduza o código manualmente. Cada convite só pode ser aprovado
            uma vez.
          </p>
          {event ? (
            <p className="mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full border border-line/80 bg-white/70 px-3 py-1 text-[11.5px] text-ink-muted">
              <span className="font-medium text-ink-soft">{event.name}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateLong(event.date)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatTime(event.time)}</span>
            </p>
          ) : null}
        </div>

        {/* A validar */}
        {processing ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex animate-fade-in items-center gap-4 rounded-2xl border border-wine-100 bg-white p-5 shadow-card"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-wine-50 text-wine">
              <Spinner className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-xl font-semibold leading-tight text-ink">A validar convite...</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">
                A confirmar o código no servidor. Aguarde um instante.
              </p>
            </div>
          </div>
        ) : null}

        {/* Resultado */}
        {result ? <ResultCard result={result} onNext={handleStartCamera} /> : null}

        {/* Erro de pedido (rede, limite de tentativas, etc.) */}
        {requestError ? (
          <Alert
            tone="danger"
            title="Não foi possível validar o convite"
            className="mb-5"
            action={
              <Button variant="outline" size="sm" icon={RefreshCw} loading={processing} onClick={handleRetry}>
                Tentar novamente
              </Button>
            }
          >
            {requestError}
          </Alert>
        ) : null}

        {/* Leitura por QR Code */}
        <section className="overflow-hidden rounded-3xl border border-line/80 bg-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line/70 px-4 py-3.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-dark">
                <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-semibold leading-tight text-ink">Leitura por QR Code</h2>
                <p className="text-[12px] leading-snug text-ink-muted">Enquadre o QR Code do convite.</p>
              </div>
            </div>
            <Badge
              tone={
                cameraState === 'scanning'
                  ? 'success'
                  : cameraState === 'starting'
                    ? 'warn'
                    : cameraState === 'error'
                      ? 'danger'
                      : 'neutral'
              }
              dot
            >
              {cameraState === 'scanning'
                ? 'Câmera ativa'
                : cameraState === 'starting'
                  ? 'A iniciar câmera...'
                  : cameraState === 'error'
                    ? 'Câmera indisponível'
                    : 'Câmera desligada'}
            </Badge>
          </div>

          <div className="p-4 sm:p-5">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-wine-deeper">
              <video
                ref={videoRef}
                className={cn(
                  'absolute inset-0 h-full w-full object-cover transition-opacity duration-300',
                  cameraState === 'scanning' ? 'opacity-100' : 'opacity-0',
                )}
                muted
                playsInline
                aria-label="Pré-visualização da câmera para leitura de QR Code"
              />

              {/* Moldura de leitura */}
              {cameraState === 'scanning' ? (
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  <div className="absolute inset-0 bg-gradient-to-b from-wine-deeper/35 via-transparent to-wine-deeper/35" />
                  <div className="absolute left-1/2 top-1/2 aspect-square w-[62%] max-w-[260px] -translate-x-1/2 -translate-y-1/2">
                    <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-[3px] border-t-[3px] border-gold-light" />
                    <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-[3px] border-t-[3px] border-gold-light" />
                    <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-[3px] border-l-[3px] border-gold-light" />
                    <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-[3px] border-r-[3px] border-gold-light" />
                    <span className="absolute inset-x-4 top-1/2 h-px -translate-y-1/2 bg-gold-light/50" />
                  </div>
                </div>
              ) : cameraState === 'starting' ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-cream">
                  <Spinner className="h-7 w-7 text-gold-light" />
                  <p className="text-sm font-medium">A preparar a câmera...</p>
                  <p className="max-w-xs text-xs leading-relaxed text-cream/65">
                    Autorize o acesso à câmera se o navegador pedir.
                  </p>
                </div>
              ) : cameraState === 'error' ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center text-cream">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-light/30 bg-white/[0.06] text-gold-light">
                    <CameraOff className="h-7 w-7" aria-hidden="true" />
                  </span>
                  <p className="font-display text-xl font-semibold leading-tight">Câmera indisponível</p>
                  <p className="max-w-sm text-xs leading-relaxed text-cream/70">
                    Pode tentar novamente ou introduzir o código do convite manualmente abaixo.
                  </p>
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 px-6 text-center text-cream">
                  <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-gold-light/35 bg-white/[0.06] text-gold-light">
                    <ScanLine className="h-8 w-8" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-display text-[22px] font-semibold leading-tight text-cream">
                      {result ? 'Resultado pronto' : 'Pronto para ler o próximo convite?'}
                    </p>
                    <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-cream/65">
                      {result
                        ? 'Toque em “Validar próximo convite” para continuar ou ative a câmera para ler outro QR Code.'
                        : 'Ative a câmera para ler o QR Code do convite. Também pode usar o código manual abaixo.'}
                    </p>
                  </div>
                </div>
              )}

              {processing ? (
                <div className="absolute inset-0 flex items-center justify-center bg-wine-deeper/65 backdrop-blur-[1px]">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-medium text-wine shadow-card">
                    <Spinner className="h-4 w-4" /> A validar...
                  </span>
                </div>
              ) : null}
            </div>

            {cameraError ? (
              <Alert tone="danger" title="Não foi possível aceder à câmera" className="mt-3.5">
                {cameraError}
              </Alert>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2">
              {cameraState === 'scanning' || cameraState === 'starting' ? (
                <Button variant="outline" icon={CameraOff} onClick={handleStopCamera} className="flex-1 sm:flex-none">
                  Parar câmera
                </Button>
              ) : cameraState === 'error' ? (
                <Button icon={Camera} onClick={handleStartCamera} disabled={processing} className="flex-1 sm:flex-none">
                  Tentar novamente
                </Button>
              ) : (
                <Button icon={Camera} onClick={handleStartCamera} disabled={processing} className="flex-1 sm:flex-none">
                  {result ? 'Ler outro QR Code' : 'Ativar câmera'}
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Introdução manual */}
        <section className="mt-5 rounded-3xl border border-line/80 bg-white p-4 shadow-card sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-wine-50 text-wine">
              <KeyRound className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold leading-tight text-ink">Introdução manual</h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">
                Se a câmera não estiver disponível, cole o link do QR Code ou introduza o código do convite.
              </p>
            </div>
          </div>

          <form onSubmit={handleManualSubmit} className="mt-4 space-y-3" noValidate>
            <Field
              label="Código ou link do convite"
              htmlFor="manual-token"
              hint="Aceita o link completo (…/validar/código) ou apenas o código."
            >
              <Input
                id="manual-token"
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                placeholder="Cole aqui o link ou o código do convite"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={processing}
                className="font-mono text-[13px]"
              />
            </Field>
            <Button
              type="submit"
              icon={ShieldCheck}
              loading={processing && lastSource === 'manual'}
              disabled={processing || !manualCode.trim()}
              className="w-full sm:w-auto"
            >
              {processing && lastSource === 'manual' ? 'A validar...' : 'Validar código'}
            </Button>
          </form>
        </section>

        {/* Últimas validações */}
        <section className="mt-5 overflow-hidden rounded-3xl border border-line/80 bg-white shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success-50 text-success">
                <History className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-semibold leading-tight text-ink">Últimas validações</h2>
                <p className="text-[12px] leading-snug text-ink-muted">Entradas confirmadas recentemente.</p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              icon={RefreshCw}
              loading={recentRefreshing}
              onClick={() => void loadRecent(true)}
              aria-label="Atualizar últimas validações"
              title="Atualizar últimas validações"
            />
          </div>

          {recentLoading ? (
            <div className="space-y-3 p-4 sm:p-5">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-12 animate-pulse rounded-xl bg-cream/80" />
              ))}
            </div>
          ) : recentError && recent.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-5 py-8 text-center">
              <p className="text-sm text-ink-muted">{recentError}</p>
              <Button variant="outline" size="sm" icon={RefreshCw} onClick={() => void loadRecent()}>
                Tentar novamente
              </Button>
            </div>
          ) : recent.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cream text-gold-dark">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-3 font-display text-xl font-semibold text-ink">Ainda sem entradas validadas</p>
              <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-ink-muted">
                Quando um convite for aprovado na receção, a entrada fica listada aqui com o nome do convidado e a hora.
              </p>
            </div>
          ) : (
            <>
              {recentError ? (
                <Alert tone="warn" className="m-4">
                  {recentError}
                </Alert>
              ) : null}
              <ul className="divide-y divide-line/60">
                {recent.map((invitation) => (
                  <li key={invitation.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success-50 text-success">
                      <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="break-words text-sm font-medium leading-snug text-ink">{invitation.guestName}</p>
                        <Badge tone="gold">{invitation.templateName}</Badge>
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">
                        Validado em {formatDateTime(invitation.usedAt)}
                        {invitation.usedBy ? ` · por ${invitation.usedBy}` : ''}
                      </p>
                    </div>
                    <span className="hidden shrink-0 text-[11px] tabular-nums text-ink-muted sm:inline">
                      {formatDateTimeShort(invitation.usedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <p className="mt-6 flex items-start justify-center gap-2 text-center text-[11.5px] leading-relaxed text-ink-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
          <span>
            A validação é atómica e registada no servidor. Cada convite só pode ser aprovado uma vez. Em caso de dúvida,
            contacte os anfitriões.
          </span>
        </p>
      </main>
    </div>
  )
}
