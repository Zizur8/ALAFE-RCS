import { ApiError, api, apiClient } from '../../services/apiClient'

export interface RolAsignableDto { id: number; nombre: string }
export const getRolesAsignables = () => api.get<RolAsignableDto[]>('/api/usuarios/roles-asignables')

export interface AgendaResumen { id: number; nombre: string }
export interface UsuarioDto { id: number; nombreCompleto: string; correo: string; telefonoPaisCodigo: string; telefono: string; esPropietario: boolean; activo: boolean; rolId: number; rolNombre: string; ultimoAcceso: string | null; agendas: AgendaResumen[] }
export interface CrearUsuarioPayload { nombreCompleto: string; correo: string; password: string; telefonoPaisCodigo: string; telefono: string; rolId: number; agendaIds: number[] }
export interface ActualizarUsuarioPayload { nombreCompleto: string; telefonoPaisCodigo: string; telefono: string; rolId: number; activo: boolean; agendaIds: number[] }
export interface AgendaAsignable { id: number; nombre: string }

export interface UsuariosEstadisticasDto { totalUsuarios: number; activos: number; inactivos: number }
export interface UsuariosPaginadosDto {
  items: UsuarioDto[]
  pagina: number
  tamanoPagina: number
  totalItems: number
  totalPaginas: number
  tieneAnterior: boolean
  tieneSiguiente: boolean
  estadisticas: UsuariosEstadisticasDto
}
export interface UsuariosQueryParams {
  pagina?: number
  tamanoPagina?: number
  busqueda?: string
  activo?: boolean
  rolId?: number
}

export const getUsuarios = (params: UsuariosQueryParams = {}) => {
  const query = new URLSearchParams()
  query.set('pagina', String(params.pagina ?? 1))
  query.set('tamanoPagina', String(params.tamanoPagina ?? 20))
  if (params.busqueda?.trim()) query.set('busqueda', params.busqueda.trim())
  if (params.activo !== undefined) query.set('activo', String(params.activo))
  if (params.rolId !== undefined) query.set('rolId', String(params.rolId))
  return api.get<UsuariosPaginadosDto>(`/api/usuarios?${query.toString()}`)
}
export const createUsuario = (payload: CrearUsuarioPayload) => api.post<UsuarioDto>('/api/usuarios', payload)
export const updateUsuario = (id: number, payload: ActualizarUsuarioPayload) => api.put<UsuarioDto>(`/api/usuarios/${id}`, payload)
export const cambiarPasswordUsuario = (id: number, nuevaPassword: string) =>
  apiClient<void>(`/api/usuarios/${id}/password`, { method: 'PATCH', body: JSON.stringify({ nuevaPassword }) })

export async function getAgendasAsignables(puedeAdministrarAgendas: boolean, agendasUsuario: AgendaResumen[]): Promise<AgendaAsignable[]> {
  if (!puedeAdministrarAgendas) return agendasUsuario.map(({ id, nombre }) => ({ id, nombre }))
  try {
    const agendas = await api.get<Array<{ id: number; nombre: string; activo: boolean }>>('/api/configuracion/agendas')
    return agendas.filter((agenda) => agenda.activo).map(({ id, nombre }) => ({ id, nombre }))
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 403) return agendasUsuario.map(({ id, nombre }) => ({ id, nombre }))
    throw error
  }
}
