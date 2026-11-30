import { api } from '../../services/apiClient'

export interface MonedaCatalogo {
  codigo: string
  nombre: string
  simbolo: string
  habilitadaEnAgenda: boolean
}

export interface PaisCatalogo {
  codigo: string
  nombre: string
  codigoLada: string
  monedaDefaultCodigo: string
}

export const getPaises = () => api.get<PaisCatalogo[]>('/api/catalogos/paises')
export const getMonedas = (soloAgenda = false) =>
  api.get<MonedaCatalogo[]>(`/api/catalogos/monedas${soloAgenda ? '?soloAgenda=true' : ''}`)

export interface PlanCatalogo {
  id: number
  codigo: string
  nombre: string
  descripcion: string | null
  precioMensual: number
  monedaCodigo: string
  limiteAgendas: number | null
  limiteUsuarios: number | null
  incluyeMovimientos: boolean
  incluyeReportes: boolean
  incluyeInventario: boolean
}

export const getPlanes = () => api.get<PlanCatalogo[]>('/api/catalogos/planes')
