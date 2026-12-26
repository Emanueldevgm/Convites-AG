/* eslint-disable no-restricted-globals */
/**
 * Service Worker — PWA "M&J Convites"
 *
 * Regras de privacidade:
 * - NUNCA cacheia pedidos de API autenticada (/api/*), com exceção de
 *   /api/public/event (dados públicos do evento, sem convidados nem tokens).
 * - Páginas SPA (navegações) usam rede primeiro; em falha serve o shell "/" em cache.
 * - Recursos estáticos e imagens públicas (/assets, /templates, /icons) usam cache primeiro.
 * - Não cacheia respostas não-GET, outros domínios ou respostas de erro.
 */

const VERSION = 'v1'
const CACHE_NAME = `mj-convites-${VERSION}`
const SHELL_URL = '/'
const CORE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
]
const MAX_STATIC_BYTES = 8 * 1024 * 1024

function isCacheableAssetRequest(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/templates/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/manifest.webmanifest'
  )
}

async function putInCache(cache, request, response) {
  if (!response || !response.ok) return
  const type = response.type
  if (type !== 'basic' && type !== 'default') return
  const length = Number(response.headers.get('content-length') || '0')
  if (length > MAX_STATIC_BYTES) return
  try {
    await cache.put(request, response.clone())
  } catch {
    /* quota excedida: ignorar sem quebrar a aplicação */
  }
}

async function fetchAndCache(url, cache) {
  try {
    const response = await fetch(new Request(url, { cache: 'reload' }))
    if (response.ok) await putInCache(cache, new Request(url), response)
    return response
  } catch {
    return null
  }
}

/* --------------------------------- Instalação -------------------------------- */

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      await Promise.all(
        CORE_ASSETS.map(async (asset) => {
          try {
            const response = await fetch(new Request(asset, { cache: 'reload' }))
            if (response.ok) await cache.put(asset, response)
          } catch {
            /* recurso opcional indisponível durante a instalação */
          }
        }),
      )

      // Pré-cache dos ficheiros com hash referenciados pelo index.html (build Vite).
      try {
        const shell = await cache.match(SHELL_URL)
        if (shell) {
          const html = await shell.clone().text()
          const matches = [...html.matchAll(/\/assets\/[A-Za-z0-9._-]+/g)].map((match) => match[0])
          const unique = [...new Set(matches)]
          await Promise.all(unique.map((asset) => fetchAndCache(asset, cache)))
        }
      } catch {
        /* sem shell: os assets serão cacheados on-demand */
      }

      await self.skipWaiting()
    })(),
  )
})

/* -------------------------------- Ativação ---------------------------------- */

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((key) => key.startsWith('mj-convites-') && key !== CACHE_NAME).map((key) => caches.delete(key)))
      await self.clients.claim()
    })(),
  )
})

/* ---------------------------------- Fetch ----------------------------------- */

async function handleNavigation(request) {
  try {
    const response = await fetch(request)
    return response
  } catch {
    const cache = await caches.open(CACHE_NAME)
    const shell = (await cache.match(SHELL_URL)) || (await cache.match('/index.html'))
    if (shell) return shell
    return new Response(
      '<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#7A1F2B"><title>Sem ligação — Manuel &amp; Joelma</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FAF5EC;color:#2C221D;font-family:Georgia,serif;text-align:center;padding:24px"><div><div style="width:64px;height:64px;margin:0 auto 16px;border-radius:50%;background:#7A1F2B;color:#F3E6C8;display:flex;align-items:center;justify-content:center;font-style:italic;font-weight:700;font-size:28px">M&amp;J</div><h1 style="margin:0 0 8px;font-size:24px">Sem ligação à Internet</h1><p style="margin:0;color:#857467;font-family:system-ui,sans-serif;font-size:14px">Volte a tentar quando estiver online.</p></div></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )
  }
}

async function handlePublicEvent(request, cache) {
  const key = new URL(request.url).pathname
  try {
    const response = await fetch(request)
    if (response.ok) await putInCache(cache, new Request(key), response)
    return response
  } catch {
    const cached = await cache.match(key)
    if (cached) return cached
    return new Response(JSON.stringify({ error: 'Sem ligação à Internet. Tente novamente quando estiver online.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }
}

async function handleAsset(request, cache) {
  const cached = await cache.match(request)
  if (cached) return cached
  try {
    const response = await fetch(request)
    if (response.ok) await putInCache(cache, request, response)
    return response
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' })
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return

  // API: apenas o evento público pode ser guardado para consulta offline.
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/public/event') {
      event.respondWith(
        caches.open(CACHE_NAME).then((cache) => handlePublicEvent(request, cache)),
      )
    }
    // Todas as outras rotas /api (autenticadas, validação, etc.) seguem diretamente para a rede.
    return
  }

  // Navegações SPA: rede primeiro, shell em cache como fallback.
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request))
    return
  }

  if (isCacheableAssetRequest(url)) {
    event.respondWith(caches.open(CACHE_NAME).then((cache) => handleAsset(request, cache)))
  }
})

/* --------------------------------- Mensagens -------------------------------- */

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})
