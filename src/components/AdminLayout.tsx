import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  CalendarHeart,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Palette,
  QrCode,
  Settings as SettingsIcon,
  Ticket,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from './Toast'
import { cn, Spinner } from './ui'
import { initials } from '../lib/format'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/admin/evento', label: 'Evento', icon: CalendarHeart },
  { to: '/admin/modelos', label: 'Modelos', icon: Palette },
  { to: '/admin/convidados', label: 'Convidados', icon: Users },
  { to: '/admin/convites', label: 'Convites', icon: Ticket },
  { to: '/admin/relatorios', label: 'Relatórios', icon: BarChart3 },
  { to: '/admin/configuracoes', label: 'Configurações', icon: SettingsIcon },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold-light/60 bg-white/[0.04] font-script text-[26px] leading-none text-gold-light shadow-inner">
        M&amp;J
      </span>
      {!compact ? (
        <span className="min-w-0">
          <span className="block truncate font-display text-[19px] font-semibold leading-tight text-cream">
            Manuel &amp; Joelma
          </span>
          <span className="mt-0.5 block text-[10.5px] font-medium uppercase tracking-[0.22em] text-gold-light/80">
            Cerimónia de Pedido
          </span>
        </span>
      ) : null}
    </div>
  )
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      toast.info('Sessão terminada', 'Até breve.')
      navigate('/admin/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-wine-deeper via-wine-dark to-[#4A0E19] text-cream">
      {/* Ornamentos de fundo */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full border border-gold-light/15" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full border border-gold-light/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full border border-gold-light/10" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, #fff 1px, transparent 1px), radial-gradient(circle at 80% 60%, #fff 1px, transparent 1px)',
          backgroundSize: '46px 46px',
        }}
        aria-hidden="true"
      />

      <div className="relative px-6 pb-5 pt-[max(1.75rem,calc(env(safe-area-inset-top)+1rem))]">
        <Link to="/admin" onClick={onNavigate} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light">
          <Brand />
        </Link>
        <div className="mt-5 h-px bg-gradient-to-r from-gold-light/50 via-gold-light/15 to-transparent" aria-hidden="true" />
      </div>

      <nav className="scroll-slim relative flex-1 overflow-y-auto px-4 pb-4" aria-label="Navegação principal">
        <p className="px-3 pb-2 pt-2 text-[10.5px] font-medium uppercase tracking-[0.24em] text-gold-light/60">Gestão</p>
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light lg:min-h-0',
                    isActive
                      ? 'bg-white/[0.11] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-cream/70 hover:bg-white/[0.06] hover:text-cream',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-gold-light transition-opacity',
                        isActive ? 'opacity-100' : 'opacity-0',
                      )}
                      aria-hidden="true"
                    />
                    <item.icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-gold-light' : 'text-cream/55 group-hover:text-gold-light/90')} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="mt-6 rounded-2xl border border-gold-light/25 bg-white/[0.05] p-3.5">
          <p className="flex items-center gap-2 text-[13px] font-medium text-gold-light">
            <QrCode className="h-4 w-4" aria-hidden="true" />
            Controlo de entradas
          </p>
          <p className="mt-1 text-xs leading-relaxed text-cream/65">
            Valide os QR Codes dos convidados à entrada com o telemóvel.
          </p>
          <Link
            to="/validar"
            onClick={onNavigate}
            className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gold-light/95 px-3 text-[13px] font-medium text-wine-deeper transition hover:bg-gold-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white lg:h-9"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            Abrir validação
          </Link>
        </div>
      </nav>

      <div className="relative border-t border-white/10 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold-light/15 text-[12px] font-semibold tracking-wide text-gold-light ring-1 ring-gold-light/30">
            {initials(user?.displayName ?? 'Anfitrião')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-cream">{user?.displayName ?? 'Anfitrião'}</p>
            <p className="truncate text-[11px] text-cream/55">@{user?.username ?? '—'}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-cream/65 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light disabled:opacity-50 lg:h-9 lg:w-9"
            title="Terminar sessão"
            aria-label="Terminar sessão"
          >
            {loggingOut ? <Spinner className="h-4 w-4" /> : <LogOut className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AdminLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [drawerOpen])

  const current = NAV_ITEMS.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))

  return (
    <div className="min-h-svh admin-canvas">
      {/* Barra lateral fixa (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 lg:block" aria-label="Barra lateral">
        <SidebarContent />
      </aside>

      {/* Cabeçalho móvel */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line/70 bg-white/85 py-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-ink transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          aria-label="Abrir menu de navegação"
          aria-expanded={drawerOpen}
        >
          <MenuIcon className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-wine font-script text-[19px] leading-none text-gold-light">
            M&amp;J
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-[17px] font-semibold leading-tight text-ink">
              {current?.label ?? 'Painel'}
            </p>
            <p className="truncate text-[10.5px] uppercase tracking-[0.18em] text-gold-dark">Cerimónia de Pedido</p>
          </div>
        </div>
        <Link
          to="/validar"
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-wine px-3 text-[13px] font-medium text-white transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          aria-label="Validar convites"
        >
          <QrCode className="h-4 w-4" aria-hidden="true" />
          <span className="hidden min-[390px]:inline">Validar</span>
        </Link>
      </header>

      {/* Gaveta móvel */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu de navegação">
          <div
            className="absolute inset-0 animate-fade-in bg-wine-deeper/55 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="absolute inset-y-0 left-0 w-[min(88vw,300px)] animate-slide-in-right shadow-2xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-2.5 top-[max(0.625rem,env(safe-area-inset-top))] z-10 flex h-10 w-10 items-center justify-center rounded-xl text-cream/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light"
              aria-label="Fechar menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 lg:pl-72">
        <main className="mx-auto box-border w-full min-w-0 max-w-[1440px] px-4 pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] pt-5 sm:px-6 sm:pt-6 lg:px-10 lg:pt-9 lg:pb-20">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
