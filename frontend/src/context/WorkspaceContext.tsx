import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { useAuth, type AuthUser } from './AuthContext'
import { getConfiguracionGlobal, type ConfiguracionGlobal } from '../features/configuracion/configuracionService'

export type Theme = 'light' | 'dark'
export type ModuleId = 'agenda' | 'clientes' | 'usuarios' | 'configuracion'
export type WeekdayKey = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday'
export type WeeklySchedule = Record<WeekdayKey, { start: string; end: string }>

export interface AgendaProfile {
  id: string
  name: string
  business: string
  defaultEventName: string
  currency: string
  timeZone: string
  telefonoPaisCodigo?: string | null
  telefonoContacto?: string | null
  direccionNegocio?: string | null
  showGeneralNote: boolean
  generalNote: string
  weeklySchedule: WeeklySchedule
}

export const WEEKDAY_KEYS: WeekdayKey[] = [
  'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday',
]

export const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = {
  sunday: { start: '10:00', end: '22:00' },
  monday: { start: '10:00', end: '22:00' },
  tuesday: { start: '10:00', end: '22:00' },
  wednesday: { start: '10:00', end: '22:00' },
  thursday: { start: '10:00', end: '22:00' },
  friday: { start: '10:00', end: '22:00' },
  saturday: { start: '10:00', end: '22:00' },
}

export const WORKSPACE_MODULES: { id: ModuleId; label: string; icon: string }[] = [
  { id: 'agenda', label: 'Agenda', icon: '▦' },
  { id: 'clientes', label: 'Clientes', icon: '♙' },
  { id: 'usuarios', label: 'Usuarios', icon: '♧' },
  { id: 'configuracion', label: 'Configuración', icon: '⚙' },
]

function toAgendaProfile(agenda: AuthUser['agendas'][number]): AgendaProfile {
  return {
    id: String(agenda.id),
    name: agenda.nombre,
    business: '',
    defaultEventName: agenda.nombreEventoDefault?.trim() || 'Evento',
    currency: agenda.monedaCodigo,
    timeZone: agenda.zonaHoraria,
    showGeneralNote: false,
    generalNote: '',
    weeklySchedule: structuredClone(DEFAULT_WEEKLY_SCHEDULE),
  }
}

interface WorkspaceContextValue {
  activeModule: ModuleId
  allowedModules: ModuleId[]
  setActiveModule: (module: ModuleId) => void
  agendas: AgendaProfile[]
  setAgendas: Dispatch<SetStateAction<AgendaProfile[]>>
  selectedAgendaId: string
  setSelectedAgendaId: Dispatch<SetStateAction<string>>
  selectedAgenda: AgendaProfile
  globalConfig: ConfiguracionGlobal | null
  globalConfigLoading: boolean
  setGlobalConfig: Dispatch<SetStateAction<ConfiguracionGlobal | null>>
  agendaConfigRevision: number
  refreshAgendaConfig: () => void
  theme: Theme
  setTheme: Dispatch<SetStateAction<Theme>>
  toggleTheme: () => void
  sidebarOpen: boolean
  setSidebarOpen: Dispatch<SetStateAction<boolean>>
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined)
const THEME_KEY = 'alafe-theme'

function readTheme(): Theme {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, hasPermission } = useAuth()
  const [theme, setTheme] = useState<Theme>(readTheme)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activeModule, setActiveModuleState] = useState<ModuleId>('agenda')
  const [agendas, setAgendas] = useState<AgendaProfile[]>([])
  const [selectedAgendaId, setSelectedAgendaId] = useState('')
  const [globalConfig, setGlobalConfig] = useState<ConfiguracionGlobal | null>(null)
  const [globalConfigLoading, setGlobalConfigLoading] = useState(true)
  const [agendaConfigRevision, setAgendaConfigRevision] = useState(0)
  const refreshAgendaConfig = useCallback(() => setAgendaConfigRevision((current) => current + 1), [])

  const allowedModules = useMemo<ModuleId[]>(() => [
    ...(hasPermission('eventos.consultar') ? ['agenda' as const] : []),
    ...(hasPermission('clientes.consultar') ? ['clientes' as const] : []),
    ...(hasPermission('usuarios.administrar') || hasPermission('permisos.administrar') ? ['usuarios' as const] : []),
    ...(user?.esPropietario || hasPermission('config.cuenta.editar') || hasPermission('config.agenda.editar') || hasPermission('agendas.administrar') ? ['configuracion' as const] : []),
  ], [hasPermission, user?.esPropietario])

  const setActiveModule = useCallback((module: ModuleId) => {
    if (allowedModules.includes(module)) setActiveModuleState(module)
  }, [allowedModules])

  const effectiveActiveModule: ModuleId = allowedModules.includes(activeModule)
    ? activeModule
    : (allowedModules[0] ?? 'agenda')

  useEffect(() => {
    const realAgendas = (user?.agendas ?? []).map(toAgendaProfile)
    setAgendas((current) => realAgendas.map((agenda) => {
      const previous = current.find((item) => item.id === agenda.id)
      return previous ? { ...agenda, ...previous, name: agenda.name, currency: agenda.currency, timeZone: agenda.timeZone,
        defaultEventName: agenda.defaultEventName } : agenda
    }))
    setSelectedAgendaId((current) => realAgendas.some((agenda) => agenda.id === current)
      ? current
      : realAgendas[0]?.id ?? '')
  }, [user?.agendas])

  useEffect(() => {
    let current = true
    getConfiguracionGlobal()
      .then((config) => { if (current) setGlobalConfig(config) })
      .catch(() => { if (current) setGlobalConfig(null) })
      .finally(() => { if (current) setGlobalConfigLoading(false) })
    return () => { current = false }
  }, [user])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Keep the selected theme for this visit if storage is unavailable.
    }
  }, [theme])

  const selectedAgenda = useMemo(() => agendas.find((agenda) => agenda.id === selectedAgendaId)
    ?? agendas[0]
    ?? toAgendaProfile({ id: 0, nombre: '', monedaCodigo: 'MXN', zonaHoraria: '', nombreEventoDefault: 'Nuevo evento' }),
  [agendas, selectedAgendaId])

  const toggleTheme = useCallback(() => {
    setTheme((current) => current === 'light' ? 'dark' : 'light')
  }, [])

  const value = useMemo<WorkspaceContextValue>(() => ({
    activeModule: effectiveActiveModule,
    allowedModules,
    setActiveModule,
    agendas,
    setAgendas,
    selectedAgendaId,
    setSelectedAgendaId,
    selectedAgenda,
    globalConfig,
    globalConfigLoading,
    setGlobalConfig,
    agendaConfigRevision,
    refreshAgendaConfig,
    theme,
    setTheme,
    toggleTheme,
    sidebarOpen,
    setSidebarOpen,
  }), [effectiveActiveModule, allowedModules, setActiveModule, agendas, selectedAgendaId, selectedAgenda, theme,
    toggleTheme, sidebarOpen, globalConfig, globalConfigLoading, agendaConfigRevision, refreshAgendaConfig])

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext)
  if (!context) throw new Error('useWorkspace debe usarse dentro de <WorkspaceProvider>')
  return context
}
