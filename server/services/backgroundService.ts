import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createCanvas, type CanvasRenderingContext2D as Ctx } from '@napi-rs/canvas'
import { PUBLIC_TEMPLATES_DIR, SOURCE_PUBLIC_TEMPLATES_DIR } from '../config.js'

const BUILT_IN_WIDTH = 1024
const BUILT_IN_HEIGHT = 1536
/** Escala dos fundos integrados para exportação 4K (2160×3240). */
const BUILT_IN_EXPORT_SCALE = 2160 / BUILT_IN_WIDTH

/**
 * Gerador programático dos fundos decorativos dos modelos integrados.
 * Não depende de imagens externas: os ficheiros PNG são criados localmente
 * e guardados em public/templates/<modelo>/background.png.
 */

type Palette = { light: string; mid: string; dark: string; outline: string }

const RED: Palette = { light: '#D23A46', mid: '#A21623', dark: '#5E070E', outline: 'rgba(60,4,9,0.55)' }
const DEEP_RED: Palette = { light: '#941C28', mid: '#6B0D17', dark: '#3C0409', outline: 'rgba(35,0,4,0.6)' }
const CREAM: Palette = { light: '#FFF7E6', mid: '#F1D9B2', dark: '#D2AB70', outline: 'rgba(140,100,50,0.45)' }
const BLUSH: Palette = { light: '#FBE4DF', mid: '#EFB9B1', dark: '#D48A82', outline: 'rgba(160,100,92,0.38)' }
const WHITE_PEONY: Palette = { light: '#FFFFFF', mid: '#FBF3E9', dark: '#E8D6C2', outline: 'rgba(170,140,110,0.35)' }

const GOLD_LEAF = { light: '#E0BD68', mid: '#B48D3E', dark: '#7A5C1D', outline: 'rgba(90,65,15,0.55)' }
const OLIVE_LEAF = { light: '#C4B15A', mid: '#97843A', dark: '#61541C', outline: 'rgba(70,60,15,0.55)' }
const SAGE_LEAF = { light: '#CBD6B6', mid: '#A3B491', dark: '#76896A', outline: 'rgba(80,100,70,0.4)' }

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function roundedRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

/* ------------------------------------------------------------------ */
/* Elementos botânicos                                                 */
/* ------------------------------------------------------------------ */

function drawLeaf(
  ctx: Ctx,
  x: number,
  y: number,
  length: number,
  width: number,
  angle: number,
  palette: { light: string; mid: string; dark: string; outline: string },
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const gradient = ctx.createLinearGradient(0, 0, length, 0)
  gradient.addColorStop(0, palette.dark)
  gradient.addColorStop(0.45, palette.mid)
  gradient.addColorStop(1, palette.light)
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(length * 0.22, -width * 0.9, length * 0.7, -width * 0.78, length, 0)
  ctx.bezierCurveTo(length * 0.7, width * 0.78, length * 0.22, width * 0.9, 0, 0)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = palette.outline
  ctx.lineWidth = 1.2
  ctx.stroke()

  // Nervura central e nervuras laterais
  ctx.strokeStyle = palette.outline
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(2, 0)
  ctx.quadraticCurveTo(length * 0.5, -width * 0.08, length * 0.95, 0)
  ctx.stroke()
  ctx.lineWidth = 0.7
  for (let i = 1; i <= 4; i += 1) {
    const t = i / 5
    const px = length * t
    const spread = width * 0.62 * Math.sin(t * Math.PI)
    ctx.beginPath()
    ctx.moveTo(px, 0)
    ctx.quadraticCurveTo(px + length * 0.06, -spread * 0.5, px + length * 0.11, -spread)
    ctx.moveTo(px, 0)
    ctx.quadraticCurveTo(px + length * 0.06, spread * 0.5, px + length * 0.11, spread)
    ctx.stroke()
  }
  ctx.restore()
}

function drawRose(ctx: Ctx, cx: number, cy: number, r: number, palette: Palette, rotation = 0): void {
  ctx.save()

  // Sombra suave
  const shadow = ctx.createRadialGradient(cx + r * 0.12, cy + r * 0.16, r * 0.2, cx + r * 0.12, cy + r * 0.16, r * 1.35)
  shadow.addColorStop(0, 'rgba(30, 8, 5, 0.28)')
  shadow.addColorStop(1, 'rgba(30, 8, 5, 0)')
  ctx.fillStyle = shadow
  ctx.beginPath()
  ctx.arc(cx + r * 0.12, cy + r * 0.16, r * 1.35, 0, Math.PI * 2)
  ctx.fill()

  const petal = (radius: number, angleOffset: number, count: number, lightBias: number) => {
    for (let i = 0; i < count; i += 1) {
      const angle = rotation + angleOffset + (i * Math.PI * 2) / count
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(angle)
      const gradient = ctx.createLinearGradient(0, -radius * 0.1, 0, -radius)
      gradient.addColorStop(0, palette.dark)
      gradient.addColorStop(0.5, palette.mid)
      gradient.addColorStop(1, blend(palette.mid, palette.light, lightBias))
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.bezierCurveTo(-radius * 0.72, -radius * 0.1, -radius * 0.72, -radius * 0.8, -radius * 0.16, -radius * 0.97)
      ctx.quadraticCurveTo(0, -radius * 1.06, radius * 0.16, -radius * 0.97)
      ctx.bezierCurveTo(radius * 0.72, -radius * 0.8, radius * 0.72, -radius * 0.1, 0, 0)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = palette.outline
      ctx.lineWidth = Math.max(0.9, r * 0.015)
      ctx.stroke()
      // Brilho na ponta da pétala
      ctx.strokeStyle = 'rgba(255,255,255,0.2)'
      ctx.lineWidth = Math.max(0.8, r * 0.012)
      ctx.beginPath()
      ctx.arc(0, 0, radius * 0.82, -Math.PI * 0.5 - 0.44, -Math.PI * 0.5 + 0.44)
      ctx.stroke()
      ctx.restore()
    }
  }

  petal(r, 0, 6, 0.35)
  petal(r * 0.78, Math.PI / 7, 6, 0.5)
  petal(r * 0.56, Math.PI / 5, 5, 0.62)
  petal(r * 0.36, Math.PI / 9, 5, 0.72)

  // Centro em espiral
  const centerRadius = r * 0.24
  const centerGradient = ctx.createRadialGradient(cx - centerRadius * 0.3, cy - centerRadius * 0.3, 1, cx, cy, centerRadius * 1.25)
  centerGradient.addColorStop(0, palette.light)
  centerGradient.addColorStop(0.55, palette.mid)
  centerGradient.addColorStop(1, palette.dark)
  ctx.fillStyle = centerGradient
  ctx.beginPath()
  ctx.arc(cx, cy, centerRadius, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = palette.outline
  ctx.lineWidth = Math.max(1, r * 0.028)
  ctx.lineCap = 'round'
  for (let turns = 0; turns < 3; turns += 1) {
    const start = rotation + turns * 2.1
    const radius = centerRadius * (0.85 - turns * 0.17)
    ctx.beginPath()
    ctx.arc(cx, cy, radius, start, start + Math.PI * 1.25)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = Math.max(0.8, r * 0.015)
  ctx.beginPath()
  ctx.arc(cx, cy, centerRadius * 0.62, rotation - 0.6, rotation + 0.9)
  ctx.stroke()
  ctx.restore()
}

function blend(hexA: string, hexB: string, t: number): string {
  const parse = (hex: string): [number, number, number] => {
    const normalized = hex.replace('#', '')
    const full = normalized.length === 3 ? normalized.split('').map((c) => c + c).join('') : normalized
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
  }
  const a = parse(hexA)
  const b = parse(hexB)
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}

function drawTinyBlossom(ctx: Ctx, cx: number, cy: number, r: number, palette: Palette, rotation = 0): void {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rotation)
  for (let i = 0; i < 5; i += 1) {
    ctx.save()
    ctx.rotate((i * Math.PI * 2) / 5)
    const gradient = ctx.createRadialGradient(0, -r * 0.55, r * 0.1, 0, -r * 0.55, r * 0.62)
    gradient.addColorStop(0, palette.light)
    gradient.addColorStop(1, palette.mid)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.ellipse(0, -r * 0.55, r * 0.42, r * 0.62, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  ctx.fillStyle = '#D9A441'
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawSprig(
  ctx: Ctx,
  x: number,
  y: number,
  angle: number,
  length: number,
  leafPalette: { light: string; mid: string; dark: string; outline: string },
  leafSize = 26,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.strokeStyle = leafPalette.dark
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(length * 0.5, length * 0.08, length, 0)
  ctx.stroke()
  const count = Math.max(3, Math.round(length / 24))
  for (let i = 1; i <= count; i += 1) {
    const t = i / (count + 0.5)
    const px = length * t
    const py = Math.sin(t * Math.PI) * length * 0.05
    const size = leafSize * (0.65 + 0.4 * Math.sin(t * Math.PI))
    drawLeaf(ctx, px, py, size, size * 0.42, -0.95 + t * 0.2, leafPalette)
    drawLeaf(ctx, px, py, size, size * 0.42, 0.95 - t * 0.2, leafPalette)
  }
  drawLeaf(ctx, length, 0, leafSize * 0.9, leafSize * 0.36, 0, leafPalette)
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Papel, moldura, cetim                                               */
/* ------------------------------------------------------------------ */

function drawPaper(ctx: Ctx, w: number, h: number, top: string, bottom: string, seed: number): void {
  const base = ctx.createLinearGradient(0, 0, w * 0.25, h)
  base.addColorStop(0, top)
  base.addColorStop(1, bottom)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)

  const rand = mulberry32(seed)
  // Grão subtil
  for (let i = 0; i < 1600; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const radius = 0.6 + rand() * 2.6
    const warm = rand() > 0.5 ? '150, 115, 60' : '255, 255, 255'
    ctx.fillStyle = `rgba(${warm}, ${0.015 + rand() * 0.03})`
    ctx.beginPath()
    ctx.ellipse(x, y, radius, radius * (0.5 + rand()), rand() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  // Manchas suaves de papel envelhecido
  for (let i = 0; i < 7; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const radius = 140 + rand() * 220
    const blot = ctx.createRadialGradient(x, y, 0, x, y, radius)
    blot.addColorStop(0, 'rgba(176, 136, 78, 0.05)')
    blot.addColorStop(1, 'rgba(176, 136, 78, 0)')
    ctx.fillStyle = blot
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  // Vinheta
  const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.75)
  vignette.addColorStop(0, 'rgba(90, 55, 20, 0)')
  vignette.addColorStop(1, 'rgba(90, 55, 20, 0.13)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)
}

function drawFrame(ctx: Ctx, w: number, h: number, colors: { outer: string; inner: string; hairline: string }, inset = 22): void {
  ctx.save()
  ctx.strokeStyle = colors.outer
  ctx.lineWidth = 4.5
  roundedRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, 28)
  ctx.stroke()

  ctx.strokeStyle = colors.inner
  ctx.lineWidth = 1.6
  roundedRectPath(ctx, inset + 11, inset + 11, w - (inset + 11) * 2, h - (inset + 11) * 2, 20)
  ctx.stroke()

  ctx.strokeStyle = colors.hairline
  ctx.lineWidth = 0.8
  roundedRectPath(ctx, inset + 20, inset + 20, w - (inset + 20) * 2, h - (inset + 20) * 2, 14)
  ctx.stroke()

  // Pequenos losangos nos cantos internos
  for (const [cx, cy] of [
    [inset + 20, inset + 20],
    [w - inset - 20, inset + 20],
    [inset + 20, h - inset - 20],
    [w - inset - 20, h - inset - 20],
  ] as Array<[number, number]>) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = colors.inner
    ctx.fillRect(-4, -4, 8, 8)
    ctx.restore()
  }
  ctx.restore()
}

function drawSilk(ctx: Ctx, variant: 'top-right' | 'bottom-left', w: number, h: number): void {
  ctx.save()
  if (variant === 'bottom-left') {
    const bands: Array<{ c1: number; c2: number; cx1: number; cy1: number; cx2: number; cy2: number; ex: number; ey: number; width: number; stops: Array<[number, string]> }> = [
      {
        c1: -60,
        c2: h - 60,
        cx1: 40,
        cy1: h - 60,
        cx2: 130,
        cy2: h - 10,
        ex: 250,
        ey: h + 10,
        width: 86,
        stops: [
          [0, '#4E070D'],
          [0.45, '#8F1420'],
          [0.7, '#B62230'],
          [1, '#5A0A10'],
        ],
      },
      {
        c1: -40,
        c2: h + 10,
        cx1: 50,
        cy1: h - 20,
        cx2: 120,
        cy2: h + 10,
        ex: 210,
        ey: h + 10,
        width: 62,
        stops: [
          [0, '#7A0E18'],
          [0.4, '#C02735'],
          [0.55, '#E15760'],
          [0.7, '#A81B28'],
          [1, '#4E070D'],
        ],
      },
      {
        c1: -30,
        c2: h - 110,
        cx1: 10,
        cy1: h - 120,
        cx2: 40,
        cy2: h - 60,
        ex: 70,
        ey: h + 10,
        width: 46,
        stops: [
          [0, '#5E0A12'],
          [0.5, '#A71D2A'],
          [0.62, '#D94852'],
          [0.8, '#8C1420'],
          [1, '#4A070C'],
        ],
      },
    ]
    for (const band of bands) {
      const gradient = ctx.createLinearGradient(0, 0, w * 0.28, h)
      band.stops.forEach(([offset, color]) => gradient.addColorStop(offset, color))
      ctx.strokeStyle = gradient
      ctx.lineWidth = band.width
      ctx.lineCap = 'round'
      ctx.shadowColor = 'rgba(30, 5, 5, 0.35)'
      ctx.shadowBlur = 18
      ctx.shadowOffsetY = 6
      ctx.beginPath()
      ctx.moveTo(band.c1, band.c2)
      ctx.bezierCurveTo(band.cx1, band.cy1, band.cx2, band.cy2, band.ex, band.ey)
      ctx.stroke()
      ctx.shadowColor = 'transparent'
      // Brilho do cetim
      ctx.strokeStyle = 'rgba(255, 190, 190, 0.28)'
      ctx.lineWidth = Math.max(3, band.width * 0.1)
      ctx.beginPath()
      ctx.moveTo(band.c1 + 6, band.c2 - band.width * 0.25)
      ctx.bezierCurveTo(
        band.cx1 + 6,
        band.cy1 - band.width * 0.25,
        band.cx2 + 6,
        band.cy2 - band.width * 0.25,
        band.ex,
        band.ey - band.width * 0.25,
      )
      ctx.stroke()
    }
  } else {
    const bands: Array<{ sx: number; sy: number; cx1: number; cy1: number; cx2: number; cy2: number; ex: number; ey: number; width: number; stops: Array<[number, string]> }> = [
      {
        sx: w + 50,
        sy: 10,
        cx1: w - 40,
        cy1: 90,
        cx2: w - 70,
        cy2: 150,
        ex: w - 190,
        ey: 168,
        width: 82,
        stops: [
          [0, '#B62230'],
          [0.35, '#7A0E18'],
          [0.7, '#4E070D'],
          [1, '#6A0B13'],
        ],
      },
      {
        sx: w + 60,
        sy: 70,
        cx1: w - 20,
        cy1: 150,
        cx2: w - 50,
        cy2: 210,
        ex: w - 160,
        ey: 228,
        width: 60,
        stops: [
          [0, '#E15760'],
          [0.25, '#B62230'],
          [0.65, '#7A0E18'],
          [1, '#4E070D'],
        ],
      },
      {
        sx: w + 30,
        sy: -40,
        cx1: w - 60,
        cy1: 30,
        cx2: w - 40,
        cy2: 80,
        ex: w - 120,
        ey: 96,
        width: 42,
        stops: [
          [0, '#8C1420'],
          [0.5, '#CA2F3C'],
          [0.62, '#E86A72'],
          [0.8, '#9A1824'],
          [1, '#5A0A10'],
        ],
      },
    ]
    for (const band of bands) {
      const gradient = ctx.createLinearGradient(w, 0, w - 220, 220)
      band.stops.forEach(([offset, color]) => gradient.addColorStop(offset, color))
      ctx.strokeStyle = gradient
      ctx.lineWidth = band.width
      ctx.lineCap = 'round'
      ctx.shadowColor = 'rgba(30, 5, 5, 0.35)'
      ctx.shadowBlur = 18
      ctx.shadowOffsetY = 6
      ctx.beginPath()
      ctx.moveTo(band.sx, band.sy)
      ctx.bezierCurveTo(band.cx1, band.cy1, band.cx2, band.cy2, band.ex, band.ey)
      ctx.stroke()
      ctx.shadowColor = 'transparent'
      ctx.strokeStyle = 'rgba(255, 200, 200, 0.26)'
      ctx.lineWidth = Math.max(3, band.width * 0.1)
      ctx.beginPath()
      ctx.moveTo(band.sx, band.sy - band.width * 0.22)
      ctx.bezierCurveTo(
        band.cx1,
        band.cy1 - band.width * 0.22,
        band.cx2,
        band.cy2 - band.width * 0.22,
        band.ex,
        band.ey - band.width * 0.22,
      )
      ctx.stroke()
    }
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Modelo 01                                                           */
/* ------------------------------------------------------------------ */

function renderModelo01(scale = 1): Buffer {
  const W = BUILT_IN_WIDTH
  const H = BUILT_IN_HEIGHT
  const canvas = createCanvas(Math.round(W * scale), Math.round(H * scale))
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  drawPaper(ctx, W, H, '#FDF8EC', '#F8EFDE', 20270130)
  drawFrame(ctx, W, H, { outer: '#C09A4C', inner: '#C9A862', hairline: 'rgba(180,140,70,0.45)' })

  // Divisórias verticais das três colunas (data / horário / local)
  for (const x of [366, 658]) {
    const line = ctx.createLinearGradient(0, 824, 0, 1020)
    line.addColorStop(0, 'rgba(194,154,75,0)')
    line.addColorStop(0.15, 'rgba(194,154,75,0.85)')
    line.addColorStop(0.85, 'rgba(194,154,75,0.85)')
    line.addColorStop(1, 'rgba(194,154,75,0)')
    ctx.strokeStyle = line
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(x, 826)
    ctx.lineTo(x, 1020)
    ctx.stroke()
  }

  drawSilk(ctx, 'top-right', W, H)
  drawSilk(ctx, 'bottom-left', W, H)

  /* -------- Canto superior esquerdo -------- */
  drawLeaf(ctx, 110, 148, 132, 36, -0.55, OLIVE_LEAF)
  drawLeaf(ctx, 96, 148, 142, 38, 0.28, GOLD_LEAF)
  drawLeaf(ctx, 70, 150, 122, 34, 1.2, OLIVE_LEAF)
  drawLeaf(ctx, 140, 78, 104, 30, -0.95, GOLD_LEAF)
  drawLeaf(ctx, 42, 130, 94, 28, 2.5, GOLD_LEAF)
  drawSprig(ctx, 176, 90, -0.35, 86, GOLD_LEAF, 24)
  drawSprig(ctx, 100, 170, 0.75, 78, OLIVE_LEAF, 22)

  drawRose(ctx, 82, 104, 74, RED, 0.25)
  drawRose(ctx, 176, 58, 46, CREAM, 0.9)
  drawRose(ctx, 38, 196, 47, DEEP_RED, 1.2)
  drawRose(ctx, 210, 132, 29, CREAM, 0.4)
  drawRose(ctx, 136, 196, 26, DEEP_RED, 0.6)
  drawTinyBlossom(ctx, 238, 62, 14, CREAM, 0.3)
  drawTinyBlossom(ctx, 154, 28, 11, CREAM, 0.8)
  drawTinyBlossom(ctx, 252, 172, 10, CREAM, 0.1)
  drawTinyBlossom(ctx, 28, 132, 10, CREAM, 0.5)

  /* -------- Canto inferior direito -------- */
  drawLeaf(ctx, 930, 1440, 118, 32, -2.4, GOLD_LEAF)
  drawLeaf(ctx, 960, 1360, 104, 30, -1.75, OLIVE_LEAF)
  drawLeaf(ctx, 900, 1488, 100, 28, 2.85, OLIVE_LEAF)
  drawLeaf(ctx, 978, 1432, 92, 26, -0.45, GOLD_LEAF)
  drawLeaf(ctx, 962, 1280, 86, 24, -1.35, GOLD_LEAF)
  drawSprig(ctx, 966, 1380, -1.15, 76, GOLD_LEAF, 22)
  drawSprig(ctx, 936, 1478, 2.75, 68, OLIVE_LEAF, 20)

  drawRose(ctx, 966, 1452, 62, RED, 0.1)
  drawRose(ctx, 898, 1496, 40, CREAM, 0.7)
  drawRose(ctx, 986, 1352, 38, DEEP_RED, 1.4)
  drawRose(ctx, 994, 1478, 28, CREAM, 0.3)
  drawRose(ctx, 912, 1384, 24, DEEP_RED, 0.9)
  drawTinyBlossom(ctx, 1000, 1284, 12, CREAM, 0.2)
  drawTinyBlossom(ctx, 928, 1330, 10, CREAM, 0.7)
  drawTinyBlossom(ctx, 982, 1508, 9, CREAM, 0.5)

  return canvas.toBuffer('image/png')
}

/* ------------------------------------------------------------------ */
/* Modelo 02                                                           */
/* ------------------------------------------------------------------ */

function renderModelo02(scale = 1): Buffer {
  const W = BUILT_IN_WIDTH
  const H = BUILT_IN_HEIGHT
  const canvas = createCanvas(Math.round(W * scale), Math.round(H * scale))
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  drawPaper(ctx, W, H, '#FFFDFA', '#FBF5EC', 20270131)
  drawFrame(ctx, W, H, { outer: '#C9AE84', inner: '#DCC5A2', hairline: 'rgba(190,160,120,0.4)' }, 24)

  /* -------- Canto superior esquerdo -------- */
  drawLeaf(ctx, 112, 142, 120, 34, -0.5, SAGE_LEAF)
  drawLeaf(ctx, 92, 146, 124, 34, 0.4, SAGE_LEAF)
  drawLeaf(ctx, 66, 148, 102, 28, 1.25, SAGE_LEAF)
  drawSprig(ctx, 150, 84, -0.42, 88, SAGE_LEAF, 24)
  drawSprig(ctx, 90, 168, 0.9, 72, SAGE_LEAF, 20)

  drawRose(ctx, 86, 102, 64, BLUSH, 0.5)
  drawRose(ctx, 170, 60, 42, WHITE_PEONY, 0.2)
  drawRose(ctx, 38, 190, 34, BLUSH, 1.1)
  drawRose(ctx, 204, 130, 24, WHITE_PEONY, 0.8)
  drawTinyBlossom(ctx, 232, 54, 12, WHITE_PEONY, 0.4)
  drawTinyBlossom(ctx, 152, 152, 10, BLUSH, 0.2)
  drawTinyBlossom(ctx, 26, 130, 9, WHITE_PEONY, 0.6)

  /* -------- Canto inferior direito -------- */
  drawLeaf(ctx, 926, 1444, 112, 30, -2.35, SAGE_LEAF)
  drawLeaf(ctx, 956, 1372, 100, 28, -1.65, SAGE_LEAF)
  drawLeaf(ctx, 904, 1486, 92, 26, 2.9, SAGE_LEAF)
  drawSprig(ctx, 970, 1388, -1.05, 76, SAGE_LEAF, 22)
  drawSprig(ctx, 932, 1474, 2.7, 64, SAGE_LEAF, 19)

  drawRose(ctx, 952, 1456, 58, WHITE_PEONY, 0.2)
  drawRose(ctx, 886, 1494, 38, BLUSH, 0.9)
  drawRose(ctx, 982, 1372, 34, BLUSH, 0.5)
  drawRose(ctx, 986, 1490, 24, WHITE_PEONY, 0.1)
  drawTinyBlossom(ctx, 1004, 1296, 11, BLUSH, 0.3)
  drawTinyBlossom(ctx, 924, 1344, 9, WHITE_PEONY, 0.7)

  return canvas.toBuffer('image/png')
}

const BUILDERS: Record<string, (scale?: number) => Buffer> = {
  'modelo-01': renderModelo01,
  'modelo-02': renderModelo02,
}

/**
 * Copia os modelos públicos fornecidos com a aplicação para o diretório público
 * gravável (ex.: %APPDATA% no desktop) sem sobrescrever ficheiros existentes.
 */
export async function ensurePublicTemplateAssets(): Promise<void> {
  const source = path.resolve(SOURCE_PUBLIC_TEMPLATES_DIR)
  const destination = path.resolve(PUBLIC_TEMPLATES_DIR)
  if (source === destination) return
  await fs.mkdir(destination, { recursive: true })
  let entries: Dirent[]
  try {
    entries = await fs.readdir(source, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('personalizado-')) continue
    await fs.cp(path.join(source, entry.name), path.join(destination, entry.name), {
      recursive: true,
      force: false,
      errorOnExist: false,
    })
  }
}

/** Garante que os fundos dos modelos integrados existem em public/templates (4K). */
export async function ensureBuiltInBackgrounds(options: { force?: boolean } = {}): Promise<void> {
  for (const [id, build] of Object.entries(BUILDERS)) {
    const dir = path.join(PUBLIC_TEMPLATES_DIR, id)
    const file = path.join(dir, 'background.png')
    let exists = false
    if (!options.force) {
      try {
        await fs.access(file)
        exists = true
      } catch {
        exists = false
      }
    }
    if (exists) continue
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(file, build(BUILT_IN_EXPORT_SCALE))
  }
}

/** Gera novamente os fundos integrados (script de manutenção). */
export async function regenerateBuiltInBackgrounds(): Promise<void> {
  await ensureBuiltInBackgrounds({ force: true })
}
