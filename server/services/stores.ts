import type {
  EventFile,
  EventRecord,
  InvitationsFile,
  LogsFile,
  SessionsFile,
  SettingsFile,
  TemplatesFile,
  UsersFile,
} from '../../shared/types.js'
import { EVENT_ID, PATHS } from '../config.js'
import { JsonStore } from '../lib/jsonStore.js'
import { createDefaultTemplates, buildDefaultEvent } from '../templates/defaultTemplates.js'
import {
  validateEventRecord,
  validateGuestsFile,
  validateInvitationsFile,
  validateLogsFile,
  validateSessionsFile,
  validateSettingsFile,
  validateTemplatesFile,
  validateUsersFile,
  validateGuest,
} from '../lib/validators.js'

const nowIso = () => new Date().toISOString()

export const eventStore = new JsonStore<EventRecord>({
  name: 'event',
  filePath: PATHS.event,
  defaultValue: () => buildDefaultEvent(nowIso()),
  validate: (data) => validateEventRecord(data),
})

export const guestsStore = new JsonStore<EventFile>({
  name: 'guests',
  filePath: PATHS.guests,
  defaultValue: () => ({ eventId: EVENT_ID, guests: [], updatedAt: nowIso() }),
  validate: validateGuestsFile,
})

export const invitationsStore = new JsonStore<InvitationsFile>({
  name: 'invitations',
  filePath: PATHS.invitations,
  defaultValue: () => ({ eventId: EVENT_ID, invitations: [], updatedAt: nowIso() }),
  validate: validateInvitationsFile,
})

export const templatesStore = new JsonStore<TemplatesFile>({
  name: 'templates',
  filePath: PATHS.templates,
  defaultValue: () => ({ templates: createDefaultTemplates(nowIso()) }),
  validate: validateTemplatesFile,
})

export const logsStore = new JsonStore<LogsFile>({
  name: 'logs',
  filePath: PATHS.logs,
  defaultValue: () => ({ logs: [] }),
  validate: validateLogsFile,
  maxBackups: 5,
})

export const settingsStore = new JsonStore<SettingsFile>({
  name: 'settings',
  filePath: PATHS.settings,
  defaultValue: () => ({
    initializedAt: nowIso(),
    appName: 'Plataforma de Convites — Manuel & Joelma',
  }),
  validate: validateSettingsFile,
})

export const usersStore = new JsonStore<UsersFile>({
  name: 'users',
  filePath: PATHS.users,
  defaultValue: () => ({ users: [] }),
  validate: validateUsersFile,
  backups: false,
})

export const sessionsStore = new JsonStore<SessionsFile>({
  name: 'sessions',
  filePath: PATHS.sessions,
  defaultValue: () => ({ sessions: [] }),
  validate: validateSessionsFile,
  backups: false,
})

/** Valida um convidado individual (reutilizado em rotas/serviços). */
export function validateGuestRecord(data: unknown) {
  return validateGuest(data)
}
