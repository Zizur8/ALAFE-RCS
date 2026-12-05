import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { ApiError, api, clearAccessToken, getAccessToken, refreshAccessToken, setAccessToken, setAuthFailureHandler, type AccessTokenResponse } from '../services/apiClient'
import { registerOwner as registerOwnerRequest, type RegisterOwnerRequest } from '../features/auth/authService'

export interface AuthUser {
  nombreCompleto: string
  temaVisual: string
  vistaAgendaDefault: string
  rolNombre: string
  esPropietario: boolean
  permisos: string[]
  plan: {
    nombre: string
    limiteAgendas: number | null
    incluyeMovimientos: boolean
    incluyeReportes: boolean
    incluyeInventario: boolean
  }
  agendas: Array<{
    id: number
    nombre: string
    monedaCodigo: string
    zonaHoraria: string
    nombreEventoDefault: string
  }>
}

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (correo: string, password: string, recordarme: boolean) => Promise<void>
  registerOwner: (request: RegisterOwnerRequest) => Promise<void>
  logout: (cerrarTodasLasSesiones?: boolean) => Promise<void>
  refreshUser: () => Promise<AuthUser>
  hasPermission: (clave: string) => boolean
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)
let initializationInFlight: Promise<AuthUser | null> | null = null

function initializeSession(): Promise<AuthUser | null> {
  if (initializationInFlight) return initializationInFlight
  initializationInFlight = (async () => {
    try {
      const token = await refreshAccessToken()
      if (!token) return null
      return await api.get<AuthUser>('/api/auth/me')
    } catch (error) {
      clearAccessToken()
      if (error instanceof ApiError && error.statusCode === 401) return null
      throw error
    }
  })().finally(() => {
    initializationInFlight = null
  })
  return initializationInFlight
}

export function AuthProvider({ children, deferSessionRestore = false }: {
  children: ReactNode
  deferSessionRestore?: boolean
}) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    setAuthFailureHandler(() => setUser(null))
    return () => setAuthFailureHandler(null)
  }, [])

  useEffect(() => {
    if (deferSessionRestore || !isLoading) return

    let mounted = true
    void initializeSession()
      .then((restoredUser) => {
        if (mounted) setUser(restoredUser)
      })
      .catch(() => {
        if (mounted) setUser(null)
      })
      .finally(() => {
        if (mounted) setIsLoading(false)
      })

    return () => { mounted = false }
  }, [deferSessionRestore, isLoading])

  const login = useCallback(async (correo: string, password: string, recordarme: boolean) => {
    try {
      const result = await api.post<AccessTokenResponse>('/api/auth/login', {
        correo,
        password,
        recordarme,
      })
      setAccessToken(result.accessToken)
      const currentUser = await api.get<AuthUser>('/api/auth/me')
      setUser(currentUser)
    } catch (error) {
      clearAccessToken()
      setUser(null)
      if (error instanceof ApiError) {
        if (error.statusCode === 401) throw new Error('Correo o contraseña incorrectos.')
        throw new Error(error.message || 'No fue posible iniciar sesión.')
      }
      throw new Error('No fue posible conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.')
    }
  }, [])

  const logout = useCallback(async (cerrarTodasLasSesiones = false) => {
    const token = getAccessToken()
    clearAccessToken()
    if (token) setAccessToken(token)
    try {
      try {
        await api.post<void>('/api/auth/logout', { cerrarTodasLasSesiones })
      } catch (error) {
        if (!(error instanceof ApiError) || error.statusCode !== 401) throw error
        const refreshedToken = await refreshAccessToken()
        if (refreshedToken) await api.post<void>('/api/auth/logout', { cerrarTodasLasSesiones })
      }
    } finally {
      clearAccessToken()
      setUser(null)
    }
  }, [])

  const registerOwner = useCallback(async (request: RegisterOwnerRequest) => {
    try {
      const result = await registerOwnerRequest(request)
      setAccessToken(result.accessToken)
      const currentUser = await api.get<AuthUser>('/api/auth/me')
      setUser(currentUser)
    } catch (error) {
      clearAccessToken()
      setUser(null)
      if (error instanceof ApiError) {
        if (error.statusCode === 409) throw new Error('Ya existe una cuenta con ese correo. Inicia sesión o utiliza otro correo.')
        throw new Error(error.message || 'No fue posible crear la cuenta.')
      }
      throw new Error('No fue posible conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.')
    }
  }, [])

  const hasPermission = useCallback((clave: string) => Boolean(user?.permisos.includes(clave)), [user])
  const refreshUser = useCallback(async () => {
    const currentUser = await api.get<AuthUser>('/api/auth/me')
    setUser(currentUser)
    return currentUser
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    isAuthenticated: Boolean(user),
    isLoading,
    login,
    registerOwner,
    logout,
    refreshUser,
    hasPermission,
  }), [user, isLoading, login, registerOwner, logout, refreshUser, hasPermission])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return context
}
