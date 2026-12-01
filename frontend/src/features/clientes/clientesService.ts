import { api } from '../../services/apiClient'

export interface EtiquetaResumenDto { id: number; nombre: string; tono: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'neutral' }
export interface EtiquetaClienteDto { id: number; nombre: string; descripcion: string | null; tono: EtiquetaResumenDto['tono']; activo: boolean; totalClientes: number }
export interface SaldoPorMonedaDto { monedaCodigo: string; monto: number }
export interface ClienteOptionDto { id: number; nombreCompleto: string; telefono: string | null; activo: boolean }
export interface ClienteDto {
  id: number; nombreCompleto: string; telefonoPaisCodigo: string; telefono: string; correo: string | null; direccion: string | null; notas: string | null
  activo: boolean; fechaCreacion: string; totalEventos: number; ultimoEventoFecha: string | null; saldoPendiente: number
  agendasVinculadas: Array<{ id: number; nombre: string }>; etiquetas: EtiquetaResumenDto[]
  saldosPendientes: SaldoPorMonedaDto[]; tieneEventosAsociados: boolean
}
export interface ClientesEstadisticasDto { totalClientes: number; activos: number; inactivos: number }
export interface ClientesPaginadosDto {
  items: ClienteDto[]; pagina: number; tamanoPagina: number; totalItems: number; totalPaginas: number; tieneAnterior: boolean; tieneSiguiente: boolean
  estadisticas: ClientesEstadisticasDto
}
export interface ClienteEventoResumenDto { id: number; titulo: string; agendaNombre: string; fechaInicio: string; fechaFin: string; estado: string; montoTotal: number; saldoPendiente: number; monedaCodigo: string }
export interface ClienteEventosPaginadosDto { clienteId: number; clienteNombre: string; items: ClienteEventoResumenDto[]; pagina: number; tamanoPagina: number; totalItems: number; totalPaginas: number; tieneAnterior: boolean; tieneSiguiente: boolean }
export interface CrearClientePayload { nombreCompleto: string; telefonoPaisCodigo: string; telefono: string; correo: string | null; direccion: string | null; notas: string | null; etiquetaIds: number[] }
export interface ActualizarClientePayload extends CrearClientePayload { activo: boolean }
export interface CrearEtiquetaClientePayload { nombre: string; descripcion: string | null; tono: EtiquetaResumenDto['tono'] }
export interface ActualizarEtiquetaClientePayload extends CrearEtiquetaClientePayload { activo: boolean }
export interface ListadoClientesParams { pagina?: number; tamanoPagina?: number; busqueda?: string; activo?: boolean; etiquetaId?: number }
export interface EventosClienteParams { pagina?: number; tamanoPagina?: number }

const queryString = (params: Record<string, string | number | boolean | undefined>) => {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined) query.set(key, String(value)) })
  const value = query.toString()
  return value ? `?${value}` : ''
}

export const getClientesOpciones = (params: { busqueda?: string; soloActivos?: boolean; limite?: number } = {}, signal?: AbortSignal) =>
  api.get<ClienteOptionDto[]>(`/api/clientes/opciones${queryString({ busqueda: params.busqueda?.trim() || undefined, soloActivos: params.soloActivos ?? true, limite: params.limite ?? 30 })}`, { signal })
export const getClientes = (params: ListadoClientesParams = {}) => api.get<ClientesPaginadosDto>(`/api/clientes${queryString({ pagina: params.pagina, tamanoPagina: params.tamanoPagina ?? 20, busqueda: params.busqueda, activo: params.activo, etiquetaId: params.etiquetaId })}`)
export const getClienteById = (id: number, signal?: AbortSignal) => api.get<ClienteDto>(`/api/clientes/${id}`, { signal })
export const createCliente = (payload: CrearClientePayload) => api.post<ClienteDto>('/api/clientes', payload)
export const updateCliente = (id: number, payload: ActualizarClientePayload) => api.put<ClienteDto>(`/api/clientes/${id}`, payload)
export const deleteCliente = (id: number): Promise<void> => api.delete<void>(`/api/clientes/${id}`)
export const getEventosCliente = (clienteId: number, params: EventosClienteParams = {}) => api.get<ClienteEventosPaginadosDto>(`/api/clientes/${clienteId}/eventos${queryString({ pagina: params.pagina, tamanoPagina: params.tamanoPagina ?? 20 })}`)
export const getEtiquetasCliente = () => api.get<EtiquetaClienteDto[]>('/api/clientes/etiquetas')
export const createEtiquetaCliente = (payload: CrearEtiquetaClientePayload) => api.post<EtiquetaClienteDto>('/api/clientes/etiquetas', payload)
export const updateEtiquetaCliente = (id: number, payload: ActualizarEtiquetaClientePayload) => api.put<EtiquetaClienteDto>(`/api/clientes/etiquetas/${id}`, payload)
export const deleteEtiquetaCliente = (id: number) => api.delete<void>(`/api/clientes/etiquetas/${id}`)
