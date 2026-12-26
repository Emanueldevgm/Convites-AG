import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  CalendarDays,
  Clock,
  LockKeyhole,
  MapPin,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Alert, Button, Spinner } from '../components/ui'
import { apiGet, errorMessage } from '../lib/api'
import { formatDateLong, formatTime } from '../lib/format'

interface PublicEvent {
  name: string
  hostName: string
  coHostName: string
  date: string
  time: string
  venue: string
  address: string
  extraInfo: string
}

interface PublicTemplate {
  id: string
  name: string
  previewUrl: string
  backgroundUrl: string
  width: number
  height: number
}

interface PublicData {
  event: PublicEvent
  template: PublicTemplate | null
}

interface CountdownParts {
  days: number
  hours: number
  minutes: number
  seconds: number
  finished: boolean
}

/** O evento decorre em Negage, Angola (WAT, UTC+1 todo o ano). */
function eventInstant(date: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const t = /^(\d{1,2}):(\d{2})$/.exec(time)
  if (!d || !t) return null
  return new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]) - 1, Number(t[2]), 0))
}

function computeCountdown(target: Date | null): CountdownParts {
  if (!target) return { days: 0, hours: 0, minutes: 0, seconds: 0, finished: false }
  const diff = target.getTime() - Date.now()
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, finished: true }
  const totalSeconds = Math.floor(diff / 1000)
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    finished: false,
  }
}

function CountdownUnit({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center rounded-2xl border border-gold/25 bg-white/80 px-1 py-2.5 shadow-sm backdrop-blur-sm sm:min-w-[78px] sm:px-3 sm:py-3">
      <span className="font-display text-[26px] font-semibold leading-none tabular-nums text-wine sm:text-[38px]">
        {String(value).padStart(2, '0')}
      </span>
      <span className="mt-1 text-[8.5px] font-medium uppercase tracking-[0.12em] text-ink-muted sm:mt-1.5 sm:text-[10px] sm:tracking-[0.2em]">
        {label}
      </span>
    </div>
  )
}

function Monogram({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dims = size === 'sm' ? 'h-11 w-11 text-[24px]' : 'h-14 w-14 text-[30px]'
  return (
    <span
      className={`flex ${dims} items-center justify-center rounded-full border border-gold/50 bg-wine font-script leading-none text-gold-light shadow-gold`}
      aria-hidden="true"
    >
      M&amp;J
    </span>
  )
}

export default function PublicInvite() {
  const [data, setData] = useState<PublicData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await apiGet<PublicData>('/api/public/event')
      setData(response)
      setImageFailed(false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const target = useMemo(() => (data ? eventInstant(data.event.date, data.event.time) : null), [data])
  const countdown = useMemo(() => computeCountdown(target), [target, now])

  return (
    <div className="paper-grain relative min-h-svh overflow-hidden text-ink">
      {/* Ornamentos suaves de fundo */}
      <div className="pointer-events-none absolute -left-28 top-24 h-72 w-72 rounded-full bg-gold/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-24 top-1/3 h-80 w-80 rounded-full bg-wine/10 blur-3xl" aria-hidden="true" />

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:gap-4 sm:px-8 sm:pb-6 sm:pt-[max(1.5rem,env(safe-area-inset-top))]">
        <Link to="/" className="flex min-w-0 items-center gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold" aria-label="Início — convite de Manuel e Joelma">
          <Monogram size="sm" />
          <span className="hidden sm:block">
            <span className="block font-display text-lg font-semibold leading-tight text-ink">Manuel &amp; Joelma</span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.22em] text-gold-dark">Cerimónia de Pedido</span>
          </span>
        </Link>
        <Link
          to="/admin/login"
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-line bg-white/80 px-3 text-[13px] font-medium text-ink-soft shadow-sm backdrop-blur transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:h-10 sm:px-3.5"
          aria-label="Área dos anfitriões"
        >
          <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden min-[370px]:inline">Área dos anfitriões</span>
          <span className="min-[370px]:hidden">Anfitriões</span>
        </Link>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-4 pb-[max(3.5rem,calc(env(safe-area-inset-bottom)+2.5rem))] sm:px-8 sm:pb-20">
        {loading ? (
          <div className="flex min-h-[60svh] flex-col items-center justify-center gap-4">
            <Spinner className="h-7 w-7 text-wine" />
            <p className="text-sm text-ink-muted">A preparar o convite...</p>
          </div>
        ) : error || !data ? (
          <div className="mx-auto flex min-h-[55svh] max-w-md flex-col items-center justify-center text-center">
            <Alert tone="danger" title="Não foi possível carregar o convite" className="w-full text-left">
              {error ?? 'Ocorreu um erro inesperado.'}
            </Alert>
            <Button className="mt-5" icon={RefreshCw} onClick={() => void load()}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <>
            <section className="grid items-center gap-10 py-4 lg:grid-cols-[minmax(0,410px)_minmax(0,1fr)] lg:gap-16 lg:py-8">
              {/* Cartão do convite */}
              <div className="order-2 mx-auto w-full max-w-[360px] sm:max-w-[390px] lg:order-1">
                <div className="relative">
                  <div className="absolute -inset-3 rounded-[26px] border border-gold/30" aria-hidden="true" />
                  <div className="absolute -inset-4 rounded-[30px] border border-gold/15 sm:-inset-6 sm:rounded-[34px]" aria-hidden="true" />
                  <div className="relative overflow-hidden rounded-2xl border border-gold/40 bg-[#FBF5EA] shadow-lift">
                    {data.template && !imageFailed ? (
                      <img
                        src={data.template.previewUrl}
                        alt={`Convite de ${data.event.hostName} e ${data.event.coHostName} — modelo ${data.template.name}`}
                        className="block h-auto w-full"
                        width={data.template.width}
                        height={data.template.height}
                        onError={() => setImageFailed(true)}
                      />
                    ) : (
                      <div className="flex aspect-[2/3] w-full flex-col items-center justify-center gap-4 px-8 text-center">
                        <span className="font-script text-6xl leading-none text-wine">M&amp;J</span>
                        <div className="h-px w-16 bg-gold/60" aria-hidden="true" />
                        <p className="font-classic text-lg italic text-ink-soft">
                          {formatDateLong(data.event.date)}
                        </p>
                        <p className="text-[10px] uppercase tracking-[0.24em] text-gold-dark">{data.event.name}</p>
                      </div>
                    )}
                  </div>
                </div>
                <p className="mt-7 text-center text-xs leading-relaxed text-ink-muted">
                  Cada convidado recebe uma versão individual deste convite, com o seu nome e um código QR exclusivo.
                </p>
              </div>

              {/* Texto e detalhes */}
              <div className="order-1 text-center lg:order-2 lg:text-left">
                <p className="mt-3 inline-flex max-w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-1 rounded-2xl border border-gold/30 bg-white/70 px-3.5 py-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-gold-dark sm:rounded-full sm:py-1.5 sm:text-[11px] sm:tracking-[0.2em] lg:justify-start">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {formatDateLong(data.event.date)} · {formatTime(data.event.time)}
                </p>

                <h1 className="mt-4 font-script text-[clamp(42px,14vw,58px)] leading-[0.95] text-wine sm:text-[76px] xl:text-[88px]">
                  {data.event.hostName.split(' ')[0]}{' '}
                  <span className="align-middle text-[0.72em] text-gold">&amp;</span>{' '}
                  {data.event.coHostName.split(' ')[0]}
                </h1>

                <div className="mx-auto mt-3 flex max-w-md items-center gap-3 lg:mx-0" aria-hidden="true">
                  <span className="gold-rule flex-1" />
                  <span className="h-2 w-2 rotate-45 bg-gold" />
                  <span className="gold-rule flex-1" />
                </div>

                <p className="mt-4 font-classic text-[17px] italic leading-relaxed text-ink-soft sm:text-[19px]">
                  <span className="not-italic">{data.event.hostName}</span> e{' '}
                  <span className="not-italic">{data.event.coHostName}</span> têm a honra e o prazer de convidar-vos
                  para a sua <span className="font-semibold not-italic text-wine">{data.event.name}</span>.
                </p>

                <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-[15px]">
                  Será um momento de amor, fé e gratidão — e a vossa presença torná-lo-á ainda mais especial.
                </p>

                {/* Detalhes essenciais */}
                <dl className="mt-7 grid gap-3 text-left sm:grid-cols-3">
                  <div className="flex items-start gap-3 rounded-2xl border border-line/80 bg-white/75 p-3.5 shadow-sm backdrop-blur-sm">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-wine-50 text-wine">
                      <CalendarDays className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <dt className="label-caps">Data</dt>
                      <dd className="mt-0.5 font-display text-[17px] font-semibold leading-snug text-ink">
                        {formatDateLong(data.event.date)}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-line/80 bg-white/75 p-3.5 shadow-sm backdrop-blur-sm">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-dark">
                      <Clock className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <dt className="label-caps">Horário</dt>
                      <dd className="mt-0.5 font-display text-[17px] font-semibold leading-snug text-ink">
                        {formatTime(data.event.time)}
                        <span className="block text-[11px] font-normal text-ink-muted">Hora de Angola (WAT)</span>
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-line/80 bg-white/75 p-3.5 shadow-sm backdrop-blur-sm sm:col-span-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-wine-50 text-wine">
                      <MapPin className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <dt className="label-caps">Local</dt>
                      <dd className="mt-0.5 font-display text-[17px] font-semibold leading-snug text-ink">
                        {data.event.venue}
                        {data.event.address ? (
                          <span className="block text-[13px] font-normal text-ink-muted">{data.event.address}</span>
                        ) : null}
                      </dd>
                    </div>
                  </div>
                </dl>

                {/* Contagem decrescente */}
                <div className="mt-7">
                  {countdown.finished ? (
                    <p className="inline-flex items-center gap-2 rounded-2xl border border-gold/30 bg-gold-50 px-4 py-3 font-display text-lg font-semibold text-wine">
                      <Sparkles className="h-5 w-5 text-gold-dark" aria-hidden="true" />
                      O grande dia chegou. Obrigado por fazer parte deste momento!
                    </p>
                  ) : (
                    <>
                      <p className="label-caps mb-2.5">Contagem decrescente</p>
                      <div
                        className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:justify-start sm:gap-2.5"
                        role="group"
                        aria-label="Tempo restante até à cerimónia"
                      >
                        <CountdownUnit value={countdown.days} label="Dias" />
                        <CountdownUnit value={countdown.hours} label="Horas" />
                        <CountdownUnit value={countdown.minutes} label="Minutos" />
                        <CountdownUnit value={countdown.seconds} label="Segundos" />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Mensagem e informação prática */}
            <section className="mt-12 grid gap-5 lg:mt-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-wine-deeper via-wine-dark to-[#4A0E19] px-6 py-8 text-cream shadow-lift sm:px-9 sm:py-10">
                <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full border border-gold-light/15" aria-hidden="true" />
                <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full border border-gold-light/10" aria-hidden="true" />
                <span className="font-script text-5xl leading-none text-gold-light" aria-hidden="true">
                  “
                </span>
                <p className="mt-1 font-classic text-[19px] italic leading-relaxed text-cream/95 sm:text-[22px]">
                  {data.event.extraInfo || 'A vossa presença será uma honra e uma grande alegria para nós.'}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <span className="h-px w-10 bg-gold-light/60" aria-hidden="true" />
                  <p className="font-script text-3xl leading-none text-gold-light">
                    {data.event.hostName.split(' ')[0]} &amp; {data.event.coHostName.split(' ')[0]}
                  </p>
                </div>
              </div>

              <div className="grid gap-3">
                <div className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-white/80 p-4 shadow-sm backdrop-blur-sm">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-dark">
                    <QrCode className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-semibold leading-snug text-ink">Convite individual com QR Code</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                      O seu convite contém um código QR único e pessoal. Apresente-o na entrada para que a equipa possa
                      validar a sua presença.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-white/80 p-4 shadow-sm backdrop-blur-sm">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-wine-50 text-wine">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-semibold leading-snug text-ink">Uma entrada por convite</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                      Cada código é válido para uma única entrada e é verificado em tempo real. Evite partilhar o seu QR
                      Code com terceiros.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-white/80 p-4 shadow-sm backdrop-blur-sm">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-dark">
                    <ScanLine className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-semibold leading-snug text-ink">Organização</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                      A equipa de receção utiliza a página segura de validação no telemóvel.{' '}
                      <Link
                        to="/validar"
                        className="font-medium text-wine underline decoration-gold/60 underline-offset-2 transition hover:decoration-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        Aceder à validação
                      </Link>
                      .
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="relative border-t border-line/80 bg-white/60 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-4 py-7 text-center sm:flex-row sm:px-8 sm:text-left">
          <div>
            <p className="font-script text-2xl leading-none text-wine">Com carinho</p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              {data ? `${data.event.hostName} & ${data.event.coHostName}` : 'Manuel Alexandre Girão & Joelma Marisa Afonso Canga'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-ink-muted">
            <Link to="/validar" className="inline-flex items-center gap-1.5 rounded-lg transition hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Validar convites
            </Link>
            <Link to="/admin/login" className="inline-flex items-center gap-1.5 rounded-lg transition hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              Área dos anfitriões
            </Link>
          </div>
        </div>
        <p className="px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-[11px] text-ink-muted/70">
          Plataforma privada de gestão de convites · 30 de Janeiro de 2027
        </p>
      </footer>
    </div>
  )
}
