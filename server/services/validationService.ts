import type { Invitation, ValidationResult } from '../../shared/types.js'
import { APP_URL } from '../config.js'
import { addLog } from './logService.js'
import { guestsStore, invitationsStore } from './stores.js'

/** Extrai o token de um QR Code (URL completa ou token simples). */
export function extractToken(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  let value = raw.trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value)
      const parts = url.pathname.split('/').filter(Boolean)
      // formatos aceites: /validar/<token>, /api/validate/<token>
      const idx = parts.findIndex((p) => p === 'validar' || p === 'validate')
      value = idx >= 0 && parts[idx + 1] ? decodeURIComponent(parts[idx + 1]) : (parts[parts.length - 1] ?? '')
    } catch {
      return ''
    }
  } else if (value.includes('/')) {
    const parts = value.split('/').filter(Boolean)
    value = parts[parts.length - 1] ?? ''
  }
  // Remove query string acidental
  const q = value.indexOf('?')
  if (q >= 0) value = value.slice(0, q)
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) return ''
  return value
}

/**
 * Validação atómica de um convite no servidor.
 * A secção crítica decorre dentro do lock do repositório de convites,
 * garantindo que duas leituras simultâneas do mesmo QR nunca são aprovadas em duplicado.
 */
export async function validateInvitationToken(
  rawToken: unknown,
  meta: { ip: string; actor: string; source?: 'qr' | 'manual' },
): Promise<ValidationResult> {
  const token = extractToken(rawToken)
  if (!token) {
    return { result: 'invalid', message: 'Código QR inválido ou convite não reconhecido.' }
  }

  const now = new Date().toISOString()

  // A validação e a marcação como utilizado ocorrem na mesma operação atómica.
  const outcome = await invitationsStore.update((draft): ValidationResult => {
    const invitation = draft.invitations.find((inv) => inv.token === token)
    if (!invitation) {
      return { result: 'invalid', message: 'Convite inválido. Este código não corresponde a nenhum convite emitido.' }
    }
    if (invitation.status === 'cancelled') {
      return {
        result: 'cancelled',
        message: 'Este convite foi cancelado e não permite a entrada.',
        guestName: invitation.guestName,
        invitationId: invitation.id,
      }
    }
    if (invitation.status === 'used') {
      return {
        result: 'already_used',
        message: 'Este convite já foi utilizado anteriormente.',
        guestName: invitation.guestName,
        firstUsedAt: invitation.usedAt ?? undefined,
        validatedAt: invitation.usedAt ?? undefined,
        invitationId: invitation.id,
      }
    }
    // Estado ativo → aprova e marca de forma atómica
    invitation.status = 'used'
    invitation.usedAt = now
    invitation.usedBy = meta.actor
    draft.updatedAt = now
    return {
      result: 'approved',
      message: 'Entrada autorizada. Convite validado com sucesso.',
      guestName: invitation.guestName,
      validatedAt: now,
      invitationId: invitation.id,
    }
  })

  // Só depois de o convite ficar marcado como utilizado sincronizamos o estado do convidado.
  if (outcome.result === 'approved' && outcome.invitationId) {
    const { invitations } = await invitationsStore.read()
    const inv = invitations.find((i) => i.id === outcome.invitationId)
    if (inv) {
      await guestsStore.update((draft) => {
        const guest = draft.guests.find((g) => g.id === inv.guestId)
        if (guest) {
          guest.status = 'validated'
          guest.updatedAt = now
        }
        draft.updatedAt = now
      })
    }
  }

  // Registo de auditoria (sem dados sensíveis)
  const logMessage =
    outcome.result === 'approved'
      ? `Entrada aprovada${outcome.guestName ? `: ${outcome.guestName}` : ''}.`
      : outcome.result === 'already_used'
        ? `Tentativa de reutilização de convite${outcome.guestName ? ` (${outcome.guestName})` : ''}.`
        : outcome.result === 'cancelled'
          ? `Tentativa de validação de convite cancelado${outcome.guestName ? ` (${outcome.guestName})` : ''}.`
          : 'Código de convite inválido apresentado.'

  await addLog({
    type: 'validation',
    action: `validation_${outcome.result}`,
    actor: meta.actor,
    message: logMessage,
    meta: {
      result: outcome.result,
      ip: meta.ip,
      source: meta.source ?? 'manual',
    },
  })

  void APP_URL
  return outcome
}

/** Últimas validações (convites utilizados, mais recentes primeiro). */
export async function listRecentValidations(limit = 20): Promise<Invitation[]> {
  const { invitations } = await invitationsStore.read()
  return invitations
    .filter((inv) => inv.status === 'used' && inv.usedAt)
    .sort((a, b) => (b.usedAt ?? '').localeCompare(a.usedAt ?? ''))
    .slice(0, Math.max(1, Math.min(limit, 100)))
}
