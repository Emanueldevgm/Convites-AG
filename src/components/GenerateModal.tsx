import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock3, Loader2, PartyPopper, Ticket, XCircle } from 'lucide-react'
import type { GenerationJob } from '../../shared/types'
import { Alert, Badge, Button, Modal, ProgressBar } from './ui'
import { useToast } from './Toast'
import { apiGet, apiPost, errorMessage } from '../lib/api'

export interface GenerateRequest {
  guestIds: string[]
  guestNames: string[]
  key: string
}

interface GenerateModalProps {
  request: GenerateRequest | null
  onClose: () => void
  onFinished?: (job: GenerationJob) => void
}

/**
 * Janela de geração de convites em massa.
 * O trabalho decorre no servidor (não bloqueia a interface); esta janela acompanha o progresso.
 */
export default function GenerateModal({ request, onClose, onFinished }: GenerateModalProps) {
  const toast = useToast()
  const [job, setJob] = useState<GenerationJob | null>(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const finishedRef = useRef(false)
  const onFinishedRef = useRef(onFinished)
  onFinishedRef.current = onFinished

  const requestKey = request?.key ?? null

  // Arranque da tarefa
  useEffect(() => {
    if (!requestKey || !request) return
    let cancelled = false
    finishedRef.current = false
    setJob(null)
    setError(null)
    setStarting(true)

    apiPost<{ job: GenerationJob }>('/api/invitations/generate', { guestIds: request.guestIds })
      .then(({ job: created }) => {
        if (cancelled) return
        setJob(created)
      })
      .catch((err) => {
        if (cancelled) return
        setError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setStarting(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  // Acompanhamento do progresso
  useEffect(() => {
    if (!request || !job || job.status !== 'running') return
    let cancelled = false
    const jobId = job.id
    const timer = window.setInterval(async () => {
      try {
        const { job: updated } = await apiGet<{ job: GenerationJob }>(`/api/invitations/jobs/${jobId}`)
        if (cancelled) return
        setJob(updated)
      } catch (err) {
        if (cancelled) return
        window.clearInterval(timer)
        setJob((current) => (current ? { ...current, status: 'failed' } : current))
        setError(errorMessage(err))
      }
    }, 600)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [request, job])

  // Conclusão
  useEffect(() => {
    if (!request || !job || job.status === 'running') return
    if (finishedRef.current) return
    finishedRef.current = true
    onFinishedRef.current?.(job)
    if (job.status === 'completed') {
      if (job.failed > 0) {
        toast.info(
          'Geração concluída com avisos',
          `${job.succeeded} convite(s) gerado(s) e ${job.failed} não foi possível gerar.`,
        )
      } else {
        toast.success('Convites gerados', `${job.succeeded} convite(s) pronto(s) a descarregar.`)
      }
    } else {
      toast.error('A geração falhou', job.errors[0]?.message ?? 'Tente novamente.')
    }
  }, [job, request, toast])

  const progress = job && job.total > 0 ? (job.done / job.total) * 100 : 0
  const running = starting || job?.status === 'running'
  const total = job?.total ?? request?.guestIds.length ?? 0

  return (
    <Modal
      open={Boolean(request)}
      onClose={onClose}
      title="Gerar convites personalizados"
      description="Cada convite é renderizado em PNG 4K com o nome do convidado e um código QR único."
      icon={Ticket}
      size="md"
      closeOnBackdrop={!running}
      footer={
        running ? (
          <Button variant="outline" onClick={onClose}>
            Continuar em segundo plano
          </Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Fechar
            </Button>
            <Link
              to="/admin/convites"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-wine px-4 text-sm font-medium text-white shadow-sm transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:h-10"
            >
              <Ticket className="h-[18px] w-[18px]" aria-hidden="true" />
              Ver convites
            </Link>
          </>
        )
      }
    >
      <div className="space-y-4">
        {error && !job ? (
          <Alert tone="danger" title="Não foi possível iniciar a geração">
            {error}
          </Alert>
        ) : null}

        {request ? (
          <div className="rounded-xl border border-line/80 bg-cream/60 px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
              {request.guestIds.length === 1 ? 'Convidado' : `${request.guestIds.length} convidados selecionados`}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink">
              {request.guestNames.length <= 3
                ? request.guestNames.join(' · ')
                : `${request.guestNames.slice(0, 3).join(' · ')} e mais ${request.guestNames.length - 3}`}
            </p>
          </div>
        ) : null}

        {starting && !job ? (
          <div className="flex items-center gap-3 rounded-xl border border-line/80 bg-white px-4 py-4">
            <Loader2 className="h-5 w-5 animate-spin text-wine" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-ink">A preparar a geração...</p>
              <p className="text-xs text-ink-muted">A tarefa vai decorrer no servidor.</p>
            </div>
          </div>
        ) : null}

        {job ? (
          <>
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  {job.status === 'running' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-wine" aria-hidden="true" />
                      A gerar convites...
                    </>
                  ) : job.status === 'completed' ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                      Geração concluída
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 text-danger" aria-hidden="true" />
                      Geração interrompida
                    </>
                  )}
                </span>
                <span className="tabular-nums text-ink-muted">
                  {job.done} / {job.total}
                </span>
              </div>
              <ProgressBar value={progress} />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-line/80 bg-white px-3 py-2.5 text-center">
                <p className="font-display text-2xl font-semibold leading-none text-ink">{job.total}</p>
                <p className="mt-1 text-[11px] text-ink-muted">Total</p>
              </div>
              <div className="rounded-xl border border-success-100 bg-success-50 px-3 py-2.5 text-center">
                <p className="font-display text-2xl font-semibold leading-none text-success">{job.succeeded}</p>
                <p className="mt-1 text-[11px] text-success">Gerados</p>
              </div>
              <div
                className={
                  job.failed > 0
                    ? 'rounded-xl border border-danger-100 bg-danger-50 px-3 py-2.5 text-center'
                    : 'rounded-xl border border-line/80 bg-white px-3 py-2.5 text-center'
                }
              >
                <p className={`font-display text-2xl font-semibold leading-none ${job.failed > 0 ? 'text-danger' : 'text-ink'}`}>
                  {job.failed}
                </p>
                <p className={`mt-1 text-[11px] ${job.failed > 0 ? 'text-danger' : 'text-ink-muted'}`}>Falhas</p>
              </div>
            </div>

            {running ? (
              <p className="flex items-start gap-2 rounded-xl bg-cream/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
                <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-dark" aria-hidden="true" />
                Pode fechar esta janela e continuar a navegar: a geração prossegue no servidor. Os convites ficam
                disponíveis na página “Convites” assim que estiverem prontos.
              </p>
            ) : null}

            {job.status === 'completed' && job.failed === 0 && job.total > 0 ? (
              <Alert tone="success" title="Todos os convites foram gerados">
                <span className="inline-flex items-center gap-1.5">
                  <PartyPopper className="h-4 w-4" aria-hidden="true" />
                  {job.succeeded} ficheiro(s) PNG pronto(s). Descarregue-os individualmente ou em ZIP na página de convites.
                </span>
              </Alert>
            ) : null}

            {error && job ? (
              <Alert tone="warn" title="Aviso de acompanhamento">
                {error}
              </Alert>
            ) : null}

            {job.errors.length > 0 ? (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-danger">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Ocorrências ({job.errors.length})
                </p>
                <ul className="scroll-slim max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-danger-100 bg-danger-50/60 p-2.5">
                  {job.errors.map((item, index) => (
                    <li key={`${item.guestId}-${index}`} className="rounded-lg bg-white/80 px-3 py-2 text-xs leading-relaxed text-ink-soft">
                      <span className="font-medium text-ink">{item.guestName || 'Tarefa'}:</span> {item.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}

        {!job && !starting && error ? (
          <div className="flex justify-end">
            <Badge tone="danger">Tarefa não iniciada</Badge>
          </div>
        ) : null}
        {total === 0 ? <p className="text-sm text-ink-muted">Nenhum convidado selecionado.</p> : null}
      </div>
    </Modal>
  )
}
