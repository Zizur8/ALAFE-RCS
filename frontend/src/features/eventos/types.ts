export type EventoEstado = 'Pendiente' | 'Confirmado' | 'Cancelado'
export type DesambiguacionDst = 'Antes' | 'Despues'

// DateTime values from the API arrive as ISO strings; Local fields intentionally have no Z suffix.
export interface EventoResumen {
  id: number
  agendaId: number
  titulo: string
  estado: EventoEstado
  esEventoEspecial: boolean
  inicioLocal: string
  finLocal: string
  finEfectivoLocal: string
  ocupacionFinUtc: string
  horasExtra: number
  tieneDecoracion: boolean
  decoracionInicioLocal: string | null
  monedaCodigo: string
  montoTotal: number
  saldoPendiente: number
  montoPagado: number
  notas: string | null
  clienteNombre: string | null
}

export interface EventoDetalle extends EventoResumen {
  clienteId: number | null
  clienteTelefono: string | null
  zonaHorariaIana: string
  fechaInicioUtc: string
  fechaFinUtc: string
  decoracionInicioUtc: string | null
  ocupacionInicioUtc: string
  costoBase: number
  horasExtra: number
  costoHoraExtra: number
  anticipoMonto: number
  anticipoMonedaCodigo: string | null
  anticipoTipoCambio: number | null
  montoPagado: number
  notas: string | null
  creadoPorUsuarioId: number
  actualizadoPorUsuarioId: number | null
  canceladoPorUsuarioId: number | null
  canceladoEnUtc: string | null
  motivoCancelacion: string | null
  fechaCreacion: string
  fechaActualizacion: string | null
  rowVersion: string
}

export interface CreateEventoPayload {
  agendaId: number
  clienteId: number | null
  titulo: string
  esEventoEspecial: boolean
  inicioLocal: string
  finLocal: string
  tieneDecoracion: boolean
  decoracionInicioLocal?: string | null
  desambiguacionDst?: DesambiguacionDst | null
  costoBase: number
  horasExtra: number
  costoHoraExtra: number
  anticipoMonto: number
  anticipoMetodoPago?: 'Efectivo' | 'Transferencia' | null
  anticipoReferencia?: string | null
  anticipoFechaPagoLocal?: string | null
  anticipoFechaPagoAmbiguityPreference?: DesambiguacionDst | null
  anticipoMonedaCodigo?: string | null
  anticipoTipoCambio?: number | null
  estado?: 'Pendiente' | 'Confirmado'
  notas?: string | null
}

export type UpdateEventoPayload = Omit<CreateEventoPayload, 'agendaId'> & { rowVersion: string }
export interface ConfirmarEventoPayload { rowVersion: string }
export interface CancelarEventoPayload { motivoCancelacion?: string | null; rowVersion: string }
export interface ReactivarEventoPayload { estadoDestino?: 'Pendiente' | 'Confirmado' | null; rowVersion: string }

export interface EventoTraslapeMeta {
  eventoId: number
  titulo: string
  inicioLocal: string
  finLocal: string
  decoracionInicioLocal: string | null
  finEfectivoLocal: string
  horasExtra: number
}
export interface HoraLocalAmbiguaMeta {
  campo: 'inicioLocal' | 'finLocal' | 'decoracionInicioLocal'
  fechaHoraLocal: string
  offsets: string[]
}
export interface HoraLocalInexistenteMeta {
  campo: 'inicioLocal' | 'finLocal' | 'decoracionInicioLocal'
  fechaHoraLocal: string
}
export type EventoProblemCode = 'EVENTO_TRASLAPE' | 'HORA_LOCAL_AMBIGUA' | 'HORA_LOCAL_INEXISTENTE' |
  'CONCURRENCY_CONFLICT' | 'EVENTO_CON_PAGOS' | 'ANTICIPO_REQUERIDO_PARA_CONFIRMAR' | 'HORAS_EXTRA_INVALIDAS'
export interface EventoProblemDetails {
  type?: string
  title?: string
  status?: number
  detail?: string
  instance?: string
  code?: EventoProblemCode | string
  traceId?: string
  meta?: EventoTraslapeMeta | HoraLocalAmbiguaMeta | HoraLocalInexistenteMeta | Record<string, unknown>
}
