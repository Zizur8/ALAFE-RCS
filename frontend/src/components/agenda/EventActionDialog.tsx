import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import {
  cancelarEvento,
  confirmarEvento,
  deleteEvento,
  getEventoById,
  reactivarEvento,
} from '../../features/eventos/eventosService'
import type { EventoDetalle } from '../../features/eventos/types'
import { getEventoErrorMessage } from '../../features/eventos/useEventosAgenda'
import type { EventAction } from './types'

export default function EventActionDialog({
  action,
  eventId,
  onClose,
  onChanged,
}: {
  action: EventAction
  eventId: number
  onClose: () => void
  onChanged: () => void
}) {
  const { hasPermission } = useAuth()
  const [currentAction, setCurrentAction] = useState<EventAction>(action)
  const [event, setEvent] = useState<EventoDetalle | null>(null)
  const [reason, setReason] = useState('')
  const [destination, setDestination] = useState<'Pendiente' | 'Confirmado'>('Pendiente')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canEdit = hasPermission('eventos.editar')
  const canDelete = hasPermission('eventos.eliminar')

  const refresh = async () => setEvent(await getEventoById(eventId))

  useEffect(() => {
    let live = true
    getEventoById(eventId)
      .then((loaded) => {
        if (live) setEvent(loaded)
      })
      .catch((e) => {
        if (live) setError(getEventoErrorMessage(e).message)
      })
    return () => {
      live = false
    }
  }, [eventId])

  const run = async () => {
    if (!event) return
    setBusy(true)
    setError('')
    try {
      const current = await getEventoById(eventId)
      setEvent(current)
      if (currentAction === 'confirm') {
        await confirmarEvento(eventId, { rowVersion: current.rowVersion })
      } else if (currentAction === 'cancel') {
        await cancelarEvento(eventId, {
          rowVersion: current.rowVersion,
          motivoCancelacion: reason || null,
        })
      } else if (currentAction === 'reactivate') {
        await reactivarEvento(eventId, {
          rowVersion: current.rowVersion,
          estadoDestino: destination,
        })
      } else {
        await deleteEvento(eventId)
      }
      onChanged()
      onClose()
    } catch (e) {
      const parsed = getEventoErrorMessage(e)
      setError(parsed.message)
      if (currentAction === 'delete' && parsed.code === 'EVENTO_CON_PAGOS') {
        setCurrentAction('cancel')
        setError('Este evento tiene pagos. Puedes cancelarlo desde aquí.')
        await refresh().catch(() => undefined)
      } else if (currentAction === 'reactivate' || currentAction === 'delete') {
        await refresh().catch(() => undefined)
      }
    } finally {
      setBusy(false)
    }
  }

  const title = {
    confirm: 'Confirmar evento',
    cancel: 'Cancelar evento',
    reactivate: 'Reactivar evento',
    delete: 'Eliminar evento',
  }[currentAction]
  const description = {
    confirm: 'Confirma esta reserva para marcarla como confirmada.',
    cancel: 'El evento dejará de estar activo en la agenda.',
    reactivate: 'Elige el estado con el que volverá a la agenda.',
    delete: 'Esta acción eliminará el evento permanentemente.',
  }[currentAction]
  const allowed = currentAction === 'delete' ? canDelete : canEdit

  return (
    <div className="agenda-modal-backdrop">
      <section
        className="event-dialog event-action-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-action-title"
      >
        <div className="event-dialog__top">
          <div>
            <span className="section-kicker">{event?.titulo ?? 'Evento'}</span>
            <h2 id="event-action-title">{title}</h2>
          </div>
          <button type="button" className="dialog-close" aria-label="Cerrar" onClick={onClose}>
            ×
          </button>
        </div>

        {event && <p className="event-action-description">{description}</p>}
        {event && <p className="event-action-client">Cliente · {event.clienteNombre ?? 'Sin cliente'}</p>}
        {!event && <p>Cargando evento…</p>}
        {event && currentAction === 'confirm' && event.estado !== 'Pendiente' && (
          <p>Solo se pueden confirmar eventos pendientes.</p>
        )}
        {event && currentAction === 'cancel' && (
          <label className="event-action-field">
            Motivo de cancelación <span>(opcional)</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        {event && currentAction === 'reactivate' && (
          <label className="event-action-field">
            Estado destino
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value as typeof destination)}
            >
              <option value="Pendiente">Pendiente</option>
              <option value="Confirmado">Confirmado</option>
            </select>
          </label>
        )}
        {currentAction === 'delete' && (
          <p>¿Eliminar este evento? La acción no se puede deshacer.</p>
        )}

        {error && (
          <div role="alert">
            <p>{error}</p>
          </div>
        )}

        <div className="event-dialog__actions">
          <button type="button" className="cancel-button" onClick={onClose}>
            Cerrar
          </button>
          {allowed && (
            <button
              type="button"
              className={`new-event-button${currentAction === 'cancel' || currentAction === 'delete' ? ' event-action-submit--danger' : ''}`}
              disabled={busy || !event}
              onClick={() => void run()}
            >
              {busy ? 'Procesando…' : title}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
