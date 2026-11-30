import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError } from '../../services/apiClient'
import { getVisibleMonthRange } from './dateUtils'
import { getEventos } from './eventosService'
import type { EventoDetalle, EventoProblemDetails, EventoResumen } from './types'

export interface EventoAgendaError {
  code?: string
  message: string
  meta?: EventoProblemDetails['meta']
}

export function getEventoErrorMessage(error: unknown): EventoAgendaError {
  if (error instanceof ApiError) {
    const code = error.code
    const messages: Record<string, string> = {
      EVENTO_TRASLAPE: 'El horario se traslapa con otro evento.',
      HORA_LOCAL_AMBIGUA: 'La hora ocurre dos veces por el cambio de horario. Elige la primera o segunda ocurrencia.',
      HORA_LOCAL_INEXISTENTE: 'La hora no existe debido al cambio de horario estacional.',
      CONCURRENCY_CONFLICT: 'El evento cambió en otra sesión. Recarga la información e inténtalo de nuevo.',
      EVENTO_CON_PAGOS: 'El evento tiene pagos; debes cancelarlo o gestionar una devolución en lugar de eliminarlo.',
      ANTICIPO_REQUERIDO_PARA_CONFIRMAR: 'La agenda requiere un anticipo para confirmar este evento.',
      TOTAL_MENOR_A_PAGADO: 'El total del evento no puede ser menor que el monto pagado.',
      FECHA_PAGO_FUTURA: 'La fecha del pago no puede ser posterior al día de hoy en la zona del evento.',
      HORAS_EXTRA_INVALIDAS: 'Las horas extra deben ser un entero mayor o igual que cero.',
    }
    const meta = error.meta as EventoProblemDetails['meta']
    return { code, message: messages[code ?? ''] ?? error.message, meta }
  }
  return { message: error instanceof Error ? error.message : 'No fue posible cargar los eventos.' }
}

export function useEventosAgenda(agendaId: number | null | undefined, visibleMonth: Date, incluirCancelados = false) {
  const [requestState, setRequestState] = useState<{
    key: string
    eventos: EventoResumen[]
    loading: boolean
    error: EventoAgendaError | null
  }>({ key: '', eventos: [], loading: false, error: null })
  const [requestVersion, setRequestVersion] = useState(0)
  const year = visibleMonth.getFullYear()
  const monthIndex = visibleMonth.getMonth()
  const visibleRange = useMemo(() => getVisibleMonthRange(new Date(year, monthIndex, 1)), [year, monthIndex])
  const requestKey = JSON.stringify([agendaId ?? null, visibleRange.desde, visibleRange.hasta, incluirCancelados])
  const refetch = useCallback(() => setRequestVersion((version) => version + 1), [])
  const applyEvento = useCallback((evento: EventoDetalle) => {
    setRequestState(current => {
      if (current.key !== requestKey) return current
      const exists = current.eventos.some(item => item.id === evento.id)
      const eventos = exists
        ? current.eventos.map(item => item.id === evento.id ? evento : item)
        : [...current.eventos, evento]
      return { ...current, eventos: eventos.sort((a, b) => a.inicioLocal.localeCompare(b.inicioLocal)) }
    })
  }, [requestKey])

  useEffect(() => {
    if (!agendaId || agendaId <= 0) return
    const controller = new AbortController()
    let current = true
    const load = async () => {
      setRequestState({ key: requestKey, eventos: [], loading: true, error: null })
      try {
        const items = await getEventos({ agendaId, desde: visibleRange.desde, hasta: visibleRange.hasta, incluirCancelados, signal: controller.signal })
        if (current) setRequestState({ key: requestKey, eventos: items, loading: false, error: null })
      } catch (reason: unknown) {
        if (current && !(reason instanceof DOMException && reason.name === 'AbortError')) {
          setRequestState({ key: requestKey, eventos: [], loading: false, error: getEventoErrorMessage(reason) })
        }
      }
    }
    void load()
    return () => { current = false; controller.abort() }
  }, [agendaId, visibleRange.desde, visibleRange.hasta, incluirCancelados, requestKey, requestVersion])

  const hasValidAgenda = Boolean(agendaId && agendaId > 0)
  const stateMatchesCurrentRequest = requestState.key === requestKey
  return {
    eventos: hasValidAgenda && stateMatchesCurrentRequest ? requestState.eventos : [],
    loading: hasValidAgenda && (!stateMatchesCurrentRequest || requestState.loading),
    error: hasValidAgenda && stateMatchesCurrentRequest ? requestState.error : null,
    refetch,
    applyEvento,
  }
}
