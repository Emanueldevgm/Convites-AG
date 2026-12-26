import type { LogEntry, LogType } from '../../shared/types.js'
import { MAX_LOGS } from '../config.js'
import { generateId } from '../lib/crypto.js'
import { logsStore } from './stores.js'

export interface LogInput {
  type: LogType
  action: string
  actor: string
  message: string
  meta?: Record<string, string | number | boolean | null>
}

/** Regista uma operação no ficheiro de logs (limitado a MAX_LOGS entradas). */
export async function addLog(input: LogInput): Promise<void> {
  const entry: LogEntry = {
    id: generateId(),
    at: new Date().toISOString(),
    type: input.type,
    action: input.action,
    actor: input.actor,
    message: input.message,
    ...(input.meta ? { meta: input.meta } : {}),
  }
  try {
    await logsStore.update((draft) => {
      draft.logs.push(entry)
      if (draft.logs.length > MAX_LOGS) {
        draft.logs.splice(0, draft.logs.length - MAX_LOGS)
      }
    })
  } catch (error) {
    console.error('[logs] Falha ao registar atividade:', error)
  }
}

export async function listLogs(limit = 50): Promise<LogEntry[]> {
  const { logs } = await logsStore.read()
  return [...logs].reverse().slice(0, Math.max(1, Math.min(limit, MAX_LOGS)))
}
