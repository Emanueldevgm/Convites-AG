import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Ban,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Palette,
  PieChart,
  QrCode,
  RefreshCw,
  Ticket,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-react'
import type { ReportData } from '../../../shared/types'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Spinner,
  StatCard,
  cn,
} from '../../components/ui'
import { useToast } from '../../components/Toast'
import { apiGet, downloadFromApi, errorMessage } from '../../lib/api'
import { formatDateLong, formatDateTime, formatDateTimeShort, formatTime } from '../../lib/format'

/* ------------------------------------------------------------------ */
/* Gráficos SVG                                                        */
/* ------------------------------------------------------------------ */

interface DonutSegment {
  label: string
  value: number
  color: string
  track: string
}

function DonutChart({ segments, centerValue, centerLabel }: { segments: DonutSegment[]; centerValue: string; centerLabel: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const radius = 54
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="relative h-[168px] w-[168px] shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={`${centerLabel}: ${centerValue}. ${segments.map((s) => `${s.label}: ${s.value}`).join(', ')}`}>
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#F2E9D9" strokeWidth="16" />
          {total > 0
            ? segments.map((segment) => {
                if (segment.value <= 0) return null
                const length = (segment.value / total) * circumference
                const dashOffset = -offset
                offset += length
                return (
                  <circle
                    key={segment.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth="16"
                    strokeDasharray={`${Math.max(0, length - 1.5)} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                  />
                )
              })
            : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-[34px] font-semibold leading-none text-ink">{centerValue}</span>
          <span className="mt-1 max-w-[86px] text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted">{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-2.5">
        {segments.map((segment) => {
          const percent = total > 0 ? Math.round((segment.value / total) * 1000) / 10 : 0
          return (
            <li key={segment.label} className="flex items-center justify-between gap-3 rounded-xl border border-line/70 bg-cream/40 px-3 py-2 text-[13px]">
              <span className="inline-flex min-w-0 items-center gap-2 text-ink-soft">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: segment.color }} aria-hidden="true" />
                <span className="truncate">{segment.label}</span>
              </span>
              <span className="shrink-0 tabular-nums text-ink">
                <strong className="font-semibold">{segment.value}</strong>
                <span className="ml-1.5 text-[11px] text-ink-muted">{percent}%</span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function Reports() {
  const toast = useToast()
  const [report, setReport] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      setReport(await apiGet<ReportData>('/api/reports'))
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

  const exportCsv = async () => {
    setExporting(true)
    try {
      await downloadFromApi('/api/reports/export.csv', 'relatorio-convites.csv')
      toast.success('Relatório exportado', 'O ficheiro relatorio-convites.csv foi descarregado.')
    } catch (err) {
      toast.error('Não foi possível exportar o relatório', errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const templateChart = useMemo(() => {
    if (!report) return []
    return report.byTemplate
      .filter((row) => row.issued > 0)
      .sort((a, b) => b.issued - a.issued)
  }, [report])

  if (loading && !report) {
    return (
      <div>
        <PageHeader eyebrow="Relatórios e estatísticas" title="Relatórios" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <Card key={index} className="h-[132px] animate-pulse bg-white/70" />
          ))}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card className="h-[300px] animate-pulse bg-white/70" />
          <Card className="h-[300px] animate-pulse bg-white/70" />
        </div>
      </div>
    )
  }

  if (error && !report) {
    return (
      <div>
        <PageHeader eyebrow="Relatórios e estatísticas" title="Relatórios" />
        <Alert tone="danger" title="Não foi possível carregar o relatório">
          {error}
        </Alert>
        <Button className="mt-4" icon={RefreshCw} onClick={() => void load()}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  if (!report) return null

  const { stats, event, byTemplate, validations, guestsWithoutInvitation } = report
  const totalInvitations = stats.totalInvitations
  const guestSegments: DonutSegment[] = [
    {
      label: 'Com convite válido não utilizado',
      value: Math.max(0, stats.generatedNotUsedGuests),
      color: '#B58B3A',
      track: 'bg-gold',
    },
    {
      label: 'Já validados na entrada',
      value: stats.usedGuests,
      color: '#2E7D5B',
      track: 'bg-success',
    },
    {
      label: 'Cancelados',
      value: stats.cancelledGuests,
      color: '#B3261E',
      track: 'bg-danger',
    },
    {
      label: 'Sem convite (pendentes)',
      value: guestsWithoutInvitation,
      color: '#D9CBB6',
      track: 'bg-line',
    },
  ]

  const invitationSegments: DonutSegment[] = [
    { label: 'Não utilizados (válidos)', value: stats.activeInvitations, color: '#B58B3A', track: 'bg-gold' },
    { label: 'Validados', value: stats.usedInvitations, color: '#2E7D5B', track: 'bg-success' },
    { label: 'Cancelados', value: stats.cancelledInvitations, color: '#B3261E', track: 'bg-danger' },
  ]

  const maxTemplateIssued = Math.max(1, ...templateChart.map((row) => row.issued))

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Relatórios e estatísticas"
        title="Relatórios"
        subtitle="Acompanhe a emissão de convites, a utilização por modelo e as entradas validadas. Exporte o relatório em CSV para análise ou arquivo."
        actions={
          <>
            <Button variant="outline" icon={RefreshCw} loading={refreshing} onClick={() => void load(true)}>
              Atualizar
            </Button>
            <Button icon={Download} loading={exporting} onClick={() => void exportCsv()}>
              Exportar CSV
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="warn" className="mb-5">
          {error}
        </Alert>
      ) : null}

      {/* Contexto do evento */}
      <section className="relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-wine-deeper via-wine-dark to-[#4A0E19] text-cream shadow-lift">
        <div className="pointer-events-none absolute -right-16 -top-20 h-60 w-60 rounded-full border border-gold-light/15" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full border border-gold-light/10" aria-hidden="true" />
        <div className="relative flex flex-col gap-4 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-gold-light/30 bg-white/[0.06] px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.22em] text-gold-light">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              Relatório do evento
            </p>
            <h2 className="mt-3 font-display text-[26px] font-semibold leading-tight text-cream sm:text-3xl">
              {event.name} · {event.hostName.split(' ')[0]} &amp; {event.coHostName.split(' ')[0]}
            </h2>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-cream/80">
              <span className="inline-flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-gold-light" aria-hidden="true" />
                {formatDateLong(event.date)} · {formatTime(event.time)}
              </span>
              <span className="inline-flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-light" aria-hidden="true" />
                <span>
                  {event.venue}
                  {event.address ? <span className="block text-xs text-cream/60">{event.address}</span> : null}
                </span>
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <div className="rounded-2xl border border-gold-light/25 bg-white/[0.06] px-4 py-3 text-center">
              <p className="font-display text-3xl font-semibold leading-none text-gold-light">{stats.totalGuests}</p>
              <p className="mt-1 text-[10.5px] uppercase tracking-[0.16em] text-cream/60">Convidados</p>
            </div>
            <div className="rounded-2xl border border-gold-light/25 bg-white/[0.06] px-4 py-3 text-center">
              <p className="font-display text-3xl font-semibold leading-none text-gold-light">{stats.totalInvitations}</p>
              <p className="mt-1 text-[10.5px] uppercase tracking-[0.16em] text-cream/60">Convites emitidos</p>
            </div>
            <div className="rounded-2xl border border-gold-light/25 bg-white/[0.06] px-4 py-3 text-center">
              <p className="font-display text-3xl font-semibold leading-none text-gold-light">{stats.attendanceRate}%</p>
              <p className="mt-1 text-[10.5px] uppercase tracking-[0.16em] text-cream/60">Comparência</p>
            </div>
          </div>
        </div>
      </section>

      {/* Indicadores principais */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores do evento">
        <StatCard
          label="Convidados"
          value={stats.totalGuests}
          hint={guestsWithoutInvitation > 0 ? `${guestsWithoutInvitation} ainda sem convite` : 'Todos com convite emitido'}
          icon={Users}
          tone="wine"
        />
        <StatCard
          label="Convites emitidos"
          value={totalInvitations}
          hint={`${stats.activeInvitations} não utilizados · ${stats.cancelledInvitations} cancelados`}
          icon={Ticket}
          tone="gold"
        />
        <StatCard
          label="Entradas validadas"
          value={stats.usedInvitations}
          hint={`${stats.usedGuests} convidado(s) presentes`}
          icon={QrCode}
          tone="success"
        />
        <StatCard
          label="Taxa de utilização"
          value={`${stats.usageRate}%`}
          hint="Convites válidos já utilizados na entrada"
          icon={TrendingUp}
          tone="info"
        />
      </section>

      {/* Gráficos */}
      <section className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={Ticket}
            title="Estado dos convites emitidos"
            description="Distribuição de todos os convites emitidos, incluindo cancelados."
          />
          {totalInvitations === 0 ? (
            <EmptyState
              icon={PieChart}
              title="Ainda sem convites emitidos"
              description="Quando gerar convites para os convidados, a distribuição por estado aparecerá aqui."
              className="py-10"
            />
          ) : (
            <div className="px-5 py-5 sm:px-6">
              <DonutChart segments={invitationSegments} centerValue={String(totalInvitations)} centerLabel="Emitidos" />
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            icon={Users}
            title="Situação dos convidados"
            description="Onde se encontra cada convidado no processo de convite e entrada."
          />
          <div className="px-5 py-5 sm:px-6">
            <DonutChart segments={guestSegments} centerValue={String(stats.totalGuests)} centerLabel="Convidados" />
          </div>
        </Card>
      </section>

      {/* Por modelo */}
      <Card className="mt-4">
        <CardHeader
          icon={Palette}
          title="Utilização por modelo"
          description="Compare o desempenho dos modelos de convite usados nas emissões."
        />
        {byTemplate.length === 0 ? (
          <EmptyState
            icon={Palette}
            title="Sem dados por modelo"
            description="Ainda não existem convites emitidos com modelos de convite."
            className="py-10"
          />
        ) : (
          <>
            {/* Barras (gráfico) */}
            {templateChart.length > 0 ? (
              <div className="space-y-4 border-b border-line/70 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-gold" aria-hidden="true" /> Não utilizados
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-success" aria-hidden="true" /> Validados
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-danger/80" aria-hidden="true" /> Cancelados
                  </span>
                  <span className="ml-auto hidden sm:inline">Emitidos por modelo</span>
                </div>
                <ul className="space-y-3">
                  {templateChart.map((row) => {
                    const activePercent = (row.active / maxTemplateIssued) * 100
                    const usedPercent = (row.used / maxTemplateIssued) * 100
                    const cancelledPercent = (row.cancelled / maxTemplateIssued) * 100
                    return (
                      <li key={row.templateId}>
                        <div className="mb-1.5 flex items-center justify-between gap-3 text-[13px]">
                          <span className="truncate font-medium text-ink">{row.templateName}</span>
                          <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                            {row.issued} emitido(s) · {row.used} validado(s)
                          </span>
                        </div>
                        <div className="flex h-3 w-full overflow-hidden rounded-full bg-cream-dark" role="img" aria-label={`${row.templateName}: ${row.issued} emitidos, ${row.used} validados, ${row.active} não utilizados, ${row.cancelled} cancelados`}>
                          {row.used > 0 ? <div className="h-full bg-success" style={{ width: `${usedPercent}%` }} /> : null}
                          {row.active > 0 ? <div className="h-full bg-gold" style={{ width: `${activePercent}%` }} /> : null}
                          {row.cancelled > 0 ? <div className="h-full bg-danger/80" style={{ width: `${cancelledPercent}%` }} /> : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}

            {/* Tabela detalhada (tablet/desktop) */}
            <div className="hidden overflow-x-auto scroll-slim md:block">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line/70 bg-cream/45 text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                    <th className="px-5 py-3 font-medium">Modelo</th>
                    <th className="px-3 py-3 text-right font-medium">Emitidos</th>
                    <th className="px-3 py-3 text-right font-medium">Validados</th>
                    <th className="px-3 py-3 text-right font-medium">Não utilizados</th>
                    <th className="px-3 py-3 text-right font-medium">Cancelados</th>
                    <th className="px-5 py-3 font-medium">Taxa de utilização</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {byTemplate.map((row) => (
                    <tr key={row.templateId} className="transition hover:bg-cream/40">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-ink">{row.templateName}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-ink-muted">{row.templateId}</p>
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-ink">{row.issued}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums font-medium text-success">{row.used}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-gold-dark">{row.active}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-danger">{row.cancelled}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-cream-dark">
                            <div
                              className={cn(
                                'h-full rounded-full transition-[width] duration-500',
                                row.usageRate >= 75 ? 'bg-success' : row.usageRate >= 40 ? 'bg-gold' : 'bg-wine-light',
                              )}
                              style={{ width: `${Math.min(100, row.usageRate)}%` }}
                            />
                          </div>
                          <span className="w-12 text-right text-[13px] font-medium tabular-nums text-ink">{row.usageRate}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cartões (telemóvel) */}
            <ul className="divide-y divide-line/60 md:hidden">
              {byTemplate.map((row) => (
                <li key={row.templateId} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-ink">{row.templateName}</p>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-ink-muted">{row.templateId}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-cream px-2.5 py-1 text-[12px] font-medium tabular-nums text-ink">
                      {row.usageRate}%
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-cream-dark">
                    <div
                      className={cn(
                        'h-full rounded-full transition-[width] duration-500',
                        row.usageRate >= 75 ? 'bg-success' : row.usageRate >= 40 ? 'bg-gold' : 'bg-wine-light',
                      )}
                      style={{ width: `${Math.min(100, row.usageRate)}%` }}
                    />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-1.5 text-[12px] min-[380px]:grid-cols-4">
                    <div className="rounded-lg bg-cream/60 px-2 py-1.5">
                      <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Emitidos</dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-ink">{row.issued}</dd>
                    </div>
                    <div className="rounded-lg bg-success-50/70 px-2 py-1.5">
                      <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Validados</dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-success">{row.used}</dd>
                    </div>
                    <div className="rounded-lg bg-gold-50/70 px-2 py-1.5">
                      <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Não usados</dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-gold-dark">{row.active}</dd>
                    </div>
                    <div className="rounded-lg bg-danger-50/70 px-2 py-1.5">
                      <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Cancelados</dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-danger">{row.cancelled}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* Aviso de convidados sem convite */}
      {guestsWithoutInvitation > 0 ? (
        <Alert
          tone="warn"
          title={`${guestsWithoutInvitation} convidado(s) ainda sem convite`}
          className="mt-4"
          action={
            <Link
              to="/admin/convidados"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-warn/30 bg-white px-3 text-[13px] font-medium text-warn transition hover:border-warn/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-9"
            >
              Gerir convidados
            </Link>
          }
        >
          Estes convidados ainda não têm um convite válido (não utilizado) emitido. Gere os convites em falta para que
          todos possam ser validados na entrada.
        </Alert>
      ) : null}

      {/* Validações */}
      <Card className="mt-4">
        <CardHeader
          icon={CheckCircle2}
          title="Entradas validadas"
          description={
            validations.length > 0
              ? `${validations.length} convite(s) utilizado(s) na receção, do mais recente para o mais antigo.`
              : 'Registo de todas as validações de entrada efetuadas na receção.'
          }
          actions={validations.length > 0 ? <Badge tone="success" dot>{validations.length} validação(ões)</Badge> : undefined}
        />
        {validations.length === 0 ? (
          <EmptyState
            icon={QrCode}
            title="Ainda sem entradas validadas"
            description="Quando a receção validar convites na página de validação, cada entrada ficará registada aqui com a data, a hora e o operador."
            className="py-10"
            action={
              <Link
                to="/validar"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <QrCode className="h-[18px] w-[18px]" aria-hidden="true" />
                Abrir validação
              </Link>
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <div className="scroll-slim max-h-[520px] overflow-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-line/70 bg-cream text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                      <th className="px-5 py-3 font-medium">Convidado</th>
                      <th className="px-3 py-3 font-medium">Modelo</th>
                      <th className="px-3 py-3 font-medium">Validado em</th>
                      <th className="px-3 py-3 font-medium">Operador</th>
                      <th className="px-5 py-3 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {validations.map((invitation) => (
                      <tr key={invitation.id} className="transition hover:bg-cream/40">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-success-50 text-success">
                              <UserRound className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{invitation.guestName}</p>
                              <p className="mt-0.5 truncate font-mono text-[11px] text-ink-muted">{invitation.fileName}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge tone="gold">{invitation.templateName}</Badge>
                        </td>
                        <td className="px-3 py-3 text-[13px] text-ink-soft">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                            {formatDateTime(invitation.usedAt)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-[13px] text-ink-soft">{invitation.usedBy ?? '—'}</td>
                        <td className="px-5 py-3">
                          <Badge tone="success" dot>
                            Presente
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <ul className="divide-y divide-line/60 md:hidden">
              {validations.map((invitation) => (
                <li key={invitation.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-ink">{invitation.guestName}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{formatDateTimeShort(invitation.usedAt)}</p>
                    </div>
                    <Badge tone="success" dot>
                      Presente
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone="gold">{invitation.templateName}</Badge>
                    {invitation.usedBy ? <Badge tone="neutral">Operador: {invitation.usedBy}</Badge> : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <p className="mt-5 flex items-center justify-center gap-2 text-center text-xs text-ink-muted">
        {refreshing ? (
          <>
            <Spinner className="h-3.5 w-3.5" /> A atualizar indicadores...
          </>
        ) : (
          <>
            <Ban className="hidden h-3.5 w-3.5" aria-hidden="true" />
            Os dados refletem o estado atual do armazenamento local do evento.
          </>
        )}
      </p>
    </div>
  )
}
