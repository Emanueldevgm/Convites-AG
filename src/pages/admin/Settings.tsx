import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  History,
  Info,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { BackupEntry, LogEntry, LogType } from '../../../shared/types'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
  cn,
  type BadgeTone,
} from '../../components/ui'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../context/AuthContext'
import { apiGet, apiPost, errorMessage } from '../../lib/api'
import { copyToClipboard, formatBytes, formatDateTime, formatDateTimeShort, formatRelative } from '../../lib/format'

/* ------------------------------------------------------------------ */
/* Metadados                                                           */
/* ------------------------------------------------------------------ */

type SettingsTab = 'security' | 'backups' | 'logs'

const TAB_ITEMS: Array<{ id: SettingsTab; label: string; icon: LucideIcon }> = [
  { id: 'security', label: 'Segurança', icon: LockKeyhole },
  { id: 'backups', label: 'Cópias de segurança', icon: HardDrive },
  { id: 'logs', label: 'Registos', icon: History },
]

const STORE_LABELS: Record<string, string> = {
  event: 'Evento',
  guests: 'Convidados',
  invitations: 'Convites',
  templates: 'Modelos',
  logs: 'Registos',
  settings: 'Configurações',
}

function storeLabel(store: string): string {
  return STORE_LABELS[store] ?? store
}

type LogFilter = 'all' | LogType

const LOG_TYPE_OPTIONS: Array<{ value: LogFilter; label: string }> = [
  { value: 'all', label: 'Todos os tipos' },
  { value: 'auth', label: 'Autenticação' },
  { value: 'event', label: 'Evento' },
  { value: 'guest', label: 'Convidados' },
  { value: 'template', label: 'Modelos' },
  { value: 'invitation', label: 'Convites' },
  { value: 'validation', label: 'Validação' },
  { value: 'system', label: 'Sistema' },
  { value: 'backup', label: 'Cópias de segurança' },
]

const LOG_TYPE_META: Record<LogType, { label: string; tone: BadgeTone }> = {
  auth: { label: 'Autenticação', tone: 'wine' },
  event: { label: 'Evento', tone: 'gold' },
  guest: { label: 'Convidados', tone: 'info' },
  template: { label: 'Modelos', tone: 'gold' },
  invitation: { label: 'Convites', tone: 'info' },
  validation: { label: 'Validação', tone: 'success' },
  system: { label: 'Sistema', tone: 'neutral' },
  backup: { label: 'Cópia', tone: 'warn' },
}

/* ------------------------------------------------------------------ */
/* Auxiliares                                                          */
/* ------------------------------------------------------------------ */

/** Mesmas regras do servidor (server/lib/crypto.ts › passwordProblem). */
function passwordIssue(password: string): string | null {
  if (password.length < 8) return 'A nova palavra-passe deve ter pelo menos 8 caracteres.'
  if (password.length > 200) return 'A palavra-passe é demasiado longa.'
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    return 'A nova palavra-passe deve conter letras e pelo menos um número.'
  }
  return null
}

function PasswordInput({
  id,
  value,
  onChange,
  visible,
  onToggle,
  invalid = false,
  autoComplete,
  placeholder,
  disabled = false,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  visible: boolean
  onToggle: () => void
  invalid?: boolean
  autoComplete: string
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        invalid={invalid}
        autoComplete={autoComplete}
        placeholder={placeholder}
        disabled={disabled}
        className="pr-11"
      />
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled}
        className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-cream hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-50 sm:right-1.5 sm:h-8 sm:w-8"
        aria-label={visible ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
        title={visible ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  )
}

function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-14 animate-pulse rounded-xl bg-cream/80" />
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function Settings() {
  const toast = useToast()
  const { user, expiresAt } = useAuth()
  const [tab, setTab] = useState<SettingsTab>('security')

  /* ----------------------------- Segurança ----------------------------- */

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<{
    current?: string
    next?: string
    confirm?: string
  }>({})
  const [changingPassword, setChangingPassword] = useState(false)

  const [recoveryPassword, setRecoveryPassword] = useState('')
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false)
  const [recoveryError, setRecoveryError] = useState<string | null>(null)
  const [recoverySubmitting, setRecoverySubmitting] = useState(false)
  const [generatedCode, setGeneratedCode] = useState<string | null>(null)
  const [codeCopied, setCodeCopied] = useState(false)

  /* ------------------------------ Cópias ------------------------------- */

  const [backups, setBackups] = useState<BackupEntry[]>([])
  const [backupsDir, setBackupsDir] = useState('storage/backups')
  const [backupStores, setBackupStores] = useState<string[]>([])
  const [backupsLoading, setBackupsLoading] = useState(true)
  const [backupsRefreshing, setBackupsRefreshing] = useState(false)
  const [backupsError, setBackupsError] = useState<string | null>(null)
  const [backupStoreFilter, setBackupStoreFilter] = useState('all')
  const [backupTypeFilter, setBackupTypeFilter] = useState<'all' | 'manual' | 'auto'>('all')
  const [creatingBackup, setCreatingBackup] = useState(false)
  const [restoreTarget, setRestoreTarget] = useState<BackupEntry | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)

  /* ------------------------------ Registos ------------------------------ */

  const [logs, setLogs] = useState<LogEntry[]>([])
  const [logsLoading, setLogsLoading] = useState(true)
  const [logsRefreshing, setLogsRefreshing] = useState(false)
  const [logsError, setLogsError] = useState<string | null>(null)
  const [logType, setLogType] = useState<LogFilter>('all')
  const logsRequestId = useRef(0)

  /* ------------------------------- Carga ------------------------------- */

  const loadBackups = useCallback(async (silent = false) => {
    if (silent) setBackupsRefreshing(true)
    else setBackupsLoading(true)
    setBackupsError(null)
    try {
      const response = await apiGet<{ backups: BackupEntry[]; dir: string; stores: string[] }>('/api/backups')
      setBackups(response.backups)
      setBackupsDir(response.dir || 'storage/backups')
      setBackupStores(response.stores ?? [])
    } catch (err) {
      setBackupsError(errorMessage(err))
    } finally {
      setBackupsLoading(false)
      setBackupsRefreshing(false)
    }
  }, [])

  const loadLogs = useCallback(async (silent = false, type: LogFilter = 'all') => {
    const requestId = ++logsRequestId.current
    if (silent) setLogsRefreshing(true)
    else setLogsLoading(true)
    setLogsError(null)
    try {
      const response = await apiGet<{ logs: LogEntry[] }>(
        `/api/logs?limit=200&type=${encodeURIComponent(type === 'all' ? '' : type)}`,
      )
      if (logsRequestId.current !== requestId) return
      setLogs(response.logs)
    } catch (err) {
      if (logsRequestId.current !== requestId) return
      setLogsError(errorMessage(err))
    } finally {
      if (logsRequestId.current === requestId) {
        setLogsLoading(false)
        setLogsRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    void loadBackups()
    void loadLogs(false, 'all')
  }, [loadBackups, loadLogs])

  /* --------------------------- Ações: segurança ------------------------ */

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault()
    setPasswordError(null)
    const issues: { current?: string; next?: string; confirm?: string } = {}
    if (!currentPassword) issues.current = 'Introduza a palavra-passe atual.'
    const issue = passwordIssue(newPassword)
    if (issue) issues.next = issue
    else if (newPassword === currentPassword) issues.next = 'A nova palavra-passe deve ser diferente da atual.'
    if (!confirmPassword) issues.confirm = 'Repita a nova palavra-passe.'
    else if (newPassword !== confirmPassword) issues.confirm = 'A confirmação não corresponde à nova palavra-passe.'
    setPasswordFieldErrors(issues)
    if (Object.keys(issues).length > 0) return

    setChangingPassword(true)
    try {
      await apiPost<{ ok: boolean }>('/api/auth/change-password', { currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setShowCurrentPassword(false)
      setShowNewPassword(false)
      setShowConfirmPassword(false)
      setPasswordFieldErrors({})
      toast.success(
        'Palavra-passe alterada',
        'A nova palavra-passe já está ativa. As restantes sessões foram terminadas por segurança.',
      )
      void loadLogs(true, logType)
    } catch (err) {
      setPasswordError(errorMessage(err))
    } finally {
      setChangingPassword(false)
    }
  }

  const handleRegenerateRecovery = async (event: FormEvent) => {
    event.preventDefault()
    setRecoveryError(null)
    if (!recoveryPassword) {
      setRecoveryError('Introduza a palavra-passe atual para gerar um novo código de recuperação.')
      return
    }
    setRecoverySubmitting(true)
    try {
      const response = await apiPost<{ ok: boolean; recoveryCode: string }>('/api/auth/recovery-code', {
        currentPassword: recoveryPassword,
      })
      setGeneratedCode(response.recoveryCode)
      setCodeCopied(false)
      setRecoveryPassword('')
      setShowRecoveryPassword(false)
      toast.success(
        'Novo código de recuperação gerado',
        'Guarde-o num local seguro. O código anterior deixou de ser válido.',
      )
      void loadLogs(true, logType)
    } catch (err) {
      setRecoveryError(errorMessage(err))
    } finally {
      setRecoverySubmitting(false)
    }
  }

  const copyGeneratedCode = async () => {
    if (!generatedCode) return
    const ok = await copyToClipboard(generatedCode)
    if (ok) {
      setCodeCopied(true)
      toast.success('Código copiado', 'O código de recuperação foi copiado para a área de transferência.')
      window.setTimeout(() => setCodeCopied(false), 2500)
    } else {
      toast.error('Não foi possível copiar', 'Selecione o código e copie-o manualmente.')
    }
  }

  /* ---------------------------- Ações: cópias --------------------------- */

  const handleCreateBackup = async () => {
    setCreatingBackup(true)
    setBackupsError(null)
    try {
      const response = await apiPost<{ created: BackupEntry[]; backups: BackupEntry[] }>('/api/backups')
      setBackups(response.backups)
      setBackupStoreFilter('all')
      setBackupTypeFilter('all')
      toast.success(
        'Cópia manual criada',
        `${response.created.length} repositório(s) guardado(s) em ${backupsDir}. As cópias manuais não são removidas automaticamente.`,
      )
      void loadLogs(true, logType)
    } catch (err) {
      const message = errorMessage(err)
      setBackupsError(message)
      toast.error('Não foi possível criar a cópia manual', message)
    } finally {
      setCreatingBackup(false)
    }
  }

  const confirmRestore = async () => {
    if (!restoreTarget) return
    setRestoring(true)
    setRestoreError(null)
    try {
      const response = await apiPost<{ ok: boolean; store: string; file: string; backups: BackupEntry[] }>(
        '/api/backups/restore',
        { store: restoreTarget.store, file: restoreTarget.file },
      )
      setBackups(response.backups)
      const label = storeLabel(restoreTarget.store)
      toast.success(
        'Cópia de segurança restaurada',
        `Os dados de “${label}” foram repostos a partir da cópia selecionada.`,
      )
      setRestoreTarget(null)
      void loadLogs(true, logType)
    } catch (err) {
      setRestoreError(errorMessage(err))
    } finally {
      setRestoring(false)
    }
  }

  const clearBackupFilters = () => {
    setBackupStoreFilter('all')
    setBackupTypeFilter('all')
  }

  /* --------------------------- Ações: registos -------------------------- */

  const handleLogTypeChange = (value: LogFilter) => {
    setLogType(value)
    void loadLogs(true, value)
  }

  /* ------------------------------ Derivados ----------------------------- */

  const backupStoreOptions = useMemo(() => {
    const set = new Set<string>(backupStores.length > 0 ? backupStores : [])
    for (const entry of backups) set.add(entry.store)
    return [...set]
  }, [backupStores, backups])

  const filteredBackups = useMemo(() => {
    return backups.filter((entry) => {
      if (backupStoreFilter !== 'all' && entry.store !== backupStoreFilter) return false
      if (backupTypeFilter === 'manual' && !entry.manual) return false
      if (backupTypeFilter === 'auto' && entry.manual) return false
      return true
    })
  }, [backups, backupStoreFilter, backupTypeFilter])

  const manualBackupCount = useMemo(() => backups.filter((entry) => entry.manual).length, [backups])
  const backupsFiltered = backupStoreFilter !== 'all' || backupTypeFilter !== 'all'

  const refreshing = tab === 'backups' ? backupsRefreshing : tab === 'logs' ? logsRefreshing : false
  const handleRefresh = () => {
    if (tab === 'backups') void loadBackups(true)
    else if (tab === 'logs') void loadLogs(true, logType)
  }

  const activeLogLabel = LOG_TYPE_OPTIONS.find((option) => option.value === logType)?.label ?? 'Todos os tipos'

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Segurança e manutenção"
        title="Configurações"
        subtitle="Altere a palavra-passe, gere um novo código de recuperação, faça cópias de segurança e consulte o histórico de atividade do painel."
        actions={
          tab !== 'security' ? (
            <Button variant="outline" icon={RefreshCw} loading={refreshing} onClick={handleRefresh}>
              Atualizar
            </Button>
          ) : undefined
        }
      />

      {/* Separadores */}
      <div
        className="scroll-slim -mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1"
        role="tablist"
        aria-label="Secções das configurações"
      >
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`settings-tab-${item.id}`}
              aria-selected={active}
              aria-controls={`settings-panel-${item.id}`}
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold',
                active
                  ? 'bg-wine text-white shadow-sm'
                  : 'border border-line/80 bg-white text-ink-soft hover:border-gold/60 hover:text-wine',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {item.label}
              {item.id === 'backups' && !backupsLoading ? (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums',
                    active ? 'bg-white/15 text-white' : 'bg-cream text-ink-muted',
                  )}
                >
                  {backups.length}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {/* ============================= SEGURANÇA ============================= */}
      {tab === 'security' ? (
        <div
          id="settings-panel-security"
          role="tabpanel"
          aria-labelledby="settings-tab-security"
          className="animate-fade-in space-y-5"
        >
          <div className="grid items-start gap-5 xl:grid-cols-2">
            {/* Alterar palavra-passe */}
            <Card>
              <CardHeader
                icon={LockKeyhole}
                title="Alterar palavra-passe"
                description="A nova palavra-passe deve ter pelo menos 8 caracteres, com letras e pelo menos um número."
              />
              <form onSubmit={handleChangePassword} className="space-y-4 p-5" noValidate>
                {passwordError ? (
                  <Alert tone="danger" title="Não foi possível alterar a palavra-passe">
                    {passwordError}
                  </Alert>
                ) : null}

                <Field label="Palavra-passe atual" htmlFor="settings-current-password" required error={passwordFieldErrors.current}>
                  <PasswordInput
                    id="settings-current-password"
                    value={currentPassword}
                    onChange={(value) => {
                      setCurrentPassword(value)
                      if (passwordFieldErrors.current) {
                        setPasswordFieldErrors((prev) => ({ ...prev, current: undefined }))
                      }
                    }}
                    visible={showCurrentPassword}
                    onToggle={() => setShowCurrentPassword((value) => !value)}
                    invalid={Boolean(passwordFieldErrors.current)}
                    autoComplete="current-password"
                    disabled={changingPassword}
                  />
                </Field>

                <div className="gold-rule" aria-hidden="true" />

                <Field
                  label="Nova palavra-passe"
                  htmlFor="settings-new-password"
                  required
                  error={passwordFieldErrors.next}
                  hint="Mínimo 8 caracteres, com letras e pelo menos um número."
                >
                  <PasswordInput
                    id="settings-new-password"
                    value={newPassword}
                    onChange={(value) => {
                      setNewPassword(value)
                      if (passwordFieldErrors.next) {
                        setPasswordFieldErrors((prev) => ({ ...prev, next: undefined }))
                      }
                    }}
                    visible={showNewPassword}
                    onToggle={() => setShowNewPassword((value) => !value)}
                    invalid={Boolean(passwordFieldErrors.next)}
                    autoComplete="new-password"
                    disabled={changingPassword}
                  />
                </Field>

                <Field
                  label="Confirmar nova palavra-passe"
                  htmlFor="settings-confirm-password"
                  required
                  error={passwordFieldErrors.confirm}
                >
                  <PasswordInput
                    id="settings-confirm-password"
                    value={confirmPassword}
                    onChange={(value) => {
                      setConfirmPassword(value)
                      if (passwordFieldErrors.confirm) {
                        setPasswordFieldErrors((prev) => ({ ...prev, confirm: undefined }))
                      }
                    }}
                    visible={showConfirmPassword}
                    onToggle={() => setShowConfirmPassword((value) => !value)}
                    invalid={Boolean(passwordFieldErrors.confirm)}
                    autoComplete="new-password"
                    disabled={changingPassword}
                  />
                </Field>

                <Alert tone="info">
                  Ao alterar a palavra-passe, todas as outras sessões abertas noutros dispositivos são terminadas
                  automaticamente. Esta sessão mantém-se ativa.
                </Alert>

                <div className="flex justify-end pt-1">
                  <Button type="submit" icon={Save} loading={changingPassword}>
                    {changingPassword ? 'A guardar...' : 'Guardar nova palavra-passe'}
                  </Button>
                </div>
              </form>
            </Card>

            {/* Código de recuperação */}
            <Card>
              <CardHeader
                icon={KeyRound}
                title="Código de recuperação"
                description="Use este código, juntamente com o nome de utilizador, para recuperar o acesso caso esqueça a palavra-passe."
              />
              <form onSubmit={handleRegenerateRecovery} className="space-y-4 p-5" noValidate>
                {recoveryError ? (
                  <Alert tone="danger" title="Não foi possível gerar o código">
                    {recoveryError}
                  </Alert>
                ) : null}

                {generatedCode ? (
                  <div className="rounded-2xl border border-gold/50 bg-gold-50/80 p-4">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold-dark" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">Novo código de recuperação</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                          Guarde-o agora num local seguro. Por segurança, o código só é apresentado nesta resposta. O
                          código anterior deixou de funcionar.
                        </p>
                      </div>
                    </div>
                    <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
                      <code
                        className="min-w-0 flex-1 select-all break-all rounded-xl border border-gold/40 bg-white px-3.5 py-2.5 text-center font-mono text-[15px] font-semibold tracking-[0.08em] text-wine shadow-sm"
                        aria-label="Novo código de recuperação"
                      >
                        {generatedCode}
                      </code>
                      <Button
                        variant={codeCopied ? 'primary' : 'gold'}
                        icon={codeCopied ? Check : Copy}
                        onClick={() => void copyGeneratedCode()}
                        className="shrink-0"
                      >
                        {codeCopied ? 'Copiado' : 'Copiar código'}
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="rounded-2xl border border-line/80 bg-cream/40 p-4 text-[13px] leading-relaxed text-ink-muted">
                  <p className="flex items-start gap-2.5">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
                    <span>
                      Ao gerar um novo código, o anterior é imediatamente invalidado. O código é guardado de forma
                      protegida (apenas o resumo criptográfico é armazenado). Se perder o acesso e não tiver o código,
                      não será possível recuperar a conta.
                    </span>
                  </p>
                </div>

                <Field
                  label="Palavra-passe atual"
                  htmlFor="settings-recovery-password"
                  required
                  hint="Confirmada para autorizar a operação."
                >
                  <PasswordInput
                    id="settings-recovery-password"
                    value={recoveryPassword}
                    onChange={(value) => {
                      setRecoveryPassword(value)
                      if (recoveryError) setRecoveryError(null)
                    }}
                    visible={showRecoveryPassword}
                    onToggle={() => setShowRecoveryPassword((value) => !value)}
                    autoComplete="current-password"
                    disabled={recoverySubmitting}
                  />
                </Field>

                <div className="flex justify-end pt-1">
                  <Button type="submit" variant="outline" icon={KeyRound} loading={recoverySubmitting}>
                    {recoverySubmitting ? 'A gerar...' : generatedCode ? 'Gerar outro código' : 'Gerar novo código'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          <Alert tone="info" title="Sessão atual">
            <span>
              Sessão iniciada como <strong className="font-medium text-ink">{user?.displayName ?? 'Administrador'}</strong>{' '}
              (@{user?.username ?? '—'})
              {expiresAt ? <> · válida até {formatDateTime(expiresAt)}</> : null}. Feche a sessão sempre que terminar o
              trabalho num dispositivo partilhado.
            </span>
          </Alert>
        </div>
      ) : null}

      {/* ============================== CÓPIAS ============================== */}
      {tab === 'backups' ? (
        <div
          id="settings-panel-backups"
          role="tabpanel"
          aria-labelledby="settings-tab-backups"
          className="animate-fade-in space-y-5"
        >
          <Alert tone="info" title="Como funcionam as cópias de segurança">
            Os dados são guardados em ficheiros JSON. Antes de cada alteração é criada automaticamente uma cópia do
            repositório afetado (as mais antigas são substituídas). As cópias manuais guardam um retrato de todos os
            repositórios e nunca são removidas automaticamente. Restaurar uma cópia substitui imediatamente os dados
            atuais do repositório escolhido.
          </Alert>

          <Card>
            <CardHeader
              icon={HardDrive}
              title="Cópias de segurança"
              description={
                backupsLoading
                  ? 'A carregar cópias...'
                  : `${backups.length} cópia(s) disponível(is) · ${manualBackupCount} manual(is) · guardadas em ${backupsDir}`
              }
              actions={
                <>
                  <Button
                    variant="outline"
                    size="icon"
                    icon={RefreshCw}
                    loading={backupsRefreshing}
                    onClick={() => void loadBackups(true)}
                    aria-label="Atualizar lista de cópias"
                    title="Atualizar lista de cópias"
                  />
                  <Button icon={Save} loading={creatingBackup} onClick={() => void handleCreateBackup()}>
                    {creatingBackup ? 'A criar cópia...' : 'Criar cópia manual'}
                  </Button>
                </>
              }
            />

            {/* Filtros */}
            <div className="flex flex-col gap-2.5 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
              <div className="w-full sm:w-56">
                <Select
                  value={backupStoreFilter}
                  onChange={(event) => setBackupStoreFilter(event.target.value)}
                  aria-label="Filtrar cópias por repositório"
                >
                  <option value="all">Todos os repositórios</option>
                  {backupStoreOptions.map((store) => (
                    <option key={store} value={store}>
                      {storeLabel(store)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-full sm:w-48">
                <Select
                  value={backupTypeFilter}
                  onChange={(event) => setBackupTypeFilter(event.target.value as 'all' | 'manual' | 'auto')}
                  aria-label="Filtrar cópias por tipo"
                >
                  <option value="all">Automáticas e manuais</option>
                  <option value="manual">Apenas manuais</option>
                  <option value="auto">Apenas automáticas</option>
                </Select>
              </div>
              <div className="flex items-center gap-2 sm:ml-auto">
                <span className="text-xs text-ink-muted">
                  {filteredBackups.length} de {backups.length} cópia(s)
                </span>
                {backupsFiltered ? (
                  <Button variant="ghost" size="sm" icon={X} onClick={clearBackupFilters}>
                    Limpar filtros
                  </Button>
                ) : null}
              </div>
            </div>

            {backupsError && backups.length > 0 ? (
              <Alert tone="warn" className="m-4">
                {backupsError}
              </Alert>
            ) : null}

            {backupsLoading ? (
              <SkeletonRows rows={5} />
            ) : backupsError && backups.length === 0 ? (
              <EmptyState
                icon={AlertTriangle}
                title="Não foi possível carregar as cópias"
                description={backupsError}
                action={
                  <Button icon={RefreshCw} onClick={() => void loadBackups()}>
                    Tentar novamente
                  </Button>
                }
              />
            ) : backups.length === 0 ? (
              <EmptyState
                icon={Database}
                title="Ainda não existem cópias de segurança"
                description="Crie a primeira cópia manual para guardar um retrato completo dos dados do evento. As cópias automáticas surgem à medida que os dados forem alterados."
                action={
                  <Button icon={Save} loading={creatingBackup} onClick={() => void handleCreateBackup()}>
                    Criar cópia manual
                  </Button>
                }
              />
            ) : filteredBackups.length === 0 ? (
              <EmptyState
                icon={Search}
                title="Nenhuma cópia corresponde aos filtros"
                description="Ajuste o repositório ou o tipo de cópia para ver outros resultados."
                action={
                  <Button variant="outline" icon={X} onClick={clearBackupFilters}>
                    Limpar filtros
                  </Button>
                }
              />
            ) : (
              <>
                {/* Tabela (tablet/desktop) */}
                <div className="hidden md:block">
                  <div className="scroll-slim max-h-[600px] overflow-auto">
                    <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-line/70 bg-cream text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                          <th className="px-5 py-3 font-medium">Repositório</th>
                          <th className="px-3 py-3 font-medium">Data da cópia</th>
                          <th className="px-3 py-3 font-medium">Tipo</th>
                          <th className="px-3 py-3 font-medium">Tamanho</th>
                          <th className="px-3 py-3 font-medium">Ficheiro</th>
                          <th className="px-5 py-3 text-right font-medium">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {filteredBackups.map((entry) => (
                          <tr key={`${entry.store}-${entry.file}`} className="transition hover:bg-cream/40">
                            <td className="px-5 py-3.5 align-middle">
                              <Badge tone="wine">{storeLabel(entry.store)}</Badge>
                            </td>
                            <td className="px-3 py-3.5 align-middle text-[13px] text-ink-soft">
                              <span className="block">{formatDateTime(entry.createdAt)}</span>
                              <span className="mt-0.5 block text-[11px] text-ink-muted">
                                {formatRelative(entry.createdAt)}
                              </span>
                            </td>
                            <td className="px-3 py-3.5 align-middle">
                              {entry.manual ? (
                                <Badge tone="gold" dot>
                                  Manual
                                </Badge>
                              ) : (
                                <Badge tone="neutral">Automática</Badge>
                              )}
                            </td>
                            <td className="px-3 py-3.5 align-middle text-[13px] tabular-nums text-ink-soft">
                              {formatBytes(entry.size)}
                            </td>
                            <td className="max-w-[250px] px-3 py-3.5 align-middle">
                              <code className="block break-all font-mono text-[11px] leading-snug text-ink-muted">
                                {entry.file}
                              </code>
                            </td>
                            <td className="px-5 py-3.5 text-right align-middle">
                              <Button
                                variant="outline"
                                size="sm"
                                icon={RotateCcw}
                                onClick={() => {
                                  setRestoreError(null)
                                  setRestoreTarget(entry)
                                }}
                                aria-label={`Restaurar ${storeLabel(entry.store)} a partir de ${entry.file}`}
                              >
                                Restaurar
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Cartões (telemóvel) */}
                <ul className="divide-y divide-line/60 md:hidden">
                  {filteredBackups.map((entry) => (
                    <li key={`${entry.store}-${entry.file}`} className="px-4 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="wine">{storeLabel(entry.store)}</Badge>
                          {entry.manual ? (
                            <Badge tone="gold" dot>
                              Manual
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Automática</Badge>
                          )}
                        </div>
                        <span className="text-[11px] tabular-nums text-ink-muted">{formatBytes(entry.size)}</span>
                      </div>
                      <p className="mt-2 text-[13px] text-ink-soft">{formatDateTime(entry.createdAt)}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">{formatRelative(entry.createdAt)}</p>
                      <code className="mt-1.5 block break-all font-mono text-[11px] leading-snug text-ink-muted">
                        {entry.file}
                      </code>
                      <div className="mt-3">
                        <Button
                          variant="outline"
                          size="sm"
                          icon={RotateCcw}
                          onClick={() => {
                            setRestoreError(null)
                            setRestoreTarget(entry)
                          }}
                          aria-label={`Restaurar ${storeLabel(entry.store)} a partir de ${entry.file}`}
                        >
                          Restaurar esta cópia
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
      ) : null}

      {/* ============================== REGISTOS ============================== */}
      {tab === 'logs' ? (
        <div
          id="settings-panel-logs"
          role="tabpanel"
          aria-labelledby="settings-tab-logs"
          className="animate-fade-in"
        >
          <Card>
            <CardHeader
              icon={History}
              title="Registos de atividade"
              description="Histórico de auditoria das operações realizadas no painel: sessões, dados do evento, convidados, modelos, convites, validações e cópias de segurança."
              actions={
                <>
                  {!logsLoading ? <Badge tone="neutral">{logs.length} registo(s)</Badge> : null}
                  <Button
                    variant="outline"
                    size="icon"
                    icon={RefreshCw}
                    loading={logsRefreshing}
                    onClick={() => void loadLogs(true, logType)}
                    aria-label="Atualizar registos"
                    title="Atualizar registos"
                  />
                </>
              }
            />

            <div className="flex flex-col gap-2.5 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex w-full items-center gap-2.5 sm:w-auto">
                <label htmlFor="settings-log-type" className="label-caps shrink-0">
                  Tipo
                </label>
                <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
                  <Select
                    id="settings-log-type"
                    value={logType}
                    onChange={(event) => handleLogTypeChange(event.target.value as LogFilter)}
                    className="h-11 text-[13px] sm:h-9"
                  >
                    {LOG_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <p className="text-xs text-ink-muted">
                {logType === 'all' ? 'Todos os registos' : `Filtrado por: ${activeLogLabel}`} · mais recentes primeiro
                (máx. 200)
              </p>
            </div>

            {logsError && logs.length > 0 ? (
              <Alert tone="warn" className="m-4">
                {logsError}
              </Alert>
            ) : null}

            {logsLoading ? (
              <SkeletonRows rows={6} />
            ) : logsError && logs.length === 0 ? (
              <EmptyState
                icon={AlertTriangle}
                title="Não foi possível carregar os registos"
                description={logsError}
                action={
                  <Button icon={RefreshCw} onClick={() => void loadLogs(false, logType)}>
                    Tentar novamente
                  </Button>
                }
              />
            ) : logs.length === 0 ? (
              <EmptyState
                icon={History}
                title={logType === 'all' ? 'Ainda não existem registos' : 'Sem registos deste tipo'}
                description={
                  logType === 'all'
                    ? 'As ações realizadas no painel de gestão ficam registadas aqui com data, utilizador e descrição.'
                    : `Não existem registos de “${activeLogLabel}”. Experimente outro tipo de registo.`
                }
                action={
                  logType !== 'all' ? (
                    <Button variant="outline" onClick={() => handleLogTypeChange('all')}>
                      Ver todos os registos
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {/* Tabela (tablet/desktop) */}
                <div className="hidden md:block">
                  <div className="scroll-slim max-h-[600px] overflow-auto">
                    <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-line/70 bg-cream text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                          <th className="px-5 py-3 font-medium">Data</th>
                          <th className="px-3 py-3 font-medium">Tipo</th>
                          <th className="px-3 py-3 font-medium">Utilizador</th>
                          <th className="px-5 py-3 font-medium">Descrição</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {logs.map((entry) => {
                          const meta = LOG_TYPE_META[entry.type] ?? { label: entry.type, tone: 'neutral' as BadgeTone }
                          return (
                            <tr key={entry.id} className="transition hover:bg-cream/40">
                              <td className="whitespace-nowrap px-5 py-3.5 align-top text-[13px] text-ink-soft">
                                <span className="block">{formatDateTime(entry.at)}</span>
                                <span className="mt-0.5 block text-[11px] text-ink-muted">
                                  {formatRelative(entry.at)}
                                </span>
                              </td>
                              <td className="px-3 py-3.5 align-top">
                                <Badge tone={meta.tone}>{meta.label}</Badge>
                              </td>
                              <td className="px-3 py-3.5 align-top text-[13px] text-ink-soft">
                                {entry.actor || '—'}
                              </td>
                              <td className="px-5 py-3.5 align-top">
                                <p className="break-words text-[13px] leading-relaxed text-ink">{entry.message}</p>
                                <code className="mt-1 inline-block rounded bg-cream px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted">
                                  {entry.action}
                                </code>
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
                  {logs.map((entry) => {
                    const meta = LOG_TYPE_META[entry.type] ?? { label: entry.type, tone: 'neutral' as BadgeTone }
                    return (
                      <li key={entry.id} className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                          <span className="text-[11px] tabular-nums text-ink-muted">{formatDateTimeShort(entry.at)}</span>
                        </div>
                        <p className="mt-2 break-words text-[13px] leading-relaxed text-ink">{entry.message}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
                          <span>Por {entry.actor || '—'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelative(entry.at)}</span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </Card>

          <p className="mt-5 flex items-center justify-center gap-2 text-center text-xs text-ink-muted">
            {logsRefreshing ? (
              <>
                <Spinner className="h-3.5 w-3.5" /> A atualizar registos...
              </>
            ) : (
              'Os registos de atividade são guardados localmente em storage/logs.json e incluídos nas cópias de segurança.'
            )}
          </p>
        </div>
      ) : null}

      {/* Confirmação de restauro */}
      <ConfirmDialog
        open={restoreTarget !== null}
        title="Restaurar cópia de segurança"
        description={
          restoreTarget
            ? `Tem a certeza de que pretende restaurar “${storeLabel(restoreTarget.store)}” a partir da cópia de ${formatDateTime(restoreTarget.createdAt)}? Os dados atuais deste repositório serão imediatamente substituídos pelos dados guardados nessa cópia.`
            : undefined
        }
        confirmLabel="Restaurar cópia"
        cancelLabel="Cancelar"
        loading={restoring}
        onConfirm={() => void confirmRestore()}
        onClose={() => {
          if (!restoring) {
            setRestoreTarget(null)
            setRestoreError(null)
          }
        }}
      >
        <div className="space-y-3">
          <Alert tone="warn" title="Esta operação não pode ser anulada">
            Recomendamos que crie uma cópia manual antes de restaurar, para poder voltar ao estado atual se necessário.
          </Alert>
          {restoreTarget ? (
            <p className="break-all rounded-xl border border-line/80 bg-cream/50 px-3 py-2 font-mono text-[11px] text-ink-muted">
              {restoreTarget.store}/{restoreTarget.file}
            </p>
          ) : null}
          {restoreError ? (
            <Alert tone="danger" title="Não foi possível restaurar a cópia">
              {restoreError}
            </Alert>
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  )
}
