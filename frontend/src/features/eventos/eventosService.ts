import { api, apiClient } from '../../services/apiClient'
import type {
  CancelarEventoPayload, ConfirmarEventoPayload, CreateEventoPayload, EventoDetalle,
  EventoResumen, ReactivarEventoPayload, UpdateEventoPayload,
} from './types'

export interface GetEventosOptions {
  agendaId: number
  /** Local ISO date-time boundary without timezone suffix. */
  desde: string
  /** Local ISO date-time boundary without timezone suffix, exclusive. */
  hasta: string
  incluirCancelados?: boolean
  signal?: AbortSignal
}

export function getEventos({ agendaId, desde, hasta, incluirCancelados = false, signal }: GetEventosOptions): Promise<EventoResumen[]> {
  const query = new URLSearchParams({ agendaId: String(agendaId), desdeLocal: desde, hastaLocal: hasta, incluirCancelados: String(incluirCancelados) })
  return apiClient<EventoResumen[]>(`/api/eventos?${query.toString()}`, { method: 'GET', signal })
}

export const getEventoById = (id: number): Promise<EventoDetalle> => api.get<EventoDetalle>(`/api/eventos/${id}`)
export const createEvento = (payload: CreateEventoPayload): Promise<EventoDetalle> => api.post<EventoDetalle>('/api/eventos', payload)
export const updateEvento = (id: number, payload: UpdateEventoPayload): Promise<EventoDetalle> => api.put<EventoDetalle>(`/api/eventos/${id}`, payload)
export const confirmarEvento = (id: number, payload: ConfirmarEventoPayload): Promise<EventoDetalle> => api.post<EventoDetalle>(`/api/eventos/${id}/confirmar`, payload)
export const cancelarEvento = (id: number, payload: CancelarEventoPayload): Promise<EventoDetalle> => api.post<EventoDetalle>(`/api/eventos/${id}/cancelar`, payload)
export const reactivarEvento = (id: number, payload: ReactivarEventoPayload): Promise<EventoDetalle> => api.post<EventoDetalle>(`/api/eventos/${id}/reactivar`, payload)
export const deleteEvento = (id: number): Promise<void> => api.delete<void>(`/api/eventos/${id}`)
