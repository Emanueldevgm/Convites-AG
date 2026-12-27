import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const resources = path.join(root, 'src-tauri', 'resources')
const runtimeDir = path.join(resources, 'runtime')
const nodeExe = path.join(runtimeDir, 'node.exe')

if (!fs.existsSync(nodeExe)) {
  throw new Error('Runtime Node portátil em falta: src-tauri/resources/runtime/node.exe')
}

function copyDirectory(source, destination, options = {}) {
  if (!fs.existsSync(source)) {
    throw new Error(`Diretório obrigatório em falta: ${source}`)
  }
  fs.rmSync(destination, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.cpSync(source, destination, {
    recursive: true,
    dereference: true,
    filter: options.filter,
  })
}

const nodeModules = path.join(root, 'node_modules')

copyDirectory(path.join(root, 'dist-server'), path.join(resources, 'dist-server'))
// Não empacotar modelos personalizados criados localmente no painel.
copyDirectory(path.join(root, 'public'), path.join(resources, 'public'), {
  filter: (src) => src === path.join(root, 'public') || !path.basename(src).startsWith('personalizado-'),
})
copyDirectory(path.join(root, 'dist'), path.join(resources, 'dist'))
copyDirectory(
  path.join(root, 'server', 'assets', 'fonts'),
  path.join(resources, 'server', 'assets', 'fonts'),
)

// Dependências nativas do servidor necessárias em runtime (o resto vai no bundle).
copyDirectory(
  path.join(nodeModules, '@napi-rs', 'canvas'),
  path.join(resources, 'node_modules', '@napi-rs', 'canvas'),
)
copyDirectory(
  path.join(nodeModules, '@napi-rs', 'canvas-win32-x64-msvc'),
  path.join(resources, 'node_modules', '@napi-rs', 'canvas-win32-x64-msvc'),
)

console.log('[desktop] Recursos preparados em src-tauri/resources')
console.log(`[desktop] Node portátil: ${nodeExe}`)
