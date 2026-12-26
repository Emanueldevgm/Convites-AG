/**
 * Gera os ícones PNG da PWA (192, 512, maskable 512 e apple-touch-icon 180)
 * a partir do mesmo motivo do favicon: monograma "M&J" em vinho e ouro.
 *
 * Uso: npm run icons
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.resolve(__dirname, '..', 'public', 'icons')
fs.mkdirSync(outDir, { recursive: true })

const FONT = 'PwaSerif'
const fontCandidates = [
  'C:/Windows/Fonts/georgiai.ttf',
  'C:/Windows/Fonts/georgiaz.ttf',
  'C:/Windows/Fonts/timesi.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSerif-BoldItalic.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf',
  '/System/Library/Fonts/Supplemental/Georgia Italic.ttf',
]

let fontReady = false
for (const candidate of fontCandidates) {
  if (fs.existsSync(candidate)) {
    fontReady = GlobalFonts.registerFromPath(candidate, FONT)
    if (fontReady) break
  }
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function drawIcon(size, { maskable = false, fullBleed = false } = {}) {
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')

  // Fundo transparente (ícones "any" têm cantos arredondados; maskable/apple são full-bleed)
  if (!maskable && !fullBleed) {
    ctx.clearRect(0, 0, size, size)
  }

  const gradient = ctx.createLinearGradient(0, 0, size, size)
  gradient.addColorStop(0, '#8F2532')
  gradient.addColorStop(0.55, '#7A1F2B')
  gradient.addColorStop(1, '#5A1320')

  ctx.save()
  if (!fullBleed && !maskable) {
    roundedRect(ctx, 0, 0, size, size, size * 0.22)
    ctx.clip()
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)

  // Brilho subtil no topo
  const glow = ctx.createRadialGradient(size * 0.22, size * 0.16, 0, size * 0.22, size * 0.16, size * 0.7)
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.16)')
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)
  ctx.restore()

  // Moldura dourada
  const inset = size * (maskable ? 0.12 : 0.085)
  const stroke = Math.max(1, size * 0.02)
  ctx.save()
  ctx.strokeStyle = 'rgba(216, 183, 108, 0.88)'
  ctx.lineWidth = stroke
  roundedRect(ctx, inset, inset, size - inset * 2, size - inset * 2, size * 0.16)
  ctx.stroke()
  ctx.restore()

  // Monograma M&J
  const baseSize = size * (maskable ? 0.3 : 0.34)
  const maxWidth = size * (maskable ? 0.58 : 0.68)
  let fontSize = baseSize
  ctx.font = `italic 700 ${fontSize}px ${fontReady ? FONT : 'Georgia, "Times New Roman", serif'}`
  let metrics = ctx.measureText('M&J')
  if (metrics.width > maxWidth) {
    fontSize *= maxWidth / metrics.width
    ctx.font = `italic 700 ${fontSize}px ${fontReady ? FONT : 'Georgia, "Times New Roman", serif'}`
  }

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#F3E6C8'
  ctx.shadowColor = 'rgba(30, 6, 10, 0.45)'
  ctx.shadowBlur = size * 0.025
  ctx.shadowOffsetY = size * 0.015
  ctx.fillText('M&J', size / 2, size * 0.525)

  // Filete inferior discreto
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  const ruleWidth = Math.min(metrics.width, maxWidth) * 0.55
  ctx.fillStyle = 'rgba(216, 183, 108, 0.85)'
  ctx.fillRect((size - ruleWidth) / 2, size * (maskable ? 0.69 : 0.7), ruleWidth, Math.max(1, size * 0.012))
  ctx.restore()

  return canvas.toBuffer('image/png')
}

const outputs = [
  { file: 'icon-192.png', size: 192, options: {} },
  { file: 'icon-512.png', size: 512, options: {} },
  { file: 'icon-maskable-512.png', size: 512, options: { maskable: true } },
  { file: 'apple-touch-icon.png', size: 180, options: { fullBleed: true } },
]

for (const { file, size, options } of outputs) {
  const buffer = drawIcon(size, options)
  fs.writeFileSync(path.join(outDir, file), buffer)
  console.log(`[icons] ${file} (${size}x${size}, ${buffer.length} bytes)`)
}

console.log(`[icons] Fonte registada: ${fontReady ? 'sim' : 'não (fallback Georgia)'}`)
