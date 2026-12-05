import { api } from '../../services/apiClient'
import type { AnularMovimientoPayload, CreateMovimientoPayload, EventoMovimientosResponse } from './types'

export const getEventoMovimientos = (eventoId: number) =>
  api.get<EventoMovimientosResponse>(`/api/eventos/${eventoId}/movimientos`)

export const createMovimiento = (eventoId: number, payload: CreateMovimientoPayload) =>
  api.post<EventoMovimientosResponse | undefined>(`/api/eventos/${eventoId}/movimientos`, payload)

export const anularMovimiento = (eventoId: number, movimientoId: number, payload: AnularMovimientoPayload) =>
  api.post<EventoMovimientosResponse | undefined>(`/api/eventos/${eventoId}/movimientos/${movimientoId}/anular`, payload)
