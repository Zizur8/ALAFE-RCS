import { ApiError } from '../../services/apiClient'

export type TipoMovimiento = 'Pago' | 'Devolucion'
export type ConceptoMovimiento = 'Anticipo' | 'Abono' | 'Liquidacion' | 'HorasExtra' | 'Devolucion'
export type MetodoPago = 'Efectivo' | 'Transferencia'
export type MovimientoProblemCode =
  | 'TIPO_MOVIMIENTO_INVALIDO'
  | 'CONCEPTO_MOVIMIENTO_INVALIDO'
  | 'METODO_PAGO_INVALIDO'
  | 'MONTO_INVALIDO'
  | 'LONGITUD_MOVIMIENTO_INVALIDA'
  | 'MONEDA_INVALIDA'
  | 'TIPO_CAMBIO_INVALIDO'
  | 'DESAMBIGUACION_DST_INVALIDA'
  | 'ZONA_HORARIA_INVALIDA'
  | 'FECHA_PAGO_FUTURA'
  | 'HORA_LOCAL_AMBIGUA'
  | 'HORA_LOCAL_INEXISTENTE'
  | 'EVENTO_CANCELADO_NO_ACEPTA_PAGOS'
  | 'MONTO_EXCEDE_SALDO'
  | 'DEVOLUCION_EXCEDE_PAGADO'
  | 'DEVOLUCION_ESTADO_INVALIDO'
  | 'MOTIVO_ANULACION_INVALIDO'
  | 'ROW_VERSION_INVALIDA'
  | 'CONCURRENCY_CONFLICT'
  | 'MOVIMIENTO_YA_ANULADO'
  | 'ANULACION_SALDO_NEGATIVO'
  | 'ANULACION_EXCEDE_TOTAL'
  | 'EVENTO_OCUPADO'

export interface MovimientoDto {
  id: number
  eventoId: number
  tipo: TipoMovimiento
  concepto: ConceptoMovimiento
  metodoPago: MetodoPago
  monedaCodigo: string
  montoOriginal: number
  tipoCambio: number
  montoEquivalente: number
  referencia: string | null
  notas: string | null
  fechaPagoLocal: string
  fechaPagoUtc: string
  fechaRegistroUtc: string
  registradoPorUsuarioId: number
  registradoPorNombre: string
  anulado: boolean
  anuladoEnUtc: string | null
  anuladoPorUsuarioId: number | null
  anuladoPorNombre: string | null
  motivoAnulacion: string | null
  rowVersion: string
}

export interface EventoMovimientosResponse {
  eventoId: number
  titulo: string
  clienteNombre: string | null
  estado: 'Pendiente' | 'Confirmado' | 'Cancelado'
  monedaCodigo: string
  zonaHorariaIana: string
  montoTotal: number
  montoPagado: number
  saldoPendiente: number
  horasExtra: number
  costoHoraExtra: number
  eventoRowVersion: string
  exigirAnticipoParaConfirmar: boolean
  movimientos: MovimientoDto[]
}

export interface CreateMovimientoPayload {
  tipo: TipoMovimiento
  concepto: ConceptoMovimiento
  metodoPago: MetodoPago
  monedaCodigo: string
  montoOriginal: number
  tipoCambio: number
  referencia: string | null
  notas: string | null
  fechaPagoLocal: string | null
  fechaPagoAmbiguityPreference: 'Antes' | 'Despues' | null
  eventoRowVersion: string
}

export interface AnularMovimientoPayload {
  motivo: string
  rowVersion: string
}

export interface MovimientoError {
  code?: string
  message: string
  meta?: unknown
}

const messages: Record<string, string> = {
  TIPO_MOVIMIENTO_INVALIDO: 'Selecciona un tipo de movimiento válido.',
  CONCEPTO_MOVIMIENTO_INVALIDO: 'El concepto no corresponde al tipo de movimiento.',
  METODO_PAGO_INVALIDO: 'Selecciona Efectivo o Transferencia.',
  MONTO_INVALIDO: 'El monto debe ser mayor que cero y estar dentro del rango permitido.',
  LONGITUD_MOVIMIENTO_INVALIDA: 'La referencia admite hasta 100 caracteres y las notas hasta 300.',
  MONEDA_INVALIDA: 'La moneda seleccionada no existe o está inactiva.',
  TIPO_CAMBIO_INVALIDO: 'Indica un tipo de cambio mayor que cero.',
  DESAMBIGUACION_DST_INVALIDA: 'Selecciona una opción válida para la hora repetida.',
  ZONA_HORARIA_INVALIDA: 'La zona horaria del evento no es válida.',
  FECHA_PAGO_FUTURA: 'La fecha del pago no puede ser posterior al día de hoy en la zona del evento.',
  HORA_LOCAL_AMBIGUA: 'Esta hora ocurrió dos veces por el cambio horario. Elige Antes o Después.',
  HORA_LOCAL_INEXISTENTE: 'Esta hora no existe por el cambio horario. Elige otra hora.',
  EVENTO_CANCELADO_NO_ACEPTA_PAGOS: 'Un evento cancelado no acepta pagos.',
  MONTO_EXCEDE_SALDO: 'El monto supera el saldo pendiente.',
  DEVOLUCION_EXCEDE_PAGADO: 'La devolución supera el monto pagado.',
  DEVOLUCION_ESTADO_INVALIDO: 'Solo se permiten devoluciones en eventos confirmados o cancelados.',
  MOTIVO_ANULACION_INVALIDO: 'Escribe un motivo de anulación de 1 a 300 caracteres.',
  ROW_VERSION_INVALIDA: 'La versión del registro no es válida. Actualiza la información e inténtalo de nuevo.',
  CONCURRENCY_CONFLICT: 'El registro cambió en otra sesión. Actualiza la información e inténtalo de nuevo.',
  MOVIMIENTO_YA_ANULADO: 'Este movimiento ya está anulado.',
  ANULACION_SALDO_NEGATIVO: 'No se puede anular: el saldo pagado quedaría negativo.',
  ANULACION_EXCEDE_TOTAL: 'No se puede anular: el monto pagado superaría el total del evento.',
  EVENTO_OCUPADO: 'El evento está ocupado por otra operación. Inténtalo de nuevo.',
}

export function getMovimientoErrorMessage(error: unknown): MovimientoError {
  if (error instanceof ApiError) {
    return {
      code: error.code,
      message: messages[error.code ?? ''] ?? error.message,
      meta: error.meta,
    }
  }
  return { message: error instanceof Error ? error.message : 'No fue posible completar la operación.' }
}
