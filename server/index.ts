import fs from 'node:fs/promises'
import { loadEnvFile } from './loadEnv.js'

// 1. Carregar .env antes de ler a configuração (config.ts lê process.env no momento do import)
const loaded = loadEnvFile()
if (loaded.length > 0) console.log(`[env] Variáveis carregadas: ${loaded.join(', ')}`)

const [
  { createApp },
  config,
  { ensureOwnerAccount, cleanupSessions },
  stores,
  { ensureBuiltInBackgrounds, ensurePublicTemplateAssets },
  templateService,
  guestService,
] = await Promise.all([
  import('./app.js'),
  import('./config.js'),
  import('./services/authService.js'),
  import('./services/stores.js'),
  import('./services/backgroundService.js'),
  import('./services/templateService.js'),
  import('./services/guestService.js'),
])

const { PORT, STORAGE_DIR, APP_URL, IS_PROD, PATHS } = config

async function ensureFile(store: { read: () => Promise<unknown>; replace: (data: any) => Promise<void> }, filePath: string) {
  try {
    await fs.access(filePath)
  } catch {
    const initial = await store.read()
    await store.replace(initial)
  }
}

async function bootstrap(): Promise<void> {
  await fs.mkdir(STORAGE_DIR, { recursive: true })
  await ensureFile(stores.eventStore, PATHS.event)
  await ensureFile(stores.guestsStore, PATHS.guests)
  await ensureFile(stores.invitationsStore, PATHS.invitations)
  await ensureFile(stores.templatesStore, PATHS.templates)
  await ensureFile(stores.logsStore, PATHS.logs)
  await ensureFile(stores.settingsStore, PATHS.settings)

  await ensurePublicTemplateAssets()
  await ensureBuiltInBackgrounds()
  const credentials = await ensureOwnerAccount()
  await templateService.ensureTemplatePreviews()
  const reconciled = await guestService.reconcileGuestStatuses()
  if (reconciled > 0) console.log(`[dados] ${reconciled} estado(s) de convidado reconciliado(s).`)
  await cleanupSessions()

  const app = createApp()

  const server = app.listen(PORT, () => {
    console.log('')
    console.log('  Plataforma de Convites — Manuel & Joelma')
    console.log(`  Modo: ${IS_PROD ? 'produção' : 'desenvolvimento'} | Porta: ${PORT}`)
    console.log(`  API: http://localhost:${PORT}/api`)
    console.log(`  Interface: ${IS_PROD ? `http://localhost:${PORT}` : 'http://localhost:5173'}`)
    console.log(`  URL pública dos QR Codes (APP_URL): ${APP_URL}`)
    console.log(`  Armazenamento: ${STORAGE_DIR}`)
    if (credentials) {
      console.log('')
      console.log(`  Conta de administrador criada na primeira execução (ver ${STORAGE_DIR}\\CREDENCIAIS-INICIAIS.txt).`)
    }
    console.log('')
  })

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`[erro] A porta ${PORT} já está em uso. Feche o outro processo ou defina PORT no ficheiro .env.`)
    } else {
      console.error('[erro] Falha no servidor HTTP:', error)
    }
    process.exit(1)
  })

  // Limpeza periódica de sessões expiradas
  const interval = setInterval(() => {
    void cleanupSessions().catch((error) => console.error('[sessões] Falha na limpeza:', error))
  }, 30 * 60 * 1000)
  interval.unref()

  let closing = false
  const shutdown = (signal: string) => {
    if (closing) return
    closing = true
    console.log(`\n[servidor] A encerrar (${signal})...`)
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 5000).unref()
  }
  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

await bootstrap()
