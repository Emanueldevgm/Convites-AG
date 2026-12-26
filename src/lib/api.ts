/** Cliente HTTP central da aplicação (cookies HttpOnly + proteção CSRF). */

let csrfToken: string | null = null

export function setCsrfToken(token: string | null): void {
  csrfToken = token
}

export function getCsrfToken(): string | null {
  return csrfToken
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly retryAfter: number | undefined

  constructor(status: number, message: string, code?: string, retryAfter?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  /** Não disparar o evento global de sessão expirada (ex.: verificação inicial /me). */
  silentAuth?: boolean
  headers?: Record<string, string>
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

async function toApiError(response: Response): Promise<ApiError> {
  let message = `O pedido falhou (${response.status}).`
  let code: string | undefined
  let retryAfter: number | undefined
  const headerRetry = response.headers.get('Retry-After')
  if (headerRetry) {
    const n = Number(headerRetry)
    if (Number.isFinite(n)) retryAfter = n
  }
  try {
    const text = await response.text()
    if (text) {
      try {
        const data = JSON.parse(text) as { error?: string; message?: string; code?: string; retryAfter?: number }
        message = data.error || data.message || message
        code = data.code
        if (typeof data.retryAfter === 'number') retryAfter = data.retryAfter
      } catch {
        if (text.length < 300 && !text.trim().startsWith('<')) message = text
      }
    }
  } catch {
    /* ignorar */
  }
  return new ApiError(response.status, message, code, retryAfter)
}

async function rawFetch(path: string, options: RequestOptions = {}): Promise<Response> {
  const method = (options.method ?? (options.body !== undefined ? 'POST' : 'GET')).toUpperCase()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'fetch',
    ...(options.headers ?? {}),
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (MUTATING.has(method) && csrfToken) headers['X-CSRF-Token'] = csrfToken

  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    throw new ApiError(0, 'Não foi possível contactar o servidor. Verifique a ligação e tente novamente.', 'network_error')
  }

  if (!response.ok) {
    const apiError = await toApiError(response)
    const isAuthEndpoint = path.startsWith('/api/auth/')
    if (response.status === 401 && !isAuthEndpoint && !options.silentAuth) {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'))
    }
    throw apiError
  }
  return response
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await rawFetch(path, options)
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError(response.status, 'Resposta inválida do servidor.', 'invalid_response')
  }
}

export const apiGet = <T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
  apiRequest<T>(path, { ...options, method: 'GET' })

export const apiPost = <T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
  apiRequest<T>(path, { ...options, method: 'POST', body: body ?? {} })

export const apiPut = <T>(path: string, body: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
  apiRequest<T>(path, { ...options, method: 'PUT', body })

export const apiDelete = <T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
  apiRequest<T>(path, { ...options, method: 'DELETE' })

/** Obtém uma resposta binária (imagem PNG, ZIP, CSV) com a sessão e CSRF corretos. */
export async function apiBlob(
  path: string,
  options: Omit<RequestOptions, 'headers'> & { headers?: Record<string, string> } = {},
): Promise<{ blob: Blob; filename: string | null }> {
  const response = await rawFetch(path, {
    ...options,
    headers: { Accept: '*/*', ...(options.headers ?? {}) },
  })
  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') ?? ''
  let filename: string | null = null
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  if (utf8) {
    try {
      filename = decodeURIComponent(utf8[1])
    } catch {
      filename = utf8[1]
    }
  } else if (plain) {
    filename = plain[1]
  }
  return { blob, filename }
}

/** Cria um URL temporário para uma imagem obtida via API autenticada. */
export async function apiObjectUrl(
  path: string,
  options: Omit<RequestOptions, 'headers'> & { headers?: Record<string, string> } = {},
): Promise<string> {
  const { blob } = await apiBlob(path, { ...options, headers: { Accept: 'image/png,image/*' } })
  return URL.createObjectURL(blob)
}

/** Descarrega um Blob com um nome de ficheiro. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** Descarrega um recurso GET autenticado (CSV, PNG, etc.). */
export async function downloadFromApi(path: string, fallbackFilename: string): Promise<void> {
  const { blob, filename } = await apiBlob(path, { method: 'GET' })
  downloadBlob(blob, filename || fallbackFilename)
}

/** Descarrega um recurso POST autenticado (ex.: ZIP de convites, pré-visualização). */
export async function downloadPostFromApi(path: string, body: unknown, fallbackFilename: string): Promise<void> {
  const { blob, filename } = await apiBlob(path, { method: 'POST', body })
  downloadBlob(blob, filename || fallbackFilename)
}

/** Lê um ficheiro do computador como Data URL (base64). */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Não foi possível ler o ficheiro selecionado.'))
    reader.readAsDataURL(file)
  })
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Ocorreu um erro inesperado.'
}
