import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../lib/errors.js'

/** Rota de API inexistente → 404 JSON. */
export function apiNotFound(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Recurso não encontrado.', code: 'not_found' })
}

interface BodyParserError extends Error {
  status?: number
  statusCode?: number
  type?: string
}

/** Middleware central de erros: nunca expõe detalhes internos em produção. */
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  void _next
  if (res.headersSent) {
    res.end()
    return
  }

  if (error instanceof AppError) {
    res.status(error.status).json({ error: error.message, code: error.code })
    return
  }

  const maybe = error as BodyParserError
  if (maybe && (maybe.type === 'entity.parse.failed' || error instanceof SyntaxError)) {
    res.status(400).json({ error: 'Corpo do pedido inválido (JSON malformado).', code: 'invalid_json' })
    return
  }
  if (maybe && maybe.type === 'entity.too.large') {
    res.status(413).json({ error: 'O pedido excede o tamanho máximo permitido.', code: 'payload_too_large' })
    return
  }

  const status = typeof maybe?.status === 'number' ? maybe.status : typeof maybe?.statusCode === 'number' ? maybe.statusCode : 500
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: 'Pedido inválido.', code: 'bad_request' })
    return
  }

  console.error(`[api] Erro não tratado em ${req.method} ${req.path}:`, error)
  res.status(500).json({ error: 'Ocorreu um erro interno no servidor. Tente novamente.', code: 'internal_error' })
}
