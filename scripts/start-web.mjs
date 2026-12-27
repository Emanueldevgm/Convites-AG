#!/usr/bin/env node
/**
 * Arranca a versão web em modo produção a partilhar os MESMOS dados do Desktop:
 *   - storage/: %APPDATA%\com.manueljoelma.convites\storage
 *   - public/:  %APPDATA%\com.manueljoelma.convites\public
 *
 * Configuração opcional em %APPDATA%\com.manueljoelma.convites\config.json:
 * {
 *   "appUrl": "http://192.168.8.36:8787",
 *   "webPort": 8787
 * }
 *
 * Prioridade: variáveis de ambiente > config.json > valores por omissão.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptsDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(scriptsDir, '..')

function resolveAppDataDir() {
  if (process.env.CONVITES_APPDATA) return path.resolve(process.env.CONVITES_APPDATA)
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
    return path.join(base, 'com.manueljoelma.convites')
  }
  return path.join(os.homedir(), '.config', 'com.manueljoelma.convites')
}

const appDir = resolveAppDataDir()
const configPath = path.join(appDir, 'config.json')
let config = {}
try {
  config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
} catch (error) {
  if (error?.code !== 'ENOENT') {
    console.warn(`[web] Não foi possível ler ${configPath}: ${error.message}`)
  }
}

function pick(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') return value
  }
  return undefined
}

const port = Number(pick(process.env.PORT, config.webPort, 8787))
const appUrl = String(pick(process.env.APP_URL, config.appUrl, `http://localhost:${port}`)).replace(/\/+$/, '')
const storageDir = path.resolve(String(pick(process.env.STORAGE_DIR, config.storageDir, path.join(appDir, 'storage'))))
const publicDir = path.resolve(String(pick(process.env.PUBLIC_DIR, config.publicDir, path.join(appDir, 'public'))))
const serverScript = path.join(repoRoot, 'dist-server', 'index.js')

if (!fs.existsSync(serverScript)) {
  console.error('[web] Servidor não compilado. Execute primeiro: npm run build')
  process.exit(1)
}

fs.mkdirSync(storageDir, { recursive: true })
fs.mkdirSync(publicDir, { recursive: true })

const env = {
  ...process.env,
  PORT: String(port),
  APP_URL: appUrl,
  STORAGE_DIR: storageDir,
  PUBLIC_DIR: publicDir,
  APP_ROOT: repoRoot,
}

const extraOrigins = [
  process.env.EXTRA_ORIGINS,
  Array.isArray(config.extraOrigins) ? config.extraOrigins.join(',') : config.extraOrigins,
]
  .filter(Boolean)
  .join(',')
if (extraOrigins) env.EXTRA_ORIGINS = extraOrigins

console.log(`[web] A arrancar versão web em http://localhost:${port}`)
console.log(`[web] URL pública dos QR Codes (APP_URL): ${appUrl}`)
console.log(`[web] Dados partilhados com o Desktop: ${storageDir}`)

const child = spawn(process.execPath, [serverScript, '--prod'], {
  cwd: repoRoot,
  env,
  stdio: 'inherit',
})

const forwardSignal = (signal) => {
  if (child.exitCode === null && !child.killed) {
    try {
      child.kill(signal)
    } catch {
      /* ignorar */
    }
  }
}
process.on('SIGINT', () => forwardSignal('SIGINT'))
process.on('SIGTERM', () => forwardSignal('SIGTERM'))

child.on('error', (error) => {
  console.error(`[web] Falha ao iniciar o servidor: ${error.message}`)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) process.exit(0)
  process.exit(code ?? 1)
})
