import { useCallback, useEffect, useState } from 'react'
import { Download, WifiOff, X } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_KEY = 'mj-pwa-install-dismissed'

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false
  const media = window.matchMedia('(display-mode: standalone)').matches
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return media || iosStandalone
}

function readDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Indicador global da PWA:
 * - aviso discreto quando o dispositivo fica sem ligação;
 * - botão "Instalar aplicação" quando o navegador disponibiliza o pedido de instalação.
 */
export default function PwaStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [standalone, setStandalone] = useState(isStandaloneDisplay)
  const [dismissed, setDismissed] = useState(readDismissed)
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstallEvent(null)
      setStandalone(true)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)

    const media = window.matchMedia('(display-mode: standalone)')
    const onDisplayMode = () => setStandalone(isStandaloneDisplay())
    media.addEventListener?.('change', onDisplayMode)

    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
      media.removeEventListener?.('change', onDisplayMode)
    }
  }, [])

  const dismiss = useCallback(() => {
    setDismissed(true)
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* ignorar */
    }
  }, [])

  const install = useCallback(async () => {
    if (!installEvent) return
    const promptEvent = installEvent
    setInstallEvent(null)
    setInstalling(true)
    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      if (choice.outcome !== 'accepted') dismiss()
    } catch {
      dismiss()
    } finally {
      setInstalling(false)
    }
  }, [installEvent, dismiss])

  if (!online) {
    return (
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[90] flex justify-center px-4"
        role="status"
        aria-live="polite"
      >
        <div className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl border border-warn-100 bg-warn-50 px-4 py-3 text-[13px] leading-snug text-warn shadow-lift">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong className="font-medium">Sem ligação à Internet.</strong> A aplicação continua disponível, mas as
            ações que dependem do servidor podem falhar.
          </p>
        </div>
      </div>
    )
  }

  if (!installEvent || standalone || dismissed) return null

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[90] flex justify-center px-4 sm:justify-end sm:px-5"
      role="region"
      aria-label="Instalar aplicação"
    >
      <div className="pointer-events-auto flex w-full max-w-sm items-center gap-2.5 rounded-2xl border border-line/80 bg-white/95 py-2.5 pl-4 pr-2 shadow-lift backdrop-blur">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-wine text-gold-light">
          <Download className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium leading-tight text-ink">Instale a aplicação</p>
          <p className="truncate text-[11px] text-ink-muted">Acesso rápido no telemóvel ou computador.</p>
        </div>
        <button
          type="button"
          onClick={() => void install()}
          disabled={installing}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-wine px-3.5 text-[13px] font-medium text-white transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:opacity-60 sm:h-9"
        >
          {installing ? 'A instalar...' : 'Instalar'}
        </button>
        <button
          type="button"
          onClick={dismiss}
          disabled={installing}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted transition hover:bg-cream hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-9 sm:w-9"
          aria-label="Agora não, fechar sugestão de instalação"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
