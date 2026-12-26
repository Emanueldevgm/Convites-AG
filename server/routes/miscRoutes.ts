import { Router } from 'express'
import { toCsv } from '../lib/csv.js'
import { getReport, reportCsvRows } from '../services/reportService.js'
import {
  backupsSummary,
  createManualBackup,
  listBackups,
  restoreBackup,
} from '../services/backupService.js'
import { listLogs } from '../services/logService.js'
import { logsStore } from '../services/stores.js'

export const reportRouter = Router()
export const backupRouter = Router()
export const logRouter = Router()

/** GET /api/reports */
reportRouter.get('/', async (_req, res) => {
  res.json(await getReport())
})

/** GET /api/reports/export.csv */
reportRouter.get('/export.csv', async (_req, res) => {
  const report = await getReport()
  const csv = toCsv(reportCsvRows(report))
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="relatorio-convites.csv"')
  res.send(csv)
})

/** GET /api/backups */
backupRouter.get('/', async (_req, res) => {
  const [backups, summary] = await Promise.all([listBackups(), backupsSummary()])
  res.json({ backups, ...summary })
})

/** POST /api/backups — cria cópia de segurança manual (snapshot de todos os repositórios). */
backupRouter.post('/', async (req, res) => {
  const auth = req.auth!
  const created = await createManualBackup(auth.user.username)
  res.status(201).json({ created, backups: await listBackups() })
})

/** POST /api/backups/restore — restaura um repositório a partir de uma cópia. */
backupRouter.post('/restore', async (req, res) => {
  const auth = req.auth!
  const { store, file } = (req.body ?? {}) as { store?: unknown; file?: unknown }
  const result = await restoreBackup(String(store ?? ''), String(file ?? ''), auth.user.username)
  res.json({ ok: true, ...result, backups: await listBackups() })
})

/** GET /api/logs?limit=100&type= */
logRouter.get('/', async (req, res) => {
  const limit = Math.max(1, Math.min(1000, Number(req.query.limit) || 150))
  const type = String(req.query.type ?? '').trim()
  if (!type || type === 'all') {
    res.json({ logs: await listLogs(limit) })
    return
  }
  const { logs } = await logsStore.read()
  const filtered = [...logs].reverse().filter((entry) => entry.type === type).slice(0, limit)
  res.json({ logs: filtered })
})
