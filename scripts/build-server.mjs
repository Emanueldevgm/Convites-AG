/**
 * Compila o servidor Express/TypeScript para dist-server/index.js usando esbuild.
 * Uso: node scripts/build-server.mjs
 */
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Só o módulo nativo do canvas fica externo; as restantes dependências do
// servidor são incluídas no bundle para o desktop funcionar sem node_modules extra.
const external = ['@napi-rs/canvas', 'node:*']

await build({
  entryPoints: [path.join(root, 'server', 'index.ts')],
  outfile: path.join(root, 'dist-server', 'index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'bundle',
  external,
  sourcemap: false,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
  banner: {
    js: [
      "import { createRequire as __createRequire } from 'node:module';",
      "import { fileURLToPath as __fileURLToPath } from 'node:url';",
      "import { dirname as __dirnameOf } from 'node:path';",
      'const require = __createRequire(import.meta.url);',
    ].join('\n'),
  },
})
console.log('Servidor compilado em dist-server/index.js')
