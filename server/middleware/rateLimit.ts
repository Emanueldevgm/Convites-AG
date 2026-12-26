import type { NextFunction, Request, Response } from 'express'

interface Bucket {
  hits: number[]
}

/**
 * Limitador de taxa em memória (janela deslizante) por IP e por rota.
 * Suficiente para uma instância única com persistência em ficheiros JSON.
 */
export function createRateLimit(options: { windowMs: number; max: number; keyPrefix: string; message?: string }) {
  const buckets = new Map<string, Bucket>()
  let lastSweep = Date.now()

  const sweep = (now: number) => {
    if (now - lastSweep < 60_000) return
    lastSweep = now
    for (const [key, bucket] of buckets) {
      if (bucket.hits.every((t) => now - t >= options.windowMs)) buckets.delete(key)
    }
  }

  return function rateLimit(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now()
    sweep(now)
    const ip = req.ip || req.socket.remoteAddress || 'desconhecido'
    const key = `${options.keyPrefix}|${ip}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { hits: [] }
      buckets.set(key, bucket)
    }
    bucket.hits = bucket.hits.filter((t) => now - t < options.windowMs)
    if (bucket.hits.length >= options.max) {
      const oldest = bucket.hits[0] ?? now
      const retryAfter = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000))
      res.setHeader('Retry-After', String(retryAfter))
      res.status(429).json({
        error: options.message ?? `Demasiados pedidos. Tente novamente dentro de ${retryAfter} segundo(s).`,
        code: 'rate_limited',
        retryAfter,
      })
      return
    }
    bucket.hits.push(now)
    next()
  }
}
