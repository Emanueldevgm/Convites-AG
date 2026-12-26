import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from './ui'

type ToastTone = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  tone: ToastTone
  title: string
  description?: string
}

interface ToastApi {
  success: (title: string, description?: string) => void
  error: (title: string, description?: string) => void
  info: (title: string, description?: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const TONE_STYLES: Record<ToastTone, { bar: string; icon: string; Icon: typeof CheckCircle2 }> = {
  success: { bar: 'bg-success', icon: 'text-success', Icon: CheckCircle2 },
  error: { bar: 'bg-danger', icon: 'text-danger', Icon: AlertCircle },
  info: { bar: 'bg-info', icon: 'text-info', Icon: Info },
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const counter = useRef(0)
  const timers = useRef(new Map<number, number>())

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id))
    const timer = timers.current.get(id)
    if (timer) {
      window.clearTimeout(timer)
      timers.current.delete(id)
    }
  }, [])

  const push = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      counter.current += 1
      const id = counter.current
      // Mantém no máximo 4 notificações visíveis
      setItems((current) => [...current.slice(-3), { id, tone, title, description }])
      const timer = window.setTimeout(() => dismiss(id), tone === 'error' ? 6500 : 4500)
      timers.current.set(id, timer)
    },
    [dismiss],
  )

  const api = useMemo<ToastApi>(
    () => ({
      success: (title, description) => push('success', title, description),
      error: (title, description) => push('error', title, description),
      info: (title, description) => push('info', title, description),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[120] flex w-[min(92vw,390px)] flex-col gap-2.5 sm:right-5 sm:top-5"
      >
        {items.map((item) => {
          const style = TONE_STYLES[item.tone]
          const Icon = style.Icon
          return (
            <div
              key={item.id}
              role="status"
              className="pointer-events-auto relative flex animate-slide-in-right items-start gap-3 overflow-hidden rounded-2xl border border-line/80 bg-white p-3.5 pr-9 shadow-lift"
            >
              <span className={cn('absolute inset-y-0 left-0 w-1', style.bar)} aria-hidden="true" />
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', style.icon)} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium leading-snug text-ink">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 break-words text-[13px] leading-snug text-ink-muted">{item.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="absolute right-1 top-1.5 flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted transition hover:bg-cream hover:text-ink sm:right-1.5 sm:top-1.5 sm:h-8 sm:w-8"
                aria-label="Fechar notificação"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast deve ser usado dentro de <ToastProvider>.')
  return context
}
