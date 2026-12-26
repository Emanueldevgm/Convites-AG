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
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Pencil,
  RefreshCw,
  Search,
  Ticket,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { GuestRow, GuestStatus, ImportPreview, ImportRow } from '../../../shared/types'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  GuestStatusBadge,
  Input,
  InvitationStatusBadge,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
} from '../../components/ui'
import GenerateModal, { type GenerateRequest } from '../../components/GenerateModal'
import { useToast } from '../../components/Toast'
import { apiDelete, apiGet, apiPost, apiPut, downloadFromApi, errorMessage } from '../../lib/api'
import { formatDateTimeShort, initials } from '../../lib/format'

/* ------------------------------------------------------------------ */
/* Modal: adicionar / editar convidado                                  */
/* ------------------------------------------------------------------ */

function GuestFormModal({
  open,
  mode,
  guest,
  onClose,
  onSaved,
}: {
  open: boolean
  mode: 'add' | 'edit'
  guest: GuestRow | null
  onClose: () => void
  onSaved: (guest: GuestRow) => void
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [table, setTable] = useState('')
  const [note, setNote] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(guest?.name ?? '')
    setPhone(guest?.phone ?? '')
    setTable(guest?.table ?? '')
    setNote(guest?.note ?? '')
    setNameError(null)
    setFormError(null)
    setSaving(false)
  }, [open, guest, mode])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    const cleanName = name.replace(/\s+/g, ' ').trim()
    if (cleanName.length < 2) {
      setNameError('Indique o nome completo do convidado (mínimo 2 caracteres).')
      return
    }
    if (!/[A-Za-zÀ-ÿ]/.test(cleanName)) {
      setNameError('O nome deve conter letras.')
      return
    }
    setNameError(null)
    setSaving(true)
    try {
      const payload = { name: cleanName, phone: phone.trim(), table: table.trim(), note: note.trim() }
      const response =
        mode === 'edit' && guest
          ? await apiPut<{ guest: GuestRow }>(`/api/guests/${guest.id}`, payload)
          : await apiPost<{ guest: GuestRow }>('/api/guests', payload)
      toast.success(
        mode === 'edit' ? 'Convidado atualizado' : 'Convidado adicionado',
        `“${response.guest.name}” foi guardado com sucesso.`,
      )
      onSaved(response.guest)
      onClose()
    } catch (err) {
      const message = errorMessage(err)
      if ((err as { code?: string })?.code === 'duplicate_guest') setNameError(message)
      else setFormError(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'edit' ? 'Editar convidado' : 'Adicionar convidado'}
      description={
        mode === 'edit'
          ? 'As alterações ao nome são refletidas nos convites existentes desde que estes sejam novamente gerados.'
          : 'O convidado fica disponível para receber um convite individual com QR Code.'
      }
      icon={mode === 'edit' ? Pencil : UserPlus}
      size="md"
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="guest-form" loading={saving} icon={mode === 'edit' ? Pencil : UserPlus}>
            {mode === 'edit' ? 'Guardar alterações' : 'Adicionar convidado'}
          </Button>
        </>
      }
    >
      <form id="guest-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? (
          <Alert tone="danger" title="Não foi possível guardar">
            {formError}
          </Alert>
        ) : null}
        <Field label="Nome completo" htmlFor="guest-name" required error={nameError}>
          <Input
            id="guest-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setNameError(null)
            }}
            maxLength={160}
            autoFocus
            invalid={Boolean(nameError)}
            placeholder="Ex.: Maria dos Santos"
            autoComplete="off"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone / WhatsApp" htmlFor="guest-phone" optional hint="Guardado apenas para contacto interno.">
            <Input
              id="guest-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={40}
              placeholder="+244 9XX XXX XXX"
              inputMode="tel"
              autoComplete="off"
            />
          </Field>
          <Field label="Mesa" htmlFor="guest-table" optional hint="Aparece no convite (ex.: 12).">
            <Input
              id="guest-table"
              value={table}
              onChange={(e) => setTable(e.target.value)}
              maxLength={60}
              placeholder="Ex.: 12"
              autoComplete="off"
            />
          </Field>
        </div>
        <Field label="Observação" htmlFor="guest-note" optional hint="Nota interna (máx. 400 caracteres) — não aparece no convite.">
          <Textarea
            id="guest-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={400}
            placeholder="Ex.: familiar do noivo, confirmou presença por telefone."
          />
        </Field>
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Modal: importação CSV                                                */
/* ------------------------------------------------------------------ */

interface EditableRow extends ImportRow {
  key: number
  include: boolean
}

interface ImportResult {
  added: number
  skipped: number
  errors: Array<{ rowNumber: number; name: string; reason: string }>
}

function ImportModal({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const toast = useToast()
  const [step, setStep] = useState<'upload' | 'preview' | 'done'>('upload')
  const [csvText, setCsvText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [rows, setRows] = useState<EditableRow[]>([])
  const [analyzing, setAnalyzing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [downloadingTemplate, setDownloadingTemplate] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setStep('upload')
    setCsvText('')
    setFileName(null)
    setPreview(null)
    setRows([])
    setAnalyzing(false)
    setConfirming(false)
    setError(null)
    setResult(null)
    setDragging(false)
  }, [open])

  const readFile = async (file: File) => {
    setError(null)
    if (file.size > 4 * 1024 * 1024) {
      setError('O ficheiro excede 4 MB. Divida-o em partes mais pequenas.')
      return
    }
    try {
      const text = await file.text()
      setCsvText(text)
      setFileName(file.name)
    } catch {
      setError('Não foi possível ler o ficheiro selecionado.')
    }
  }

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void readFile(file)
    event.target.value = ''
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void readFile(file)
  }

  const downloadTemplate = async () => {
    setDownloadingTemplate(true)
    try {
      await downloadFromApi('/api/guests/template.csv', 'modelo-convidados.csv')
      toast.success('Modelo CSV descarregado', 'Preencha as colunas nome; telefone; mesa; observacao.')
    } catch (err) {
      toast.error('Não foi possível descarregar o modelo', errorMessage(err))
    } finally {
      setDownloadingTemplate(false)
    }
  }

  const analyze = async () => {
    setError(null)
    if (!csvText.trim()) {
      setError('Carregue um ficheiro CSV ou cole o conteúdo na caixa de texto.')
      return
    }
    setAnalyzing(true)
    try {
      const response = await apiPost<{ preview: ImportPreview }>('/api/guests/import/preview', { csv: csvText })
      const data = response.preview
      setPreview(data)
      setRows(
        data.rows.map((row, index) => ({
          ...row,
          key: index,
          include: row.valid && !row.duplicateExisting && !row.duplicateInFile,
        })),
      )
      setStep('preview')
      if (data.rows.length === 0) setError('O ficheiro não contém linhas de convidados.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setAnalyzing(false)
    }
  }

  const updateRow = (key: number, patch: Partial<EditableRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const includedRows = useMemo(() => rows.filter((row) => row.include), [rows])
  const selectableRows = useMemo(
    () => rows.filter((row) => row.name.trim().length >= 2 && !row.duplicateExisting && !row.duplicateInFile),
    [rows],
  )
  const allSelectableIncluded = selectableRows.length > 0 && selectableRows.every((row) => row.include)

  const toggleAll = () => {
    const keys = new Set(selectableRows.map((row) => row.key))
    setRows((current) => current.map((row) => (keys.has(row.key) ? { ...row, include: !allSelectableIncluded } : row)))
  }

  const confirmImport = async () => {
    setError(null)
    if (includedRows.length === 0) {
      setError('Selecione pelo menos um convidado válido para importar.')
      return
    }
    const invalidIncluded = includedRows.find((row) => row.name.trim().length < 2 || !/[A-Za-zÀ-ÿ]/.test(row.name))
    if (invalidIncluded) {
      setError(`A linha ${invalidIncluded.rowNumber} tem um nome inválido. Corrija-a ou desmarque-a.`)
      return
    }
    setConfirming(true)
    try {
      const response = await apiPost<{ result: ImportResult }>('/api/guests/import/confirm', {
        rows: includedRows.map((row) => ({
          name: row.name,
          phone: row.phone,
          table: row.table,
          note: row.note,
        })),
      })
      setResult(response.result)
      setStep('done')
      onImported()
      if (response.result.added > 0) {
        toast.success('Importação concluída', `${response.result.added} convidado(s) adicionado(s).`)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setConfirming(false)
    }
  }

  const duplicateCount = preview ? preview.duplicateRows : 0
  const invalidCount = preview ? preview.invalidRows : 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar convidados a partir de CSV"
      description="Analise o ficheiro antes de confirmar. Nomes repetidos ou já existentes são ignorados automaticamente."
      icon={Upload}
      size={step === 'preview' ? 'full' : 'lg'}
      closeOnBackdrop={!confirming && !analyzing}
      footer={
        step === 'upload' ? (
          <>
            <Button variant="outline" onClick={onClose} disabled={analyzing}>
              Cancelar
            </Button>
            <Button icon={FileSpreadsheet} loading={analyzing} onClick={() => void analyze()} disabled={!csvText.trim()}>
              Analisar CSV
            </Button>
          </>
        ) : step === 'preview' ? (
          <>
            <Button variant="outline" icon={ArrowLeft} onClick={() => setStep('upload')} disabled={confirming}>
              Voltar
            </Button>
            <Button icon={Upload} loading={confirming} onClick={() => void confirmImport()} disabled={includedRows.length === 0}>
              {confirming ? 'A importar...' : `Importar ${includedRows.length} convidado(s)`}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Concluir</Button>
        )
      }
    >
      {step === 'upload' ? (
        <div className="space-y-4">
          {error ? (
            <Alert tone="danger" title="Não foi possível analisar o ficheiro">
              {error}
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/80 bg-cream/60 px-3.5 py-3">
            <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-soft">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
              <span>
                Colunas aceites: <strong>nome</strong> (obrigatório), <strong>telefone</strong>, <strong>mesa</strong>,{' '}
                <strong>observacao</strong>. Separador <code>,</code>, <code>;</code> ou tabulação. Sem cabeçalho, a
                primeira coluna é o nome.
              </span>
            </p>
            <Button variant="outline" size="sm" icon={Download} loading={downloadingTemplate} onClick={() => void downloadTemplate()}>
              Descarregar modelo
            </Button>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition ${
              dragging ? 'border-gold bg-gold-50' : 'border-line bg-cream/40 hover:border-gold/60'
            }`}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-wine shadow-sm">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium text-ink">Arraste o ficheiro CSV para aqui</p>
            <p className="mt-1 text-xs text-ink-muted">ou escolha um ficheiro do seu computador (máx. 4 MB · 5000 linhas)</p>
            <input ref={fileInputRef} type="file" accept=".csv,text/csv,.txt,text/plain" className="sr-only" onChange={onFileChange} />
            <Button variant="outline" size="sm" className="mt-4" icon={Upload} onClick={() => fileInputRef.current?.click()}>
              Escolher ficheiro
            </Button>
            {fileName ? (
              <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs text-ink-soft shadow-sm">
                <FileText className="h-3.5 w-3.5 shrink-0 text-wine" aria-hidden="true" />
                <span className="truncate">{fileName}</span>
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
            <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-ink-muted">ou cole o conteúdo</span>
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
          </div>

          <Field label="Conteúdo CSV" htmlFor="import-csv" hint="Pode copiar diretamente de uma folha de cálculo (Excel, Google Sheets).">
            <Textarea
              id="import-csv"
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value)
                if (fileName) setFileName(null)
              }}
              placeholder={'nome;telefone;mesa;observacao\nMaria dos Santos;+244 923 000 000;12;Familiar\nJoão Manuel;;8;'}
              className="font-mono text-xs"
              spellCheck={false}
            />
          </Field>
        </div>
      ) : null}

      {step === 'preview' && preview ? (
        <div className="space-y-4">
          {error ? (
            <Alert tone="danger" title="Atenção">
              {error}
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{preview.totalRows} linha(s)</Badge>
            <Badge tone="success" dot>
              {preview.validRows} válida(s)
            </Badge>
            <Badge tone={duplicateCount > 0 ? 'warn' : 'neutral'} dot={duplicateCount > 0}>
              {duplicateCount} duplicada(s)
            </Badge>
            <Badge tone={invalidCount > 0 ? 'danger' : 'neutral'} dot={invalidCount > 0}>
              {invalidCount} inválida(s)
            </Badge>
            <Badge tone="info">Separador: {preview.delimiter === '\t' ? 'tabulação' : `“${preview.delimiter}”`}</Badge>
            <Badge tone="neutral">{preview.headersDetected ? 'Cabeçalho detetado' : 'Sem cabeçalho'}</Badge>
            <span className="ml-auto text-xs text-ink-muted">
              {includedRows.length} selecionado(s) para importar
            </span>
          </div>

          <div className="rounded-xl border border-line/80">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 bg-cream/50 px-3.5 py-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-line"
                  checked={allSelectableIncluded}
                  onChange={toggleAll}
                  disabled={selectableRows.length === 0}
                />
                Selecionar todos os válidos não duplicados
              </label>
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                Pode corrigir os dados diretamente na tabela antes de importar.
              </p>
            </div>
            <div className="scroll-slim max-h-[46svh] overflow-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-[13px]">
                <thead className="sticky top-0 z-10 bg-cream text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                  <tr>
                    <th className="w-12 px-3 py-2.5 font-medium">Incluir</th>
                    <th className="w-14 px-2 py-2.5 font-medium">Linha</th>
                    <th className="w-[24%] px-2 py-2.5 font-medium">Nome</th>
                    <th className="w-[16%] px-2 py-2.5 font-medium">Telefone</th>
                    <th className="w-[12%] px-2 py-2.5 font-medium">Mesa</th>
                    <th className="w-[20%] px-2 py-2.5 font-medium">Observação</th>
                    <th className="px-3 py-2.5 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {rows.map((row) => {
                    const duplicate = row.duplicateExisting || row.duplicateInFile
                    return (
                      <tr key={row.key} className={row.include ? 'bg-white' : 'bg-cream/30'}>
                        <td className="px-3 py-2 align-top">
                          <input
                            type="checkbox"
                            className="mt-2 h-4 w-4 rounded border-line"
                            checked={row.include}
                            onChange={(e) => updateRow(row.key, { include: e.target.checked })}
                            disabled={duplicate}
                            title={duplicate ? 'Nome duplicado — será ignorado' : 'Incluir na importação'}
                            aria-label={`Incluir linha ${row.rowNumber}`}
                          />
                        </td>
                        <td className="px-2 py-2 align-top pt-3.5 text-xs tabular-nums text-ink-muted">{row.rowNumber}</td>
                        <td className="px-2 py-2 align-top">
                          <Input
                            value={row.name}
                            onChange={(e) => updateRow(row.key, { name: e.target.value, include: duplicate ? false : e.target.checked })}
                            className="h-11 text-[13px] sm:h-9"
                            aria-label={`Nome da linha ${row.rowNumber}`}
                            invalid={row.name.trim().length > 0 && row.name.trim().length < 2}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <Input
                            value={row.phone}
                            onChange={(e) => updateRow(row.key, { phone: e.target.value })}
                            className="h-11 text-[13px] sm:h-9"
                            aria-label={`Telefone da linha ${row.rowNumber}`}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <Input
                            value={row.table}
                            onChange={(e) => updateRow(row.key, { table: e.target.value })}
                            className="h-11 text-[13px] sm:h-9"
                            aria-label={`Mesa da linha ${row.rowNumber}`}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <Input
                            value={row.note}
                            onChange={(e) => updateRow(row.key, { note: e.target.value })}
                            className="h-11 text-[13px] sm:h-9"
                            aria-label={`Observação da linha ${row.rowNumber}`}
                          />
                        </td>
                        <td className="px-3 py-2 align-top pt-3">
                          <div className="flex flex-wrap gap-1.5">
                            {!row.valid ? (
                              <Badge tone="danger">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                {row.reason ?? 'Inválido'}
                              </Badge>
                            ) : null}
                            {row.duplicateExisting ? <Badge tone="warn">Já existe</Badge> : null}
                            {row.duplicateInFile ? <Badge tone="warn">Repetido no ficheiro</Badge> : null}
                            {row.valid && !duplicate ? (
                              <Badge tone={row.include ? 'success' : 'neutral'} dot>
                                {row.include ? 'Pronto a importar' : 'Não incluído'}
                              </Badge>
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

          {includedRows.length === 0 ? (
            <Alert tone="warn" title="Nenhum convidado selecionado">
              Corrija os nomes inválidos ou selecione linhas válidas para continuar.
            </Alert>
          ) : null}
        </div>
      ) : null}

      {step === 'done' && result ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-success-100 bg-success-50 px-5 py-5 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-success shadow-sm">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-3 font-display text-2xl font-semibold text-ink">Importação concluída</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Badge tone="success" dot>
                {result.added} adicionado(s)
              </Badge>
              {result.skipped > 0 ? <Badge tone="warn" dot>{result.skipped} ignorado(s)</Badge> : null}
            </div>
          </div>

          {result.errors.length > 0 ? (
            <div>
              <p className="mb-2 text-[13px] font-medium text-ink-soft">Linhas ignoradas</p>
              <ul className="scroll-slim max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-line/80 bg-cream/40 p-2.5">
                {result.errors.map((item, index) => (
                  <li key={`${item.rowNumber}-${index}`} className="rounded-lg bg-white px-3 py-2 text-xs leading-relaxed text-ink-soft">
                    <span className="font-medium text-ink">Linha {item.rowNumber}</span>
                    {item.name ? ` · ${item.name}` : ''} — {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Alert tone="info">
            Os convidados importados ficam com o estado <strong>Pendente</strong>. Pode agora selecioná-los e gerar os
            convites individuais com QR Code.
          </Alert>
        </div>
      ) : null}
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Página: Convidados                                                   */
/* ------------------------------------------------------------------ */

const STATUS_OPTIONS: Array<{ value: 'all' | GuestStatus; label: string }> = [
  { value: 'all', label: 'Todos os estados' },
  { value: 'pending', label: 'Pendentes (sem convite)' },
  { value: 'invitation_generated', label: 'Convite gerado' },
  { value: 'validated', label: 'Validados' },
  { value: 'cancelled', label: 'Cancelados' },
]

function canGenerateInvitation(guest: GuestRow): boolean {
  return guest.status === 'pending' || guest.status === 'cancelled'
}

export default function Guests() {
  const toast = useToast()
  const [guests, setGuests] = useState<GuestRow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | GuestStatus>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [formModal, setFormModal] = useState<{ mode: 'add' | 'edit'; guest: GuestRow | null } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<GuestRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [generateRequest, setGenerateRequest] = useState<GenerateRequest | null>(null)
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const response = await apiGet<{ guests: GuestRow[] }>('/api/guests')
      setGuests(response.guests)
      setSelected((current) => {
        const validIds = new Set(response.guests.filter(canGenerateInvitation).map((g) => g.id))
        const next = new Set([...current].filter((id) => validIds.has(id)))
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

  const selectAllRef = useRef<HTMLInputElement | null>(null)

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    const digits = term.replace(/\D/g, '')
    return guests.filter((guest) => {
      if (statusFilter !== 'all' && guest.status !== statusFilter) return false
      if (!term) return true
      return (
        guest.name.toLowerCase().includes(term) ||
        guest.phone.toLowerCase().includes(term) ||
        guest.table.toLowerCase().includes(term) ||
        guest.note.toLowerCase().includes(term) ||
        (digits.length >= 3 && guest.phone.replace(/\D/g, '').includes(digits))
      )
    })
  }, [guests, search, statusFilter])

  const selectableFiltered = useMemo(() => filtered.filter(canGenerateInvitation), [filtered])
  const selectedOnes = useMemo(() => guests.filter((guest) => selected.has(guest.id)), [guests, selected])
  const allSelected = selectableFiltered.length > 0 && selectableFiltered.every((guest) => selected.has(guest.id))
  const someSelected = selectableFiltered.some((guest) => selected.has(guest.id)) && !allSelected

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected])

  const toggleSelectAll = () => {
    setSelected((current) => {
      const next = new Set(current)
      if (allSelected) for (const guest of selectableFiltered) next.delete(guest.id)
      else for (const guest of selectableFiltered) next.add(guest.id)
      return next
    })
  }

  const toggleOne = (guest: GuestRow) => {
    if (!canGenerateInvitation(guest)) return
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(guest.id)) next.delete(guest.id)
      else next.add(guest.id)
      return next
    })
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
  }

  const openGenerateFor = (targets: GuestRow[]) => {
    if (targets.length === 0) return
    setGenerateRequest({
      guestIds: targets.map((g) => g.id),
      guestNames: targets.map((g) => g.name),
      key: `${targets.map((g) => g.id).join('|')}-${Date.now()}`,
    })
  }

  const closeGenerate = () => {
    const wasRunning = generateRequest !== null
    setGenerateRequest(null)
    if (wasRunning) {
      // Atualiza a lista agora e novamente dentro de momentos (para refletir trabalhos que continuem em segundo plano)
      void load(true)
      window.setTimeout(() => void load(true), 2500)
      window.setTimeout(() => void load(true), 6000)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await apiDelete(`/api/guests/${deleteTarget.id}`)
      toast.success('Convidado eliminado', `“${deleteTarget.name}” foi removido da lista.`)
      setSelected((current) => {
        const next = new Set(current)
        next.delete(deleteTarget.id)
        return next
      })
      setDeleteTarget(null)
      await load(true)
    } catch (err) {
      setDeleteError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      await downloadFromApi('/api/guests/export.csv', 'convidados.csv')
      toast.success('Exportação concluída', 'O ficheiro convidados.csv foi descarregado.')
    } catch (err) {
      toast.error('Não foi possível exportar', errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const counts = useMemo(() => {
    const total = guests.length
    const withValid = guests.filter((g) => g.invitation?.status === 'active' || g.invitation?.status === 'used').length
    const validated = guests.filter((g) => g.status === 'validated').length
    return { total, withValid, validated }
  }, [guests])

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Gestão de convidados"
        title="Convidados"
        subtitle="Adicione convidados individualmente ou importe uma lista CSV, e gere convites personalizados com QR Code."
        actions={
          <>
            <Button variant="outline" icon={Download} loading={exporting} onClick={() => void exportCsv()} disabled={guests.length === 0}>
              Exportar CSV
            </Button>
            <Button variant="outline" icon={Upload} onClick={() => setImportOpen(true)}>
              Importar CSV
            </Button>
            <Button icon={UserPlus} onClick={() => setFormModal({ mode: 'add', guest: null })}>
              Adicionar convidado
            </Button>
          </>
        }
      />

      <Card>
        {/* Barra de ferramentas */}
        <div className="flex flex-col gap-3 border-b border-line/70 p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar por nome, telefone, mesa ou observação..."
                className="pl-10 pr-10"
                aria-label="Pesquisar convidados"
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
              <div className="min-w-0 flex-1 md:w-60 md:flex-none">
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | GuestStatus)}
                  aria-label="Filtrar por estado"
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
              <Button variant="outline" size="icon" onClick={() => void load(true)} aria-label="Atualizar lista" title="Atualizar lista">
                {refreshing ? <Spinner className="h-4 w-4 text-wine" /> : <RefreshCw className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          <p className="text-xs text-ink-muted">
            <strong className="font-medium text-ink-soft">{counts.total}</strong> convidado(s) ·{' '}
            <strong className="font-medium text-ink-soft">{counts.withValid}</strong> com convite válido ·{' '}
            <strong className="font-medium text-ink-soft">{counts.validated}</strong> validado(s) na entrada
            {filtered.length !== guests.length ? ` · ${filtered.length} visível(is) com os filtros atuais` : ''}
          </p>
        </div>

        {/* Barra de seleção */}
        {selectedOnes.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-wine-100 bg-wine-50/70 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
              <Badge tone="wine" dot>
                {selectedOnes.length} selecionado(s)
              </Badge>
              <span className="text-xs text-ink-muted">Prontos para gerar convite individual com QR Code.</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setSelected((current) => {
                    const next = new Set(current)
                    for (const guest of selectedOnes) next.delete(guest.id)
                    return next
                  })
                }
              >
                Limpar seleção
              </Button>
              <Button variant="gold" size="sm" icon={Ticket} onClick={() => openGenerateFor(selectedOnes)}>
                Gerar {selectedOnes.length} convite(s)
              </Button>
            </div>
          </div>
        ) : null}

        {/* Conteúdo */}
        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-cream/80" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Não foi possível carregar os convidados"
            description={error}
            action={
              <Button icon={RefreshCw} onClick={() => void load()}>
                Tentar novamente
              </Button>
            }
          />
        ) : guests.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Ainda não há convidados"
            description="Comece por adicionar um convidado ou importar a sua lista em CSV. Depois poderá gerar convites individuais com QR Code."
            action={
              <>
                <Button icon={UserPlus} onClick={() => setFormModal({ mode: 'add', guest: null })}>
                  Adicionar convidado
                </Button>
                <Button variant="outline" icon={Upload} onClick={() => setImportOpen(true)}>
                  Importar CSV
                </Button>
              </>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhum convidado encontrado"
            description="Não há convidados que correspondam à pesquisa ou ao filtro de estado selecionado."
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
                <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line/70 bg-cream/45 text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                      <th className="w-12 px-4 py-3 font-medium">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          className="h-4 w-4 rounded border-line"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          disabled={selectableFiltered.length === 0}
                          aria-label="Selecionar todos os convidados elegíveis visíveis"
                          title="Selecionar todos os elegíveis visíveis"
                        />
                      </th>
                      <th className="px-2 py-3 font-medium">Convidado</th>
                      <th className="px-3 py-3 font-medium">Contacto</th>
                      <th className="px-3 py-3 font-medium">Mesa</th>
                      <th className="px-3 py-3 font-medium">Estado</th>
                      <th className="px-3 py-3 font-medium">Convite</th>
                      <th className="px-4 py-3 text-right font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {filtered.map((guest) => {
                      const eligible = canGenerateInvitation(guest)
                      const isSelected = selected.has(guest.id)
                      return (
                        <tr key={guest.id} className={isSelected ? 'bg-gold-50/50' : 'transition hover:bg-cream/40'}>
                          <td className="px-4 py-3 align-middle">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-line disabled:cursor-not-allowed disabled:opacity-35"
                              checked={isSelected}
                              onChange={() => toggleOne(guest)}
                              disabled={!eligible}
                              aria-label={`Selecionar ${guest.name}`}
                              title={eligible ? 'Selecionar para gerar convite' : 'Já possui convite ativo ou validado'}
                            />
                          </td>
                          <td className="px-2 py-3 align-middle">
                            <div className="flex items-center gap-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-wine-50 text-[11px] font-semibold text-wine">
                                {initials(guest.name)}
                              </span>
                              <div className="min-w-0 max-w-[260px]">
                                <p className="truncate font-medium text-ink">{guest.name}</p>
                                {guest.note ? (
                                  <p className="mt-0.5 truncate text-xs text-ink-muted" title={guest.note}>
                                    {guest.note}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 align-middle text-[13px] text-ink-soft">
                            {guest.phone || <span className="text-ink-muted/60">—</span>}
                          </td>
                          <td className="px-3 py-3 align-middle">
                            {guest.table ? (
                              <span className="inline-flex items-center rounded-lg border border-line bg-cream/60 px-2 py-0.5 text-[12.5px] font-medium text-ink-soft">
                                Mesa {guest.table}
                              </span>
                            ) : (
                              <span className="text-ink-muted/60">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3 align-middle">
                            <div className="flex flex-col items-start gap-0.5">
                              <GuestStatusBadge status={guest.status} />
                              {guest.status === 'validated' && guest.invitation?.usedAt ? (
                                <span className="text-[11px] text-ink-muted">{formatDateTimeShort(guest.invitation.usedAt)}</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 align-middle">
                            {guest.invitation ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <InvitationStatusBadge status={guest.invitation.status} />
                                <span className="text-[11px] text-ink-muted">{formatDateTimeShort(guest.invitation.createdAt)}</span>
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">Sem convite</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant={eligible ? 'subtle' : 'ghost'}
                                size="icon"
                                icon={Ticket}
                                disabled={!eligible}
                                onClick={() => openGenerateFor([guest])}
                                title={
                                  eligible
                                    ? 'Gerar convite individual'
                                    : guest.status === 'validated'
                                      ? 'Convidado já validado'
                                      : 'Já existe um convite ativo — cancele-o na página Convites'
                                }
                                aria-label={`Gerar convite para ${guest.name}`}
                              />
                              <Button
                                variant="ghost"
                                size="icon"
                                icon={Pencil}
                                onClick={() => setFormModal({ mode: 'edit', guest })}
                                title="Editar convidado"
                                aria-label={`Editar ${guest.name}`}
                              />
                              <Button
                                variant="ghost"
                                size="icon"
                                icon={Trash2}
                                className="text-danger/80 hover:bg-danger-50 hover:text-danger"
                                onClick={() => {
                                  setDeleteError(null)
                                  setDeleteTarget(guest)
                                }}
                                title="Eliminar convidado"
                                aria-label={`Eliminar ${guest.name}`}
                              />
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
              {filtered.map((guest) => {
                const eligible = canGenerateInvitation(guest)
                const isSelected = selected.has(guest.id)
                return (
                  <li key={guest.id} className={isSelected ? 'bg-gold-50/50 px-4 py-4' : 'px-4 py-4'}>
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 shrink-0 rounded border-line disabled:cursor-not-allowed disabled:opacity-35"
                        checked={isSelected}
                        onChange={() => toggleOne(guest)}
                        disabled={!eligible}
                        aria-label={`Selecionar ${guest.name}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-wine-50 text-[11px] font-semibold text-wine">
                            {initials(guest.name)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-medium leading-snug text-ink">{guest.name}</p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              {guest.phone || 'Sem contacto'}
                              {guest.table ? ` · Mesa ${guest.table}` : ''}
                            </p>
                          </div>
                        </div>
                        {guest.note ? <p className="mt-2 break-words text-xs leading-relaxed text-ink-muted">{guest.note}</p> : null}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <GuestStatusBadge status={guest.status} />
                          {guest.invitation ? (
                            <InvitationStatusBadge status={guest.invitation.status} />
                          ) : (
                            <Badge tone="neutral">Sem convite</Badge>
                          )}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <Button
                            variant={eligible ? 'subtle' : 'outline'}
                            size="sm"
                            icon={Ticket}
                            disabled={!eligible}
                            onClick={() => openGenerateFor([guest])}
                          >
                            {eligible ? 'Gerar convite' : guest.status === 'validated' ? 'Validado' : 'Convite ativo'}
                          </Button>
                          <Button variant="outline" size="sm" icon={Pencil} onClick={() => setFormModal({ mode: 'edit', guest })}>
                            Editar
                          </Button>
                          <Button
                            variant="dangerOutline"
                            size="sm"
                            icon={Trash2}
                            onClick={() => {
                              setDeleteError(null)
                              setDeleteTarget(guest)
                            }}
                          >
                            Eliminar
                          </Button>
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

      <GuestFormModal
        open={formModal !== null}
        mode={formModal?.mode ?? 'add'}
        guest={formModal?.guest ?? null}
        onClose={() => setFormModal(null)}
        onSaved={() => void load(true)}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void load(true)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Eliminar convidado"
        description={
          deleteTarget
            ? `Tem a certeza de que pretende eliminar “${deleteTarget.name}”? Esta ação não pode ser anulada.`
            : undefined
        }
        confirmLabel="Eliminar convidado"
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
        ) : deleteTarget?.invitation?.status === 'cancelled' ? (
          <Alert tone="info">O histórico do convite cancelado deste convidado também será removido.</Alert>
        ) : null}
      </ConfirmDialog>

      <GenerateModal
        request={generateRequest}
        onClose={closeGenerate}
        onFinished={() => void load(true)}
      />
    </div>
  )
}
