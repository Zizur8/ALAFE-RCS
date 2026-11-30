import { api } from '../../services/apiClient'
export { getMonedas } from '../catalogos/catalogosService'

export type FormatoFecha = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'

export interface ConfiguracionGlobal {
  propietarioId: number
  monedaPredeterminadaCodigo: string
  tipoCambioUsdMxn: number
  formatoFecha: FormatoFecha
  mostrarFinesDeSemanaPrimero: boolean
  fechaActualizacion: string
}

export type ActualizarConfiguracionGlobal = Pick<ConfiguracionGlobal,
  'monedaPredeterminadaCodigo' | 'formatoFecha' | 'mostrarFinesDeSemanaPrimero'> & {
    tipoCambioUsdMxn?: number | null
  }

export interface ConfiguracionOperativaAgenda {
  id: number
  nombre: string
  nombreComercial: string | null
  monedaCodigo: string
  zonaHoraria: string
  nombreEventoDefault: string
  telefonoPaisCodigo: string | null
  telefonoContacto: string | null
  direccionNegocio: string | null
  exigirAnticipoParaConfirmar: boolean
  permitirTraslapes: boolean
  notaGeneral: string | null
  mostrarNotaGeneral: boolean
  horariosPorDia: HorarioAgendaDefault[]
}

export interface HorarioAgendaDefault {
  diaSemana: number
  activo: boolean
  horaInicio: string
  horaFin: string
}

export type ActualizarConfiguracionOperativaAgenda = Omit<ConfiguracionOperativaAgenda, 'id' | 'nombre'>

export interface AgendaResumenConfiguracion {
  id: number
  nombre: string
  monedaCodigo: string
  zonaHoraria: string
  nombreEventoDefault: string
  horaAperturaDefault: string
  horaCierreDefault: string
  telefonoPaisCodigo: string | null
  telefonoContacto: string | null
  direccionNegocio: string | null
  mostrarNotaGeneral: boolean
  notaGeneral: string | null
  activo: boolean
}

export interface CrearAgendaRequest {
  nombre: string
  monedaCodigo: string
  zonaHoraria: string
  nombreEventoDefault: string
  horaAperturaDefault: string
  horaCierreDefault: string
  telefonoPaisCodigo?: string | null
  telefonoContacto?: string | null
  direccionNegocio?: string | null
  mostrarNotaGeneral: boolean
  notaGeneral?: string | null
  activo: boolean
}

export const getConfiguracionGlobal = () => api.get<ConfiguracionGlobal>('/api/configuracion/global')
export const updateConfiguracionGlobal = (request: ActualizarConfiguracionGlobal) =>
  api.put<ConfiguracionGlobal>('/api/configuracion/global', request)

export const getConfiguracionAgenda = (agendaId: number, signal?: AbortSignal) =>
  api.get<ConfiguracionOperativaAgenda>(`/api/agendas/${agendaId}/configuracion`, { signal })
export const getAgendasConfiguracion = () => api.get<AgendaResumenConfiguracion[]>('/api/configuracion/agendas')
export const createAgendaConfiguracion = (request: CrearAgendaRequest) =>
  api.post<AgendaResumenConfiguracion>('/api/configuracion/agendas', request)
export const updateConfiguracionAgenda = (agendaId: number, request: ActualizarConfiguracionOperativaAgenda) =>
  api.put<ConfiguracionOperativaAgenda>(`/api/agendas/${agendaId}/configuracion`, request)
