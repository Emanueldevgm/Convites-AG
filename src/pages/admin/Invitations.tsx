import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Ban,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileDown,
  FileImage,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Ticket,
  UserRound,
  X,
} from 'lucide-react'
import type { Invitation, InvitationStatus } from '../../../shared/types'
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  InvitationStatusBadge,
  Modal,
  PageHeader,
  Select,
  Spinner,
  cn,
} from '../../components/ui'
import { useToast } from '../../components/Toast'
import {
  apiGet,
  apiObjectUrl,
  apiPost,
  downloadFromApi,
  downloadPostFromApi,
  errorMessage,
} from '../../lib/api'
import { copyToClipboard, formatDateTime, formatDateTimeShort } from '../../lib/format'

type StatusFilter = 'all' | InvitationStatus

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Não utilizados' },
  { value: 'used', label: 'Validados' },
  { value: 'cancelled', label: 'Cancelados' },
]

/* ------------------------------------------------------------------ */
/* Pré-visualização                                                    */
/* ------------------------------------------------------------------ */

function InvitationPreviewModal({
  invitation,
  onClose,
  onDownload,
  onCopyLink,
  downloading,
}: {
  invitation: Invitation | null
  onClose: () => void
  onDownload: (invitation: Invitation) => void
  onCopyLink: (invitation: Invitation) => void
  downloading: boolean
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)

  const revoke = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!invitation) {
      revoke()
      setImageUrl(null)
      setError(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setImageUrl(null)
    apiObjectUrl(`/api/invitations/${invitation.id}/image`)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        revoke()
        urlRef.current = url
        setImageUrl(url)
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [invitation, revoke])

  useEffect(() => () => revoke(), [revoke])

  return (
    <Modal
      open={invitation !== null}
      onClose={onClose}
      title={invitation ? `Convite de ${invitation.guestName}` : 'Pré-visualização do convite'}
      description="Imagem PNG 4K final, pronta a enviar ao convidado. Contém o nome e o código QR exclusivo."
      icon={Eye}
      size="xl"
      footer={
        invitation ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Fechar
            </Button>
            <Button variant="outline" icon={Link2} onClick={() => onCopyLink(invitation)}>
              Copiar link de validação
            </Button>
            <Button icon={Download} loading={downloading} onClick={() => onDownload(invitation)}>
              Descarregar PNG
            </Button>
          </>
        ) : null
      }
    >
      {invitation ? (
        <div className="grid gap-6 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <div className="relative mx-auto w-full max-w-[320px]">
            <div className="overflow-hidden rounded-2xl border border-line/80 bg-cream/70 p-2.5 shadow-card">
              <div className="flex min-h-[360px] items-center justify-center overflow-hidden rounded-xl bg-white">
                {loading ? (
                  <div className="flex flex-col items-center gap-3 py-16 text-center">
                    <Spinner className="h-6 w-6 text-wine" />
                    <p className="text-xs text-ink-muted">A carregar imagem...</p>
                  </div>
                ) : error ? (
                  <Alert tone="danger" title="Imagem indisponível" className="m-3 text-left">
                    {error}
                  </Alert>
                ) : imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={`Convite individual de ${invitation.guestName}`}
                    className="block h-auto w-full"
                  />
                ) : null}
              </div>
            </div>
            <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-ink-muted">
              <FileImage className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {invitation.fileName}
            </p>
          </div>

          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <InvitationStatusBadge status={invitation.status} />
              <Badge tone="gold">{invitation.templateName}</Badge>
            </div>

            <dl className="grid gap-3 rounded-2xl border border-line/80 bg-cream/50 p-4 text-[13px]">
              <div className="flex items-start gap-3">
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="label-caps">Convidado</dt>
                  <dd className="mt-0.5 break-words font-medium text-ink">{invitation.guestName}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="label-caps">Gerado em</dt>
                  <dd className="mt-0.5 text-ink-soft">{formatDateTime(invitation.createdAt)}</dd>
                </div>
              </div>
              {invitation.status === 'used' ? (
                <div className="flex items-start gap-3">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="label-caps">Validado em</dt>
                    <dd className="mt-0.5 text-ink-soft">
                      {formatDateTime(invitation.usedAt)}
                      {invitation.usedBy ? ` · por ${invitation.usedBy}` : ''}
                    </dd>
                  </div>
                </div>
              ) : null}
              {invitation.status === 'cancelled' ? (
                <div className="flex items-start gap-3">
                  <Ban className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="label-caps">Cancelado em</dt>
                    <dd className="mt-0.5 text-ink-soft">{formatDateTime(invitation.cancelledAt)}</dd>
                  </div>
                </div>
              ) : null}
              <div className="flex items-start gap-3">
                <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="label-caps">Link codificado no QR Code</dt>
                  <dd className="mt-1 flex items-center gap-2">
                    <Input
                      readOnly
                      value={invitation.qrUrl}
                      className="h-11 bg-white font-mono text-[12px] sm:h-9"
                      aria-label="Link de validação"
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      icon={Link2}
                      onClick={() => onCopyLink(invitation)}
                      aria-label="Copiar link de validação"
                      title="Copiar link de validação"
                    />
                  </dd>
                </div>
              </div>
            </dl>

            {invitation.status === 'cancelled' ? (
              <Alert tone="warn" title="Este convite está cancelado">
                O QR Code já não é aceite na entrada. Para emitir um novo convite para este convidado, utilize a página{' '}
                <Link to="/admin/convidados" className="font-medium text-wine underline underline-offset-2" onClick={onClose}>
                  Convidados
                </Link>
                .
              </Alert>
            ) : invitation.status === 'used' ? (
              <Alert tone="success" title="Entrada já validada">
                Este convite já foi utilizado. Uma nova leitura do mesmo QR Code resultará em “já utilizado”.
              </Alert>
            ) : (
              <Alert tone="info" title="Convite válido e ainda não utilizado">
                Pode enviar a imagem ao convidado (WhatsApp, email ou impressão). O QR Code só deve ser lido na receção do
                evento.
              </Alert>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function Invitations() {
  const toast = useToast()
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [preview, setPreview] = useState<Invitation | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [zipping, setZipping] = useState<'all' | 'selected' | null>(null)
  const [exporting, setExporting] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<Invitation | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const selectAllRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const response = await apiGet<{ invitations: Invitation[] }>('/api/invitations')
      setInvitations(response.invitations)
      setSelected((current) => {
        if (current.size === 0) return current
        const ids = new Set(response.invitations.map((inv) => inv.id))
        const next = new Set([...current].filter((id) => ids.has(id)))
        return next.size === current.size ? current : next
      })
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

  // O convite em pré-visualização deve refletir alterações (ex.: cancelamento)
  useEffect(() => {
    if (!preview) return
    const updated = invitations.find((inv) => inv.id === preview.id)
    if (updated && updated !== preview) setPreview(updated)
  }, [invitations, preview])

  const counts = useMemo(() => {
    const active = invitations.filter((inv) => inv.status === 'active').length
    const used = invitations.filter((inv) => inv.status === 'used').length
    const cancelled = invitations.filter((inv) => inv.status === 'cancelled').length
    return { all: invitations.length, active, used, cancelled }
  }, [invitations])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return invitations.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false
      if (!term) return true
      return (
        inv.guestName.toLowerCase().includes(term) ||
        inv.templateName.toLowerCase().includes(term) ||
        inv.fileName.toLowerCase().includes(term) ||
        inv.token.toLowerCase().includes(term)
      )
    })
  }, [invitations, statusFilter, search])

  const allFilteredSelected = filtered.length > 0 && filtered.every((inv) => selected.has(inv.id))
  const someFilteredSelected = filtered.some((inv) => selected.has(inv.id)) && !allFilteredSelected

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someFilteredSelected
  }, [someFilteredSelected])

  const toggleSelectAll = () => {
    setSelected((current) => {
      const next = new Set(current)
      if (allFilteredSelected) for (const inv of filtered) next.delete(inv.id)
      else for (const inv of filtered) next.add(inv.id)
      return next
    })
  }

  const toggleOne = (id: string) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const copyLink = async (invitation: Invitation) => {
    const ok = await copyToClipboard(invitation.qrUrl)
    if (ok) {
      toast.success(
        'Link copiado',
        invitation.status === 'active'
          ? 'Link de validação copiado para a área de transferência.'
          : 'Link copiado. Atenção: este convite não está válido para entrada.',
      )
    } else {
      toast.error('Não foi possível copiar', 'Selecione o link no campo e copie-o manualmente.')
    }
  }

  const downloadOne = async (invitation: Invitation) => {
    setDownloadingId(invitation.id)
    try {
      await downloadFromApi(`/api/invitations/${invitation.id}/download`, invitation.fileName)
      toast.success('Convite descarregado', invitation.fileName)
    } catch (err) {
      toast.error('Não foi possível descarregar o convite', errorMessage(err))
    } finally {
      setDownloadingId(null)
    }
  }

  const downloadZip = async (mode: 'all' | 'selected') => {
    const ids = mode === 'selected' ? [...selected] : []
    if (mode === 'selected' && ids.length === 0) return
    setZipping(mode)
    try {
      await downloadPostFromApi(
        '/api/invitations/download-zip',
        mode === 'selected' ? { ids } : {},
        mode === 'selected' ? `convites_selecionados_${ids.length}.zip` : 'convites.zip',
      )
      toast.success(
        'ZIP descarregado',
        mode === 'selected'
          ? `${ids.length} convite(s) selecionado(s) incluído(s) no arquivo.`
          : 'Todos os convites disponíveis foram incluídos no arquivo.',
      )
    } catch (err) {
      toast.error('Não foi possível criar o ZIP', errorMessage(err))
    } finally {
      setZipping(null)
    }
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      await downloadFromApi('/api/invitations/export.csv', 'convites.csv')
      toast.success('Exportação concluída', 'O ficheiro convites.csv foi descarregado.')
    } catch (err) {
      toast.error('Não foi possível exportar', errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const confirmCancel = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    setCancelError(null)
    try {
      const response = await apiPost<{ invitation: Invitation }>(`/api/invitations/${cancelTarget.id}/cancel`)
      setInvitations((current) =>
        current.map((inv) => (inv.id === response.invitation.id ? response.invitation : inv)),
      )
      toast.success(
        'Convite cancelado',
        `O convite de “${cancelTarget.guestName}” deixou de ser válido. Já pode gerar um novo convite para este convidado.`,
      )
      setCancelTarget(null)
    } catch (err) {
      setCancelError(errorMessage(err))
    } finally {
      setCancelling(false)
    }
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
  }

  const statusLabel = (value: StatusFilter) => {
    const tab = STATUS_TABS.find((item) => item.value === value)
    return tab?.label ?? 'Todos'
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Emissão e entrega"
        title="Convites"
        subtitle="Consulte, pré-visualize e descarregue os convites individuais com QR Code, cancele convites ou exporte os ficheiros em ZIP."
        actions={
          <>
            <Button variant="outline" icon={FileDown} loading={exporting} onClick={() => void exportCsv()} disabled={invitations.length === 0}>
              Exportar CSV
            </Button>
            <Button
              variant="outline"
              icon={FileArchive}
              loading={zipping === 'all'}
              disabled={invitations.length === 0 || zipping !== null}
              onClick={() => void downloadZip('all')}
            >
              ZIP de todos
            </Button>
            <Link
              to="/admin/convidados"
              className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-wine px-4 text-sm font-medium text-white shadow-sm transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
              Gerar convites
            </Link>
          </>
        }
      />

      <Card>
        {/* Ferramentas */}
        <div className="space-y-3 border-b border-line/70 p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Pesquisar por convidado, modelo, ficheiro ou código..."
                className="pl-10 pr-10"
                aria-label="Pesquisar convites"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-cream hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  aria-label="Limpar pesquisa"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 md:w-48 md:flex-none">
                <Select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  aria-label="Filtrar por estado do convite"
                >
                  {STATUS_TABS.map((tab) => (
                    <option key={tab.value} value={tab.value}>
                      {tab.label} ({counts[tab.value]})
                    </option>
                  ))}
                </Select>
              </div>
              <Button variant="outline" size="icon" onClick={() => void load(true)} aria-label="Atualizar lista" title="Atualizar lista">
                {refreshing ? <Spinner className="h-4 w-4 text-wine" /> : <RefreshCw className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtrar por estado">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold',
                    active
                      ? 'border-wine bg-wine text-white shadow-sm'
                      : 'border-line bg-white text-ink-soft hover:border-gold/70 hover:text-wine',
                  )}
                >
                  {tab.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[11px] tabular-nums leading-none',
                      active ? 'bg-white/15 text-white' : 'bg-cream text-ink-muted',
                    )}
                  >
                    {counts[tab.value]}
                  </span>
                </button>
              )
            })}
            <span className="ml-auto text-xs text-ink-muted">
              {filtered.length} de {invitations.length} convite(s)
            </span>
          </div>
        </div>

        {/* Barra de seleção */}
        {selected.size > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-wine-100 bg-wine-50/70 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone="wine" dot>
                {selected.size} selecionado(s)
              </Badge>
              <span className="text-xs text-ink-muted">Pode descarregar apenas os convites selecionados num ficheiro ZIP.</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setSelected((current) => {
                    const next = new Set(current)
                    for (const inv of filtered) next.delete(inv.id)
                    return next
                  })
                }
              >
                Limpar seleção
              </Button>
              <Button
                variant="gold"
                size="sm"
                icon={FileArchive}
                loading={zipping === 'selected'}
                disabled={zipping !== null}
                onClick={() => void downloadZip('selected')}
              >
                Descarregar ZIP ({selected.size})
              </Button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl bg-cream/80" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Não foi possível carregar os convites"
            description={error}
            action={
              <Button icon={RefreshCw} onClick={() => void load()}>
                Tentar novamente
              </Button>
            }
          />
        ) : invitations.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title="Ainda não foram gerados convites"
            description="Adicione convidados e gere convites individuais com QR Code. Cada convite fica disponível aqui em PNG para descarregar individualmente ou em ZIP."
            action={
              <Link
                to="/admin/convidados"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-wine px-4 text-sm font-medium text-white shadow-sm transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
                Ir para Convidados
              </Link>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhum convite encontrado"
            description={`Não existem convites que correspondam aos filtros atuais (estado: ${statusLabel(statusFilter)}).`}
            action={
              <Button variant="outline" icon={X} onClick={clearFilters}>
                Limpar filtros
              </Button>
            }
          />
        ) : (
          <>
            {/* Tabela (tablet/desktop) */}
            <div className="hidden md:block">
              <div className="scroll-slim overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line/70 bg-cream/45 text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                      <th className="w-12 px-4 py-3 font-medium">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          className="h-4 w-4 rounded border-line"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAll}
                          disabled={filtered.length === 0}
                          aria-label="Selecionar todos os convites visíveis"
                          title="Selecionar todos os visíveis"
                        />
                      </th>
                      <th className="px-2 py-3 font-medium">Convidado</th>
                      <th className="px-3 py-3 font-medium">Modelo</th>
                      <th className="px-3 py-3 font-medium">Emitido em</th>
                      <th className="px-3 py-3 font-medium">Estado</th>
                      <th className="px-4 py-3 text-right font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {filtered.map((invitation) => {
                      const isSelected = selected.has(invitation.id)
                      const downloading = downloadingId === invitation.id
                      return (
                        <tr key={invitation.id} className={isSelected ? 'bg-gold-50/50' : 'transition hover:bg-cream/40'}>
                          <td className="px-4 py-3 align-middle">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-line"
                              checked={isSelected}
                              onChange={() => toggleOne(invitation.id)}
                              aria-label={`Selecionar convite de ${invitation.guestName}`}
                            />
                          </td>
                          <td className="px-2 py-3 align-middle">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setPreview(invitation)}
                                className="group relative h-14 w-10 shrink-0 overflow-hidden rounded-md border border-line bg-cream/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                                aria-label={`Pré-visualizar convite de ${invitation.guestName}`}
                                title="Pré-visualizar convite"
                              >
                                <span className="flex h-full w-full items-center justify-center text-gold-dark transition group-hover:scale-110">
                                  <FileImage className="h-4 w-4" aria-hidden="true" />
                                </span>
                              </button>
                              <div className="min-w-0 max-w-[260px]">
                                <button
                                  type="button"
                                  onClick={() => setPreview(invitation)}
                                  className="block max-w-full truncate text-left font-medium text-ink underline-offset-2 hover:text-wine hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                                  title={`Pré-visualizar convite de ${invitation.guestName}`}
                                >
                                  {invitation.guestName}
                                </button>
                                <p className="mt-0.5 truncate text-[11px] text-ink-muted" title={invitation.fileName}>
                                  {invitation.fileName}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 align-middle">
                            <Badge tone="gold">{invitation.templateName}</Badge>
                          </td>
                          <td className="px-3 py-3 align-middle text-[13px] text-ink-soft">
                            <span className="block">{formatDateTimeShort(invitation.createdAt)}</span>
                            {invitation.status === 'used' && invitation.usedAt ? (
                              <span className="mt-0.5 block text-[11px] text-success">
                                Validado {formatDateTimeShort(invitation.usedAt)}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-3 align-middle">
                            <InvitationStatusBadge status={invitation.status} />
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                icon={Eye}
                                onClick={() => setPreview(invitation)}
                                title="Pré-visualizar"
                                aria-label={`Pré-visualizar convite de ${invitation.guestName}`}
                              />
                              <Button
                                variant="ghost"
                                size="icon"
                                icon={Download}
                                loading={downloading}
                                onClick={() => void downloadOne(invitation)}
                                title="Descarregar PNG"
                                aria-label={`Descarregar convite de ${invitation.guestName}`}
                              />
                              <Button
                                variant="ghost"
                                size="icon"
                                icon={Link2}
                                onClick={() => void copyLink(invitation)}
                                title="Copiar link de validação"
                                aria-label={`Copiar link de validação de ${invitation.guestName}`}
                              />
                              {invitation.status === 'active' ? (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  icon={Ban}
                                  className="text-danger/80 hover:bg-danger-50 hover:text-danger"
                                  onClick={() => {
                                    setCancelError(null)
                                    setCancelTarget(invitation)
                                  }}
                                  title="Cancelar convite"
                                  aria-label={`Cancelar convite de ${invitation.guestName}`}
                                />
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Cartões (telemóvel) */}
            <ul className="divide-y divide-line/60 md:hidden">
              {filtered.map((invitation) => {
                const isSelected = selected.has(invitation.id)
                const downloading = downloadingId === invitation.id
                return (
                  <li key={invitation.id} className={isSelected ? 'bg-gold-50/50 px-4 py-4' : 'px-4 py-4'}>
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 shrink-0 rounded border-line"
                        checked={isSelected}
                        onChange={() => toggleOne(invitation.id)}
                        aria-label={`Selecionar convite de ${invitation.guestName}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="break-words font-medium leading-snug text-ink">{invitation.guestName}</p>
                            <p className="mt-0.5 truncate text-[11px] text-ink-muted">{invitation.fileName}</p>
                          </div>
                          <InvitationStatusBadge status={invitation.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge tone="gold">{invitation.templateName}</Badge>
                          <span className="text-[11px] text-ink-muted">{formatDateTimeShort(invitation.createdAt)}</span>
                        </div>
                        {invitation.status === 'used' && invitation.usedAt ? (
                          <p className="mt-1.5 text-[11px] text-success">
                            Validado em {formatDateTimeShort(invitation.usedAt)}
                            {invitation.usedBy ? ` por ${invitation.usedBy}` : ''}
                          </p>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <Button variant="outline" size="sm" icon={Eye} onClick={() => setPreview(invitation)}>
                            Pré-visualizar
                          </Button>
                          <Button
                            variant="subtle"
                            size="sm"
                            icon={Download}
                            loading={downloading}
                            onClick={() => void downloadOne(invitation)}
                          >
                            PNG
                          </Button>
                          <Button variant="outline" size="sm" icon={Link2} onClick={() => void copyLink(invitation)}>
                            Copiar link
                          </Button>
                          {invitation.status === 'active' ? (
                            <Button
                              variant="dangerOutline"
                              size="sm"
                              icon={Ban}
                              onClick={() => {
                                setCancelError(null)
                                setCancelTarget(invitation)
                              }}
                            >
                              Cancelar
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Card>

      <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-line/80 bg-white/70 px-4 py-3.5 text-[13px] leading-relaxed text-ink-muted">
        <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
        <p>
          Os convites são guardados em <code className="rounded bg-cream px-1.5 py-0.5 text-[11.5px]">storage/generated/</code>{' '}
          e só podem ser vistos ou descarregados com sessão iniciada. A validação na entrada é feita na página{' '}
          <Link to="/validar" className="font-medium text-wine underline underline-offset-2 hover:underline">
            Validar convites
          </Link>
          , protegida por início de sessão.
        </p>
      </div>

      <InvitationPreviewModal
        invitation={preview}
        onClose={() => setPreview(null)}
        onDownload={(invitation) => void downloadOne(invitation)}
        onCopyLink={(invitation) => void copyLink(invitation)}
        downloading={preview ? downloadingId === preview.id : false}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancelar convite"
        description={
          cancelTarget
            ? `Tem a certeza de que pretende cancelar o convite de “${cancelTarget.guestName}”? O QR Code deixa de ser aceite na entrada e o convidado passa a constar como cancelado. Poderá gerar um novo convite mais tarde.`
            : undefined
        }
        confirmLabel="Cancelar convite"
        cancelLabel="Manter convite"
        loading={cancelling}
        onConfirm={() => void confirmCancel()}
        onClose={() => {
          if (!cancelling) {
            setCancelTarget(null)
            setCancelError(null)
          }
        }}
      >
        {cancelError ? (
          <Alert tone="danger" title="Não foi possível cancelar">
            {cancelError}
          </Alert>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
