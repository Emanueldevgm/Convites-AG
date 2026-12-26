import fs from 'node:fs/promises'
import path from 'node:path'
import type { PublicUser, SessionRecord, UserRecord } from '../../shared/types.js'
import { SESSION_TTL_MS, STORAGE_DIR } from '../config.js'
import {
  generateRecoveryCode,
  generateToken,
  hashSecret,
  passwordProblem,
  sha256Hex,
  verifySecret,
} from '../lib/crypto.js'
import { addLog } from './logService.js'
import { sessionsStore, usersStore } from './stores.js'

const MAX_FAILURES = 5
const FAILURE_WINDOW_MS = 15 * 60 * 1000
const LOCK_DURATION_MS = 15 * 60 * 1000

interface FailureState {
  attempts: number[]
  lockedUntil: number
}

const failuresByUser = new Map<string, FailureState>()
const failuresByPair = new Map<string, FailureState>()

export interface AuthContext {
  user: UserRecord
  session: SessionRecord
}

export interface LoginResult {
  ok: true
  user: PublicUser
  token: string
  csrfToken: string
  expiresAt: string
}
export interface LoginFailure {
  ok: false
  error: string
  lockedSeconds?: number
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    lastLoginAt: user.lastLoginAt,
  }
}

function cleanState(state: FailureState | undefined, now: number): FailureState | undefined {
  if (!state) return undefined
  if (state.lockedUntil > now) return state
  const recent = state.attempts.filter((t) => now - t < FAILURE_WINDOW_MS)
  if (recent.length === 0) return undefined
  return { attempts: recent, lockedUntil: 0 }
}

function blockedSeconds(username: string, ip: string, now: number): number {
  const keys = [`u:${username.toLowerCase()}`, `p:${username.toLowerCase()}|${ip}`]
  let maxRemaining = 0
  for (const key of keys) {
    const map = key.startsWith('u:') ? failuresByUser : failuresByPair
    const state = cleanState(map.get(key), now)
    if (state?.lockedUntil && state.lockedUntil > now) {
      maxRemaining = Math.max(maxRemaining, state.lockedUntil - now)
    }
  }
  return Math.ceil(maxRemaining / 1000)
}

function registerFailure(username: string, ip: string, now: number): void {
  const targets: Array<[Map<string, FailureState>, string]> = [
    [failuresByUser, `u:${username.toLowerCase()}`],
    [failuresByPair, `p:${username.toLowerCase()}|${ip}`],
  ]
  for (const [map, key] of targets) {
    const state = cleanState(map.get(key), now) ?? { attempts: [], lockedUntil: 0 }
    state.attempts.push(now)
    if (state.attempts.length >= MAX_FAILURES) {
      state.lockedUntil = now + LOCK_DURATION_MS
      state.attempts = []
    }
    map.set(key, state)
  }
}

function clearFailures(username: string, ip: string): void {
  failuresByUser.delete(`u:${username.toLowerCase()}`)
  failuresByPair.delete(`p:${username.toLowerCase()}|${ip}`)
}

function generateStrongPassword(): string {
  return `M&J-${generateToken(9)}7`
}

async function writeInitialCredentials(username: string, password: string, recoveryCode: string): Promise<void> {
  const content = [
    'PLATAFORMA DE CONVITES — CREDENCIAIS INICIAIS DE ACESSO',
    '=======================================================',
    '',
    `Utilizador: ${username}`,
    `Palavra-passe: ${password}`,
    `Código de recuperação: ${recoveryCode}`,
    '',
    'Guarde estas credenciais num local seguro e elimine este ficheiro após o primeiro acesso.',
    'Pode alterar a palavra-passe em: Painel → Configurações.',
  ].join('\n')
  await fs.writeFile(path.join(STORAGE_DIR, 'CREDENCIAIS-INICIAIS.txt'), `${content}\n`, 'utf8')
}

async function writeRecoveryFile(username: string, recoveryCode: string): Promise<void> {
  const content = [
    'CÓDIGO DE RECUPERAÇÃO DE ACESSO — PLATAFORMA DE CONVITES',
    '=======================================================',
    '',
    `Utilizador: ${username}`,
    `Código de recuperação: ${recoveryCode}`,
    '',
    'Guarde este código num local seguro e elimine este ficheiro do servidor depois de o guardar.',
    'Este código permite definir uma nova palavra-passe sem estar autenticado.',
  ].join('\n')
  await fs.writeFile(path.join(STORAGE_DIR, 'CODIGO-RECUPERACAO.txt'), `${content}\n`, 'utf8')
}

/** Cria a conta do proprietário na primeira execução e devolve as credenciais geradas. */
export async function ensureOwnerAccount(): Promise<{ username: string; password: string; recoveryCode: string } | null> {
  const { users } = await usersStore.read()
  if (users.length > 0) return null

  const now = new Date().toISOString()
  const username = (process.env.ADMIN_USERNAME || 'manoel').trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD || generateStrongPassword()
  const recoveryCode = generateRecoveryCode()
  const passwordSecret = hashSecret(password)
  const recoverySecret = hashSecret(recoveryCode)

  const owner: UserRecord = {
    id: 'owner-1',
    username,
    displayName: 'Manoel Alexandre Girão',
    role: 'owner',
    passwordHash: passwordSecret.hash,
    passwordSalt: passwordSecret.salt,
    recoveryHash: recoverySecret.hash,
    recoverySalt: recoverySecret.salt,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  }
  await usersStore.update((draft) => {
    draft.users.push(owner)
  })
  await writeInitialCredentials(username, password, recoveryCode)
  await addLog({
    type: 'system',
    action: 'account_created',
    actor: 'sistema',
    message: 'Conta de administrador principal criada.',
  })
  console.log('\n=== CREDENCIAIS INICIAIS ===')
  console.log(`Utilizador: ${username}`)
  console.log(`Palavra-passe: ${password}`)
  console.log(`Código de recuperação: ${recoveryCode}`)
  console.log('Ficheiro: storage/CREDENCIAIS-INICIAIS.txt (elimine após guardar)\n')
  return { username, password, recoveryCode }
}

/** Autentica um utilizador e cria uma sessão segura. */
export async function login(
  usernameRaw: string,
  password: string,
  meta: { ip: string; userAgent: string },
): Promise<LoginResult | LoginFailure> {
  const username = (usernameRaw || '').trim().toLowerCase()
  const ip = meta.ip
  if (!username || !password) {
    return { ok: false, error: 'Preencha o utilizador e a palavra-passe.' }
  }

  const nowMs = Date.now()
  const locked = blockedSeconds(username, ip, nowMs)
  if (locked > 0) {
    await addLog({
      type: 'auth',
      action: 'login_blocked',
      actor: username,
      message: `Tentativa de login bloqueada temporariamente (${username}).`,
      meta: { ip },
    })
    return {
      ok: false,
      error: `Demasiadas tentativas falhadas. Tente novamente dentro de ${Math.ceil(locked / 60)} minuto(s).`,
      lockedSeconds: locked,
    }
  }

  const { users } = await usersStore.read()
  const user = users.find((u) => u.username.toLowerCase() === username)
  const valid = user ? verifySecret(password, user.passwordHash, user.passwordSalt) : false

  if (!user || !valid) {
    registerFailure(username, ip, nowMs)
    await addLog({
      type: 'auth',
      action: 'login_failed',
      actor: username,
      message: `Tentativa de início de sessão falhada para "${username}".`,
      meta: { ip },
    })
    // Mensagem genérica para não revelar se o utilizador existe.
    return { ok: false, error: 'Utilizador ou palavra-passe incorretos.' }
  }

  clearFailures(username, ip)

  const rawToken = generateToken(32)
  const sessionId = sha256Hex(rawToken)
  const csrfToken = generateToken(24)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString()

  const session: SessionRecord = {
    id: sessionId,
    userId: user.id,
    csrfToken,
    createdAt: now.toISOString(),
    expiresAt,
    lastSeenAt: now.toISOString(),
    ip,
    userAgent: meta.userAgent.slice(0, 300),
  }

  await sessionsStore.update((draft) => {
    const nowIso = now.toISOString()
    draft.sessions = draft.sessions.filter((s) => s.expiresAt > nowIso).slice(-80)
    draft.sessions.push(session)
  })

  let updatedUser: UserRecord | undefined
  await usersStore.update((draft) => {
    const target = draft.users.find((u) => u.id === user.id)
    if (target) {
      target.lastLoginAt = now.toISOString()
      target.updatedAt = now.toISOString()
      updatedUser = target
    }
  })

  await addLog({
    type: 'auth',
    action: 'login',
    actor: user.username,
    message: `${user.displayName} iniciou sessão.`,
    meta: { ip },
  })

  return {
    ok: true,
    user: toPublicUser(updatedUser ?? user),
    token: rawToken,
    csrfToken,
    expiresAt,
  }
}

/** Valida o cookie de sessão e devolve o utilizador autenticado. */
export async function authenticate(rawToken: string | undefined): Promise<AuthContext | null> {
  if (!rawToken) return null
  const sessionId = sha256Hex(rawToken)
  const { sessions } = await sessionsStore.read()
  const session = sessions.find((s) => s.id === sessionId)
  if (!session) return null

  const now = Date.now()
  if (new Date(session.expiresAt).getTime() <= now) {
    await sessionsStore.update((draft) => {
      draft.sessions = draft.sessions.filter((s) => s.id !== sessionId)
    })
    return null
  }

  const { users } = await usersStore.read()
  const user = users.find((u) => u.id === session.userId)
  if (!user) return null

  // Atualiza lastSeenAt no máximo a cada 5 minutos para reduzir escritas.
  if (now - new Date(session.lastSeenAt).getTime() > 5 * 60 * 1000) {
    const nowIso = new Date(now).toISOString()
    session.lastSeenAt = nowIso
    sessionsStore
      .update((draft) => {
        const target = draft.sessions.find((s) => s.id === sessionId)
        if (target) target.lastSeenAt = nowIso
      })
      .catch(() => undefined)
  }

  return { user, session }
}

export async function logout(sessionId: string, user: UserRecord): Promise<void> {
  await sessionsStore.update((draft) => {
    draft.sessions = draft.sessions.filter((s) => s.id !== sessionId)
  })
  await addLog({
    type: 'auth',
    action: 'logout',
    actor: user.username,
    message: `${user.displayName} terminou a sessão.`,
  })
}

export async function cleanupSessions(): Promise<void> {
  const nowIso = new Date().toISOString()
  const { sessions } = await sessionsStore.read()
  if (sessions.every((s) => s.expiresAt > nowIso)) return
  await sessionsStore.update((draft) => {
    draft.sessions = draft.sessions.filter((s) => s.expiresAt > nowIso)
  })
}

async function revokeUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await sessionsStore.update((draft) => {
    draft.sessions = draft.sessions.filter((s) => s.userId !== userId || s.id === exceptSessionId)
  })
}

/** Recuperação de acesso com código de recuperação (processo administrativo seguro). */
export async function recoverAccount(
  usernameRaw: string,
  recoveryCodeRaw: string,
  newPassword: string,
): Promise<{ ok: true; recoveryCode: string } | { ok: false; error: string }> {
  const username = (usernameRaw || '').trim().toLowerCase()
  const code = (recoveryCodeRaw || '').trim().toUpperCase()
  const passwordIssue = passwordProblem(newPassword)
  if (!username || !code) return { ok: false, error: 'Preencha o utilizador e o código de recuperação.' }
  if (passwordIssue) return { ok: false, error: passwordIssue }

  const { users } = await usersStore.read()
  const user = users.find((u) => u.username.toLowerCase() === username)
  if (!user || !verifySecret(code, user.recoveryHash, user.recoverySalt)) {
    await addLog({
      type: 'auth',
      action: 'recovery_failed',
      actor: username || 'desconhecido',
      message: 'Tentativa de recuperação de acesso falhada.',
    })
    return { ok: false, error: 'Utilizador ou código de recuperação inválidos.' }
  }

  const passwordSecret = hashSecret(newPassword)
  const newCode = generateRecoveryCode()
  const recoverySecret = hashSecret(newCode)
  const now = new Date().toISOString()
  await usersStore.update((draft) => {
    const target = draft.users.find((u) => u.id === user.id)
    if (target) {
      target.passwordHash = passwordSecret.hash
      target.passwordSalt = passwordSecret.salt
      target.recoveryHash = recoverySecret.hash
      target.recoverySalt = recoverySecret.salt
      target.updatedAt = now
    }
  })
  await revokeUserSessions(user.id)
  await writeRecoveryFile(user.username, newCode)
  await addLog({
    type: 'auth',
    action: 'recovery_used',
    actor: user.username,
    message: 'Acesso recuperado com código de recuperação; nova palavra-passe definida.',
  })
  return { ok: true, recoveryCode: newCode }
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  keepSessionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const issue = passwordProblem(newPassword)
  if (issue) return { ok: false, error: issue }
  if (currentPassword === newPassword) {
    return { ok: false, error: 'A nova palavra-passe deve ser diferente da atual.' }
  }
  const { users } = await usersStore.read()
  const user = users.find((u) => u.id === userId)
  if (!user || !verifySecret(currentPassword, user.passwordHash, user.passwordSalt)) {
    return { ok: false, error: 'A palavra-passe atual não está correta.' }
  }
  const secret = hashSecret(newPassword)
  await usersStore.update((draft) => {
    const target = draft.users.find((u) => u.id === userId)
    if (target) {
      target.passwordHash = secret.hash
      target.passwordSalt = secret.salt
      target.updatedAt = new Date().toISOString()
    }
  })
  await revokeUserSessions(userId, keepSessionId)
  await addLog({
    type: 'auth',
    action: 'password_changed',
    actor: user.username,
    message: 'Palavra-passe alterada pelo proprietário.',
  })
  return { ok: true }
}

export async function regenerateRecoveryCode(
  userId: string,
  currentPassword: string,
): Promise<{ ok: true; recoveryCode: string } | { ok: false; error: string }> {
  const { users } = await usersStore.read()
  const user = users.find((u) => u.id === userId)
  if (!user || !verifySecret(currentPassword, user.passwordHash, user.passwordSalt)) {
    return { ok: false, error: 'A palavra-passe atual não está correta.' }
  }
  const code = generateRecoveryCode()
  const secret = hashSecret(code)
  await usersStore.update((draft) => {
    const target = draft.users.find((u) => u.id === userId)
    if (target) {
      target.recoveryHash = secret.hash
      target.recoverySalt = secret.salt
      target.updatedAt = new Date().toISOString()
    }
  })
  await writeRecoveryFile(user.username, code)
  await addLog({
    type: 'auth',
    action: 'recovery_regenerated',
    actor: user.username,
    message: 'Novo código de recuperação gerado.',
  })
  return { ok: true, recoveryCode: code }
}
