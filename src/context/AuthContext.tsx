import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { PublicUser } from '../../shared/types'
import { apiGet, apiPost, apiRequest, setCsrfToken } from '../lib/api'

interface AuthState {
  status: 'loading' | 'authenticated' | 'anonymous'
  user: PublicUser | null
  csrfToken: string | null
  expiresAt: string | null
}

interface LoginResponse {
  user: PublicUser
  csrfToken: string
  expiresAt: string
}

interface MeResponse {
  user: PublicUser
  csrfToken: string
  expiresAt: string
}

interface AuthContextValue extends AuthState {
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  clearSession: () => void
  hasRole: (role: 'owner' | 'admin') => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

const INITIAL: AuthState = { status: 'loading', user: null, csrfToken: null, expiresAt: null }
const ANONYMOUS: AuthState = { status: 'anonymous', user: null, csrfToken: null, expiresAt: null }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(INITIAL)

  const clearSession = useCallback(() => {
    setCsrfToken(null)
    setState(ANONYMOUS)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const data = await apiGet<MeResponse>('/api/auth/me', { silentAuth: true })
      setCsrfToken(data.csrfToken)
      setState({
        status: 'authenticated',
        user: data.user,
        csrfToken: data.csrfToken,
        expiresAt: data.expiresAt,
      })
    } catch {
      clearSession()
    }
  }, [clearSession])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const onUnauthorized = () => clearSession()
    window.addEventListener('auth:unauthorized', onUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized)
  }, [clearSession])

  // Revalidar a sessão quando o separador volta a ficar visível (ex.: sessão expirada noutro dispositivo).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && state.status === 'authenticated') {
        void refresh()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh, state.status])

  const login = useCallback(async (username: string, password: string) => {
    const data = await apiRequest<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    })
    setCsrfToken(data.csrfToken)
    setState({
      status: 'authenticated',
      user: data.user,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
    })
  }, [])

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout')
    } catch {
      /* a sessão pode já ter expirado — limpar localmente de qualquer forma */
    } finally {
      clearSession()
    }
  }, [clearSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      login,
      logout,
      refresh,
      clearSession,
      hasRole: (role) => state.user?.role === role,
    }),
    [state, login, logout, refresh, clearSession],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth deve ser usado dentro de <AuthProvider>.')
  return context
}
