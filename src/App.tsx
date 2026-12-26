import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from './context/AuthContext'
import AdminLayout from './components/AdminLayout'
import PublicInvite from './pages/PublicInvite'
import Login from './pages/Login'
import Dashboard from './pages/admin/Dashboard'
import EventSettings from './pages/admin/EventSettings'
import Templates from './pages/admin/Templates'
import Guests from './pages/admin/Guests'
import Invitations from './pages/admin/Invitations'
import Reports from './pages/admin/Reports'
import Settings from './pages/admin/Settings'
import Validate from './pages/Validate'
import NotFound from './pages/NotFound'

function FullPageLoader({ label = 'A carregar...' }: { label?: string }) {
  return (
    <div className="paper-grain flex min-h-svh flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/40 bg-white text-wine shadow-card">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
      </span>
      <p className="text-sm text-ink-muted">{label}</p>
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullPageLoader label="A verificar a sua sessão..." />
  if (status === 'anonymous') {
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/admin/login" replace state={{ from }} />
  }
  return <>{children}</>
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullPageLoader />
  if (status === 'authenticated') {
    const state = location.state as { from?: string } | null
    const from = state?.from && state.from.startsWith('/') && !state.from.startsWith('//') ? state.from : '/admin'
    return <Navigate to={from} replace />
  }
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicInvite />} />
      <Route
        path="/admin/login"
        element={
          <PublicOnly>
            <Login />
          </PublicOnly>
        }
      />

      <Route
        path="/admin"
        element={
          <RequireAuth>
            <AdminLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="evento" element={<EventSettings />} />
        <Route path="modelos" element={<Templates />} />
        <Route path="convidados" element={<Guests />} />
        <Route path="convites" element={<Invitations />} />
        <Route path="relatorios" element={<Reports />} />
        <Route path="configuracoes" element={<Settings />} />
      </Route>

      <Route
        path="/validar"
        element={
          <RequireAuth>
            <Validate />
          </RequireAuth>
        }
      />
      <Route
        path="/validar/:token"
        element={
          <RequireAuth>
            <Validate />
          </RequireAuth>
        }
      />

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
