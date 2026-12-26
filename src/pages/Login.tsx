import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  LogIn,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { Alert, Button, Field, Input } from '../components/ui'
import { apiGet, apiPost, errorMessage } from '../lib/api'
import { copyToClipboard } from '../lib/format'

interface PublicTemplateInfo {
  previewUrl: string
  name: string
}

interface PublicEventResponse {
  event: { name: string; hostName: string; coHostName: string; date: string; time: string }
  template: PublicTemplateInfo | null
}

function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={
          light
            ? 'flex h-12 w-12 items-center justify-center rounded-full border border-gold-light/60 bg-white/[0.05] font-script text-[26px] leading-none text-gold-light'
            : 'flex h-12 w-12 items-center justify-center rounded-full bg-wine font-script text-[26px] leading-none text-gold-light shadow-gold'
        }
      >
        M&amp;J
      </span>
      <div>
        <p className={light ? 'font-display text-xl font-semibold leading-tight text-cream' : 'font-display text-xl font-semibold leading-tight text-ink'}>
          Manuel &amp; Joelma
        </p>
        <p className={light ? 'text-[10.5px] uppercase tracking-[0.24em] text-gold-light/80' : 'text-[10.5px] uppercase tracking-[0.24em] text-gold-dark'}>
          Cerimónia de Pedido
        </p>
      </div>
    </div>
  )
}

export default function Login() {
  const { login } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const fromState = location.state as { from?: string } | null
  const from =
    fromState?.from && fromState.from.startsWith('/') && !fromState.from.startsWith('//')
      ? fromState.from
      : '/admin'

  const [mode, setMode] = useState<'login' | 'recover'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [recoveryCode, setRecoveryCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [recoverError, setRecoverError] = useState<string | null>(null)
  const [recoverSubmitting, setRecoverSubmitting] = useState(false)
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const [preview, setPreview] = useState<PublicTemplateInfo | null>(null)

  useEffect(() => {
    let active = true
    apiGet<PublicEventResponse>('/api/public/event')
      .then((data) => {
        if (active) setPreview(data.template)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const switchMode = (next: 'login' | 'recover') => {
    setMode(next)
    setError(null)
    setRecoverError(null)
    setNewRecoveryCode(null)
  }

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!username.trim() || !password) {
      setError('Preencha o utilizador e a palavra-passe.')
      return
    }
    setSubmitting(true)
    try {
      await login(username.trim(), password)
      toast.success('Sessão iniciada', 'Bem-vindo ao painel de gestão do evento.')
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleRecover = async (event: FormEvent) => {
    event.preventDefault()
    setRecoverError(null)
    if (!username.trim() || !recoveryCode.trim() || !newPassword) {
      setRecoverError('Preencha todos os campos para recuperar o acesso.')
      return
    }
    if (newPassword !== confirmPassword) {
      setRecoverError('A confirmação não corresponde à nova palavra-passe.')
      return
    }
    setRecoverSubmitting(true)
    try {
      const result = await apiPost<{ ok: boolean; recoveryCode: string }>('/api/auth/recover', {
        username: username.trim(),
        recoveryCode: recoveryCode.trim(),
        newPassword,
      })
      setNewRecoveryCode(result.recoveryCode)
      setPassword('')
      setRecoveryCode('')
      setNewPassword('')
      setConfirmPassword('')
      toast.success('Acesso recuperado', 'A nova palavra-passe já está ativa.')
    } catch (err) {
      setRecoverError(errorMessage(err))
    } finally {
      setRecoverSubmitting(false)
    }
  }

  const copyRecoveryCode = async () => {
    if (!newRecoveryCode) return
    const ok = await copyToClipboard(newRecoveryCode)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } else {
      toast.error('Não foi possível copiar', 'Selecione o código e copie-o manualmente.')
    }
  }

  return (
    <div className="min-h-svh bg-cream lg:grid lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)]">
      {/* Painel visual (desktop) */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-wine-deeper via-wine-dark to-[#4A0E19] p-10 text-cream lg:flex lg:flex-col lg:justify-between xl:p-12">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full border border-gold-light/15" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-10 -top-10 h-52 w-52 rounded-full border border-gold-light/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full border border-gold-light/15" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-6 rounded-[28px] border border-gold-light/20" aria-hidden="true" />

        <div className="relative">
          <BrandMark light />
        </div>

        <div className="relative flex flex-1 items-center justify-center py-8">
          <div className="relative">
            <div className="absolute -inset-4 rounded-[26px] border border-gold-light/25" aria-hidden="true" />
            <div className="absolute -inset-8 rounded-[34px] border border-gold-light/10" aria-hidden="true" />
            {preview ? (
              <div className="relative w-[clamp(260px,26vw,352px)] overflow-hidden rounded-2xl bg-white shadow-[0_30px_70px_-25px_rgba(0,0,0,0.65)] ring-1 ring-gold-light/40 transition-transform duration-500 hover:scale-[1.02]">
                <img
                  src={preview.previewUrl}
                  alt={`Pré-visualização do convite — ${preview.name}`}
                  className="block h-auto w-full"
                  loading="eager"
                />
              </div>
            ) : (
              <div className="flex h-[420px] w-[280px] flex-col items-center justify-center gap-4 rounded-2xl border border-gold-light/30 bg-white/[0.04] px-6 text-center">
                <span className="font-script text-6xl text-gold-light">M&amp;J</span>
                <p className="font-display text-2xl text-cream">Manuel &amp; Joelma</p>
                <p className="text-[11px] uppercase tracking-[0.24em] text-gold-light/75">30 de Janeiro de 2027</p>
              </div>
            )}
          </div>
        </div>

        <div className="relative max-w-md">
          <div className="mb-4 h-px w-24 bg-gradient-to-r from-gold-light/70 to-transparent" aria-hidden="true" />
          <p className="font-classic text-[15px] italic leading-relaxed text-cream/80">
            “A vossa presença será uma honra e uma grande alegria para nós.”
          </p>
          <p className="mt-3 text-[11px] uppercase tracking-[0.22em] text-gold-light/70">
            Gestão privada de convidados e convites
          </p>
        </div>
      </aside>

      {/* Formulário */}
      <main className="flex min-h-svh flex-col px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-[max(1.75rem,calc(env(safe-area-inset-top)+1rem))] sm:px-10 sm:py-9 lg:justify-center lg:px-14 xl:px-20">
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center lg:flex-none">
          <div className="mb-7 flex items-center justify-between gap-4 sm:mb-8 lg:hidden">
            <BrandMark />
          </div>

          {mode === 'login' ? (
            <div className="animate-fade-in">
              <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold-50 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-gold-dark">
                <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
                Acesso restrito
              </span>
              <h1 className="mt-4 font-display text-[clamp(29px,9.5vw,34px)] font-semibold leading-[1.08] tracking-tight text-ink sm:text-[40px]">
                Área dos anfitriões
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Inicie sessão para gerir convidados, personalizar o convite e validar entradas no dia do evento.
              </p>

              <form onSubmit={handleLogin} className="mt-7 space-y-4" noValidate>
                {error ? (
                  <Alert tone="danger" title="Não foi possível iniciar sessão">
                    {error}
                  </Alert>
                ) : null}

                <Field label="Utilizador" htmlFor="login-username" required>
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                    <Input
                      id="login-username"
                      name="username"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="O seu utilizador"
                      className="pl-10"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      invalid={Boolean(error)}
                    />
                  </div>
                </Field>

                <Field label="Palavra-passe" htmlFor="login-password" required>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                    <Input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="A sua palavra-passe"
                      className="pl-10 pr-11"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      invalid={Boolean(error)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-cream hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:right-1.5 sm:h-8 sm:w-8"
                      aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>

                <Button type="submit" size="lg" loading={submitting} icon={submitting ? undefined : LogIn} className="mt-2 w-full">
                  {submitting ? 'A iniciar sessão...' : 'Entrar no painel'}
                </Button>
              </form>

              <div className="mt-5 flex items-center justify-between gap-3 text-[13px]">
                <button
                  type="button"
                  onClick={() => switchMode('recover')}
                  className="inline-flex items-center gap-1.5 rounded-lg font-medium text-wine underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Recuperar acesso
                </button>
              </div>

              <div className="mt-8 flex items-start gap-2.5 rounded-xl border border-line/80 bg-white/70 px-4 py-3 text-xs leading-relaxed text-ink-muted">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
                <p>
                  Sessão protegida com cookie seguro, limite de tentativas e registo de auditoria. Em caso de perda de
                  palavra-passe, utilize o código de recuperação fornecido na instalação.
                </p>
              </div>
            </div>
          ) : (
            <div className="animate-fade-in">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-muted transition hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Voltar ao início de sessão
              </button>
              <h1 className="mt-4 font-display text-[clamp(29px,9.5vw,34px)] font-semibold leading-[1.08] tracking-tight text-ink sm:text-[40px]">
                Recuperar acesso
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Introduza o código de recuperação de utilização única para definir uma nova palavra-passe. Será gerado
                um novo código automaticamente.
              </p>

              {newRecoveryCode ? (
                <div className="mt-7 space-y-4">
                  <Alert tone="success" title="Palavra-passe redefinida com sucesso">
                    Guarde o novo código de recuperação num local seguro. Por motivos de segurança, não voltará a ser
                    apresentado.
                  </Alert>
                  <div className="rounded-2xl border border-gold/40 bg-gold-50 p-4">
                    <p className="label-caps text-gold-dark">Novo código de recuperação</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                      <code className="select-all break-all font-mono text-lg font-semibold tracking-wider text-wine sm:text-xl">
                        {newRecoveryCode}
                      </code>
                      <Button variant="outline" size="sm" icon={copied ? Check : Copy} onClick={copyRecoveryCode}>
                        {copied ? 'Copiado' : 'Copiar'}
                      </Button>
                    </div>
                  </div>
                  <Button size="lg" className="w-full" onClick={() => switchMode('login')} icon={LogIn}>
                    Iniciar sessão com a nova palavra-passe
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleRecover} className="mt-7 space-y-4" noValidate>
                  {recoverError ? (
                    <Alert tone="danger" title="Não foi possível recuperar o acesso">
                      {recoverError}
                    </Alert>
                  ) : null}

                  <Field label="Utilizador" htmlFor="recover-username" required>
                    <Input
                      id="recover-username"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="O seu utilizador"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                    />
                  </Field>

                  <Field
                    label="Código de recuperação"
                    htmlFor="recover-code"
                    required
                    hint="Formato XXXX-XXXX-XXXX-XXXX, fornecido na instalação ou ao gerar um novo código."
                  >
                    <Input
                      id="recover-code"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      placeholder="XXXX-XXXX-XXXX-XXXX"
                      className="font-mono tracking-wider"
                      value={recoveryCode}
                      onChange={(event) => setRecoveryCode(event.target.value.toUpperCase())}
                    />
                  </Field>

                  <Field
                    label="Nova palavra-passe"
                    htmlFor="recover-password"
                    required
                    hint="Mínimo de 8 caracteres, com letras e pelo menos um número."
                  >
                    <Input
                      id="recover-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Nova palavra-passe"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </Field>

                  <Field label="Confirmar nova palavra-passe" htmlFor="recover-confirm" required>
                    <Input
                      id="recover-confirm"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Repita a nova palavra-passe"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </Field>

                  <Button type="submit" size="lg" loading={recoverSubmitting} icon={KeyRound} className="mt-2 w-full">
                    {recoverSubmitting ? 'A redefinir acesso...' : 'Definir nova palavra-passe'}
                  </Button>
                </form>
              )}
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-ink-muted">
            <Link to="/" className="inline-flex items-center gap-1.5 rounded-lg transition hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar ao convite público
            </Link>
          </div>
        </div>

        <p className="mx-auto mt-8 w-full max-w-[420px] text-center text-[11px] leading-relaxed text-ink-muted/80 lg:mt-10">
          Manuel Alexandre Girão &amp; Joelma Marisa Afonso Canga · 30 de Janeiro de 2027
        </p>
      </main>
    </div>
  )
}
