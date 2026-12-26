import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Clock,
  History,
  MapPin,
  Palette,
  QrCode,
  RefreshCw,
  Ticket,
  TrendingUp,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { DashboardData, LogEntry, LogType } from '../../../shared/types'
import { Alert, Badge, Button, Card, CardHeader, EmptyState, InvitationStatusBadge, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { apiGet, errorMessage } from '../../lib/api'
import { firstName, formatDateLong, formatDateTime, formatDayLabel, formatRelative, formatTime } from '../../lib/format'

const LOG_ICONS: Record<LogType, LucideIcon> = {
  auth: Users,
  event: CalendarDays,
  guest: UserPlus,
  template: Palette,
  invitation: Ticket,
  validation: QrCode,
  system: Activity,
  backup: History,
}

function ActivityChart({ data }: { data: DashboardData['activityByDay'] }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.issued, d.validated)))
  const totalIssued = data.reduce((sum, d) => sum + d.issued, 0)
  const totalValidated = data.reduce((sum, d) => sum + d.validated, 0)

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-gold" aria-hidden="true" />
          Convites emitidos <strong className="font-semibold text-ink">{totalIssued}</strong>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-wine" aria-hidden="true" />
          Entradas validadas <strong className="font-semibold text-ink">{totalValidated}</strong>
        </span>
        <span className="ml-auto hidden sm:inline">Últimos 14 dias</span>
      </div>

      <div className="mt-5 flex h-40 items-end gap-1.5 sm:gap-2.5" role="img" aria-label="Gráfico de atividade dos últimos 14 dias: convites emitidos e entradas validadas por dia">
        {data.map((day) => {
          const issuedHeight = day.issued === 0 ? 2 : Math.max(6, Math.round((day.issued / max) * 100))
          const validatedHeight = day.validated === 0 ? 2 : Math.max(6, Math.round((day.validated / max) * 100))
          return (
            <div key={day.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
              <div className="flex h-full w-full items-end justify-center gap-[3px] sm:gap-1" title={`${formatDayLabel(day.date)}: ${day.issued} emitido(s), ${day.validated} validado(s)`}>
                <div
                  className="w-[42%] max-w-[14px] rounded-t-md bg-gradient-to-t from-gold-dark/80 to-gold transition-all duration-300 group-hover:from-gold group-hover:to-gold-light"
                  style={{ height: `${issuedHeight}%` }}
                />
                <div
                  className="w-[42%] max-w-[14px] rounded-t-md bg-gradient-to-t from-wine-deeper to-wine-light transition-all duration-300 group-hover:from-wine group-hover:to-wine"
                  style={{ height: `${validatedHeight}%` }}
                />
              </div>
              <span className="h-4 text-[10px] tabular-nums text-ink-muted">{day.date === data[data.length - 1]?.date ? 'Hoje' : ''}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-ink-muted">
        <span>{data[0] ? formatDayLabel(data[0].date) : ''}</span>
        <span>{data[Math.floor(data.length / 2)] ? formatDayLabel(data[Math.floor(data.length / 2)].date) : ''}</span>
        <span>{data[data.length - 1] ? formatDayLabel(data[data.length - 1].date) : ''}</span>
      </div>
    </div>
  )
}

function LogRow({ log }: { log: LogEntry }) {
  const Icon = LOG_ICONS[log.type] ?? Activity
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cream text-ink-soft">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-snug text-ink">{log.message}</p>
        <p className="mt-0.5 text-[11px] text-ink-muted">
          {log.actor} · {formatRelative(log.at)}
        </p>
      </div>
    </li>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      setData(await apiGet<DashboardData>('/api/dashboard'))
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

  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    if (hour < 6) return 'Boa madrugada'
    if (hour < 12) return 'Bom dia'
    if (hour < 19) return 'Boa tarde'
    return 'Boa noite'
  }, [])

  if (loading && !data) {
    return (
      <div>
        <PageHeader eyebrow="Painel de gestão" title="A preparar o seu painel..." subtitle="A carregar os dados do evento." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="h-[132px] animate-pulse bg-white/70" />
          ))}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="h-[260px] animate-pulse bg-white/70 lg:col-span-2" />
          <Card className="h-[260px] animate-pulse bg-white/70" />
        </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div>
        <PageHeader eyebrow="Painel de gestão" title="Visão geral do evento" />
        <Alert tone="danger" title="Não foi possível carregar o painel">
          {error}
        </Alert>
        <Button className="mt-4" icon={RefreshCw} onClick={() => void load()}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  if (!data) return null

  const { stats, event, selectedTemplate, activityByDay, recentInvitations, recentValidations, recentLogs } = data
  const validIssued = stats.activeInvitations + stats.usedInvitations
  const inviteProgress = stats.totalGuests > 0 ? (validIssued / stats.totalGuests) * 100 : 0

  const breakdown = [
    { label: 'Pendentes (sem convite)', value: stats.totalGuests - stats.usedGuests - stats.generatedNotUsedGuests - stats.cancelledGuests, className: 'bg-ink-muted/60' },
    { label: 'Convite gerado, não utilizado', value: stats.generatedNotUsedGuests, className: 'bg-info' },
    { label: 'Validados', value: stats.usedGuests, className: 'bg-success' },
    { label: 'Cancelados', value: stats.cancelledGuests, className: 'bg-danger/80' },
  ]

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Painel de gestão"
        title={`${greeting}, ${firstName(user?.displayName ?? 'Anfitrião')}`}
        subtitle="Aqui pode acompanhar convidados, convites emitidos e entradas validadas em tempo real."
        actions={
          <>
            <Link
              to="/validar"
              className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <QrCode className="h-[18px] w-[18px]" aria-hidden="true" />
              Validar convites
            </Link>
            <Link
              to="/admin/convidados"
              className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-wine px-4 text-sm font-medium text-white shadow-sm transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <Ticket className="h-[18px] w-[18px]" aria-hidden="true" />
              Gerir convites
            </Link>
          </>
        }
      />

      {error ? (
        <Alert tone="warn" className="mb-5">
          {error}
        </Alert>
      ) : null}

      {/* Cartão principal do evento */}
      <section className="relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-wine-deeper via-wine-dark to-[#4A0E19] text-cream shadow-lift">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-gold-light/15" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full border border-gold-light/10" aria-hidden="true" />
        <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-gold-light/30 bg-white/[0.06] px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.22em] text-gold-light">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Próximo grande momento
            </p>
            <p className="mt-4 font-display text-[26px] font-semibold leading-tight text-cream sm:text-3xl">
              {event.name}
            </p>
            <p className="mt-1.5 font-script text-[38px] leading-[1.05] text-gold-light sm:text-5xl">
              {event.hostName.split(' ')[0]} <span className="text-gold-light/70">&amp;</span> {event.coHostName.split(' ')[0]}
            </p>
            <p className="mt-2 font-classic text-[15px] italic text-cream/70">
              {event.hostName} &amp; {event.coHostName}
            </p>

            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2.5 text-[13px] text-cream/85">
              <span className="inline-flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-gold-light" aria-hidden="true" />
                {formatDateLong(event.date)}
              </span>
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-gold-light" aria-hidden="true" />
                {formatTime(event.time)}
              </span>
              <span className="inline-flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-light" aria-hidden="true" />
                <span>
                  {event.venue}
                  {event.address ? <span className="block text-xs text-cream/60">{event.address}</span> : null}
                </span>
              </span>
            </div>

            <div className="mt-6 max-w-md">
              <div className="flex items-center justify-between text-xs text-cream/70">
                <span>Convidados com convite válido</span>
                <span className="font-medium text-gold-light">
                  {validIssued} / {stats.totalGuests}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-gold-light to-gold transition-[width] duration-500"
                  style={{ width: `${Math.min(100, inviteProgress)}%` }}
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                to="/admin/convidados"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-gold px-4 text-sm font-medium text-wine-deeper transition hover:bg-gold-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Adicionar convidados
              </Link>
              <Link
                to="/admin/convites"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-gold-light/35 px-4 text-sm font-medium text-cream transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light"
              >
                Ver convites
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Modelo ativo */}
          <div className="relative mx-auto w-full max-w-[280px]">
            {selectedTemplate ? (
              <div className="group relative">
                <div className="absolute -inset-2 rounded-2xl border border-gold-light/25" aria-hidden="true" />
                <Link to="/admin/modelos" className="relative block overflow-hidden rounded-xl bg-white/5 shadow-2xl ring-1 ring-gold-light/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light">
                  <img
                    src={selectedTemplate.previewUrl}
                    alt={`Modelo ativo: ${selectedTemplate.name}`}
                    className="aspect-[2/3] w-full object-cover transition duration-500 group-hover:scale-[1.02]"
                  />
                </Link>
                <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-[0.2em] text-cream/55">Modelo ativo</p>
                    <p className="truncate text-[13px] font-medium text-cream">{selectedTemplate.name}</p>
                  </div>
                  <Link
                    to="/admin/modelos"
                    className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-gold-light underline-offset-2 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light"
                  >
                    Alterar
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex h-[340px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gold-light/35 bg-white/[0.04] p-6 text-center">
                <Palette className="h-8 w-8 text-gold-light" aria-hidden="true" />
                <p className="text-sm text-cream/75">Nenhum modelo selecionado.</p>
                <Link
                  to="/admin/modelos"
                  className="rounded-lg bg-gold px-3 py-1.5 text-xs font-medium text-wine-deeper transition hover:bg-gold-light"
                >
                  Escolher modelo
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Indicadores */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores principais">
        <StatCard
          label="Convidados"
          value={stats.totalGuests}
          hint={stats.pendingGuests > 0 ? `${stats.pendingGuests} ainda sem convite` : 'Todos os convidados têm convite'}
          icon={Users}
          tone="wine"
        />
        <StatCard
          label="Convites não utilizados"
          value={stats.activeInvitations}
          hint="Válidos, prontos a apresentar na entrada"
          icon={Ticket}
          tone="gold"
        />
        <StatCard
          label="Entradas validadas"
          value={stats.usedInvitations}
          hint={`${stats.attendanceRate}% dos convidados já entraram`}
          icon={QrCode}
          tone="success"
        />
        <StatCard
          label="Taxa de utilização"
          value={`${stats.usageRate}%`}
          hint="Dos convites válidos emitidos, já utilizados"
          icon={TrendingUp}
          tone="info"
        />
      </section>

      <section className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={Activity}
            title="Atividade recente"
            description="Convites emitidos e validações de entrada nos últimos 14 dias."
            actions={
              <Button variant="ghost" size="sm" icon={RefreshCw} loading={refreshing} onClick={() => void load(true)}>
                Atualizar
              </Button>
            }
          />
          <div className="px-4 py-4 sm:px-6">
            <ActivityChart data={activityByDay} />
          </div>
        </Card>

        <Card>
          <CardHeader icon={Users} title="Estado dos convidados" description="Distribuição atual dos convidados." />
          <div className="space-y-4 px-4 py-5 sm:px-6">
            <div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-cream-dark" role="img" aria-label="Distribuição por estado dos convidados">
                {breakdown.map((part) => (
                  <div
                    key={part.label}
                    className={part.className}
                    style={{ width: `${stats.totalGuests > 0 ? (part.value / stats.totalGuests) * 100 : 0}%` }}
                    title={`${part.label}: ${part.value}`}
                  />
                ))}
              </div>
            </div>
            <ul className="space-y-2.5">
              {breakdown.map((part) => (
                <li key={part.label} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="inline-flex items-center gap-2 text-ink-soft">
                    <span className={`h-2 w-2 rounded-full ${part.className}`} aria-hidden="true" />
                    {part.label}
                  </span>
                  <span className="font-medium tabular-nums text-ink">{part.value}</span>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2 border-t border-line/70 pt-4 text-center">
              <div className="rounded-xl bg-cream/70 px-3 py-2.5">
                <p className="font-display text-2xl font-semibold leading-none text-ink">{stats.cancelledInvitations}</p>
                <p className="mt-1 text-[11px] text-ink-muted">Convites cancelados</p>
              </div>
              <div className="rounded-xl bg-cream/70 px-3 py-2.5">
                <p className="font-display text-2xl font-semibold leading-none text-ink">{stats.totalInvitations}</p>
                <p className="mt-1 text-[11px] text-ink-muted">Convites emitidos (total)</p>
              </div>
            </div>
          </div>
        </Card>
      </section>

      <section className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            icon={Ticket}
            title="Convites recentes"
            actions={
              <Link to="/admin/convites" className="text-[13px] font-medium text-wine underline-offset-2 hover:underline">
                Ver todos
              </Link>
            }
          />
          {recentInvitations.length === 0 ? (
            <EmptyState
              icon={Ticket}
              title="Ainda sem convites"
              description="Adicione convidados e gere os primeiros convites personalizados com QR Code."
              className="py-9"
            />
          ) : (
            <ul className="divide-y divide-line/60 px-4 sm:px-6">
              {recentInvitations.map((inv) => (
                <li key={inv.id} className="flex min-w-0 items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{inv.guestName}</p>
                    <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                      {inv.templateName} · {formatDateTime(inv.createdAt)}
                    </p>
                  </div>
                  <InvitationStatusBadge status={inv.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            icon={QrCode}
            title="Últimas validações"
            actions={
              <Link to="/admin/relatorios" className="text-[13px] font-medium text-wine underline-offset-2 hover:underline">
                Relatório
              </Link>
            }
          />
          {recentValidations.length === 0 ? (
            <EmptyState
              icon={QrCode}
              title="Sem entradas validadas"
              description="As validações feitas na receção aparecerão aqui em tempo real."
              className="py-9"
            />
          ) : (
            <ul className="divide-y divide-line/60 px-4 sm:px-6">
              {recentValidations.map((inv) => (
                <li key={inv.id} className="flex min-w-0 items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{inv.guestName}</p>
                    <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                      {formatDateTime(inv.usedAt)} · {inv.usedBy ? `por ${inv.usedBy}` : 'receção'}
                    </p>
                  </div>
                  <Badge tone="success" dot>
                    Presente
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            icon={History}
            title="Registo de atividade"
            actions={
              <Link to="/admin/configuracoes" className="text-[13px] font-medium text-wine underline-offset-2 hover:underline">
                Auditoria
              </Link>
            }
          />
          {recentLogs.length === 0 ? (
            <EmptyState icon={History} title="Sem atividade registada" className="py-9" />
          ) : (
            <ul className="divide-y divide-line/60 px-4 sm:px-6">
              {recentLogs.map((log) => (
                <LogRow key={log.id} log={log} />
              ))}
            </ul>
          )}
        </Card>
      </section>

      {refreshing ? (
        <p className="mt-4 inline-flex items-center gap-2 text-xs text-ink-muted">
          <Spinner className="h-3.5 w-3.5" /> A atualizar indicadores...
        </p>
      ) : null}
    </div>
  )
}
