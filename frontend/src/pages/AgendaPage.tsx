import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useWorkspace } from '../context/WorkspaceContext'
import { useEventosAgenda } from '../features/eventos/useEventosAgenda'
import {
  extractLocalDate,
  formatCurrency,
  formatLocalClock,
  formatLocalDate,
  formatLocalTimeRange,
  getEventoCalendarDays,
} from '../features/eventos/dateUtils'
import type { EventoEstado, EventoResumen } from '../features/eventos/types'
import { useConfiguracionAgenda } from '../features/configuracion/useConfiguracionAgenda'
import EventComposer from '../components/agenda/EventComposer'
import EventActionDialog from '../components/agenda/EventActionDialog'
import EventPaymentsDialog from '../components/agenda/EventPaymentsDialog'
import type { EventAction } from '../components/agenda/types'
import '../components/modules/Modules.css'

const sundayFirstWeekdays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const saturdayFirstWeekdays = ['Sáb', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie']
const CALENDAR_STATUS_ORDER: EventoEstado[] = ['Confirmado', 'Pendiente', 'Cancelado']
const keyDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const capitalizeFirst = (value: string) =>
  value ? `${value[0].toLocaleUpperCase('es-MX')}${value.slice(1)}` : value
const monthTitle = (d: Date) =>
  capitalizeFirst(new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(d))
const dayTitle = (d: Date, format: Parameters<typeof formatLocalDate>[1]) =>
  `${capitalizeFirst(new Intl.DateTimeFormat('es-MX', { weekday: 'long' }).format(d))} · ${formatLocalDate(`${keyDate(d)}T00:00:00`, format)}`
const fullDayLabel = (d: Date) =>
  new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
const buildCalendarDayAriaLabel = (d: Date, dayEvents: EventoResumen[], isToday: boolean) => {
  const parts = [fullDayLabel(d)]
  if (isToday) parts.push('hoy')
  if (dayEvents.length === 0) {
    parts.push('sin eventos')
    return parts.join(', ')
  }
  const statusSummary: string[] = []
  const confirmedCount = dayEvents.filter((e) => e.estado === 'Confirmado').length
  const pendingCount = dayEvents.filter((e) => e.estado === 'Pendiente').length
  const canceledCount = dayEvents.filter((e) => e.estado === 'Cancelado').length
  if (confirmedCount > 0) {
    statusSummary.push(`${confirmedCount} ${confirmedCount === 1 ? 'confirmado' : 'confirmados'}`)
  }
  if (pendingCount > 0) {
    statusSummary.push(`${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'}`)
  }
  if (canceledCount > 0) {
    statusSummary.push(`${canceledCount} ${canceledCount === 1 ? 'cancelado' : 'cancelados'}`)
  }
  const totalText = `${dayEvents.length} ${dayEvents.length === 1 ? 'evento' : 'eventos'}`
  parts.push(statusSummary.length > 0 ? `${totalText}: ${statusSummary.join(', ')}` : totalText)
  return parts.join(', ')
}

function AgendaWorkspace() {
  const { hasPermission, user } = useAuth()
  const { activeModule, agendas, selectedAgenda, selectedAgendaId, setSelectedAgendaId, setActiveModule, globalConfig } = useWorkspace()
  const dateFormat = globalConfig?.formatoFecha ?? 'DD/MM/YYYY'
  const weekendFirst = globalConfig?.mostrarFinesDeSemanaPrimero ?? false
  const [today] = useState(() => new Date())
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selectedDay, setSelectedDay] = useState(today)
  const [showCanceled, setShowCanceled] = useState(false)
  const [composer, setComposer] = useState<{
    open: boolean
    range: { startDate: string; endDate: string }
    editId: number | null
  }>({
    open: false,
    range: { startDate: keyDate(today), endDate: keyDate(today) },
    editId: null,
  })
  const [action, setAction] = useState<{ action: EventAction; id: number } | null>(null)
  const [paymentsEventId, setPaymentsEventId] = useState<number | null>(null)

  const agendaId = selectedAgenda ? Number(selectedAgenda.id) : null
  const canView = hasPermission('eventos.consultar')
  const canReadMovements = Boolean(user?.esPropietario || hasPermission('movimientos.consultar'))
  const { eventos, loading, error, refetch, applyEvento } = useEventosAgenda(
    canView ? agendaId : null,
    month,
    showCanceled,
  )
  const { config, schedule, isLoading: agendaSettingsLoading } = useConfiguracionAgenda(agendaId)

  const eventDays = (e: EventoResumen) => getEventoCalendarDays(e)
  const eventsForDay = (d: Date) =>
    eventos
      .filter((e) => eventDays(e).includes(keyDate(d)))
      .sort((a, b) => a.inicioLocal.localeCompare(b.inicioLocal))
  const openCreate = (d: Date, end = d) => {
    setSelectedDay(d)
    setComposer({
      open: true,
      range: { startDate: keyDate(d), endDate: keyDate(end) },
      editId: null,
    })
  }
  const openEdit = (id: number) =>
    setComposer({
      open: true,
      range: { startDate: keyDate(selectedDay), endDate: keyDate(selectedDay) },
      editId: id,
    })
  const shiftSelectedDay = (deltaDays: number) => {
    const next = new Date(
      selectedDay.getFullYear(),
      selectedDay.getMonth(),
      selectedDay.getDate() + deltaDays,
    )
    setSelectedDay(next)
    if (next.getFullYear() !== month.getFullYear() || next.getMonth() !== month.getMonth()) {
      setMonth(new Date(next.getFullYear(), next.getMonth(), 1))
    }
  }

  if (activeModule !== 'agenda') return null
  if (!canView) {
    return (
      <section className="agenda-empty-state">
        <h1>Agenda no disponible</h1>
        <p>Tu rol no tiene el permiso eventos.consultar.</p>
      </section>
    )
  }

  if (!selectedAgenda || agendaId === null) {
    return <section className="agenda-empty-state">
      <h1>No hay agendas disponibles</h1>
      <p>No tienes agendas asignadas o creadas.</p>
      {(user?.esPropietario || hasPermission('agendas.administrar')) && <button type="button" onClick={() => setActiveModule('configuracion')}>Ir a Configuración</button>}
    </section>
  }

  const weekStart = weekendFirst ? 6 : 0
  const nativeOffset = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
  const offset = (nativeOffset - weekStart + 7) % 7
  const nDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const days = Array.from({ length: Math.ceil((offset + nDays) / 7) * 7 }, (_, i) => i - offset + 1)
  const weekdays = weekendFirst ? saturdayFirstWeekdays : sundayFirstWeekdays
  const closeAction = () => setAction(null)
  const todayKey = keyDate(today)
  const selectedDayKey = keyDate(selectedDay)
  const selectedDayEvents = eventsForDay(selectedDay)

  return (
    <>
      <div className={`agenda-page-heading${agendas.length > 1 ? ' agenda-page-heading--multi' : ''}`}>
        <div>
          <span className="section-kicker">AGENDA</span>
          <h1>{selectedAgenda.name}</h1>
          {agendas.length > 1 ? (
            <label className="agenda-switcher-label">
              <span className="agenda-switcher-label__text">Agenda activa</span>
              <span className="agenda-select-wrap">
                <select
                  aria-label="Cambiar agenda activa"
                  value={selectedAgendaId}
                  onChange={(event) => {
                    setSelectedAgendaId(event.target.value)
                    setComposer((current) => ({ ...current, open: false, editId: null }))
                    setAction(null)
                    setPaymentsEventId(null)
                  }}
                >
                  {agendas.map((agenda) => (
                    <option key={agenda.id} value={agenda.id}>
                      {agenda.name}
                    </option>
                  ))}
                </select>
                <svg className="agenda-select-wrap__chevron" aria-hidden="true" viewBox="0 0 16 16">
                  <path d="M4.2 6.2 8 10l3.8-3.8" />
                </svg>
              </span>
            </label>
          ) : agendas.length === 1 ? (
            <p className="agenda-current-label">Agenda activa</p>
          ) : null}
        </div>
        {hasPermission('eventos.crear') && (
          <button type="button" className="new-event-button" onClick={() => openCreate(selectedDay)}>
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <path d="M10 4v12M4 10h12" />
            </svg>
            Nuevo evento
          </button>
        )}
      </div>

      <div className="agenda-workspace">
        <div className="agenda-calendar-column">
          <section className="calendar-panel">
            <div className="calendar-panel__toolbar">
              <h2>{monthTitle(month)}</h2>
              <div className="month-controls">
                <label className="canceled-toggle">
                  <input
                    type="checkbox"
                    checked={showCanceled}
                    onChange={(e) => setShowCanceled(e.target.checked)}
                  />
                  <span>Mostrar cancelados</span>
                </label>
                <div className="month-arrows">
                  <button
                    type="button"
                    aria-label="Mes anterior"
                    onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                  >
                    <svg aria-hidden="true" viewBox="0 0 20 20">
                      <path d="m12.5 4.5-5 5.5 5 5.5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="today-button"
                    onClick={() => {
                      setMonth(new Date(today.getFullYear(), today.getMonth(), 1))
                      setSelectedDay(today)
                    }}
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    aria-label="Mes siguiente"
                    onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                  >
                    <svg aria-hidden="true" viewBox="0 0 20 20">
                      <path d="m7.5 4.5 5 5.5-5 5.5" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            <div className="month-grid">
              {weekdays.map((w) => (
                <div className="month-grid__weekday" key={w}>
                  {w}
                </div>
              ))}
              {days.map((num, i) => {
                if (num < 1 || num > nDays) {
                  return <div className="month-grid__empty" key={`empty${i}`} aria-hidden="true" />
                }
                const d = new Date(month.getFullYear(), month.getMonth(), num)
                const dayKey = keyDate(d)
                const isToday = dayKey === todayKey
                const isSelected = dayKey === selectedDayKey
                const es = eventsForDay(d)
                const presentStatuses = CALENDAR_STATUS_ORDER.filter((status) =>
                  es.some((evento) => evento.estado === status),
                )
                const countBadge = es.length > 9 ? '9+' : String(es.length)
                const stateClasses = `${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`

                return (
                  <div
                    className={`month-grid__cell${stateClasses}${es.length > 0 ? ' has-event' : ''}`}
                    key={dayKey}
                    onClick={(event) => {
                      if (event.target === event.currentTarget) setSelectedDay(d)
                    }}
                    onDoubleClick={(event) => {
                      if (event.target === event.currentTarget && hasPermission('eventos.crear')) {
                        openCreate(d)
                      }
                    }}
                  >
                    <button
                      type="button"
                      className={`calendar-day${stateClasses}${es.length > 0 ? ' has-event' : ''}`}
                      aria-label={buildCalendarDayAriaLabel(d, es, isToday)}
                      aria-pressed={isSelected}
                      aria-current={isToday ? 'date' : undefined}
                      onClick={() => setSelectedDay(d)}
                      onDoubleClick={() => hasPermission('eventos.crear') && openCreate(d)}
                    >
                      <span className="calendar-day__number">{num}</span>
                      <span className="calendar-day__indicators" aria-hidden="true">
                        {es.length > 0 && (
                          <>
                            <span className="calendar-day__dots">
                              {presentStatuses.map((status) => (
                                <i
                                  key={status}
                                  className={`calendar-day__dot calendar-day__dot--${status.toLowerCase()}`}
                                />
                              ))}
                            </span>
                            <span className="calendar-day__count">{countBadge}</span>
                          </>
                        )}
                      </span>
                    </button>
                    {es.slice(0, 2).map((e) => (
                      <button
                        type="button"
                        className="calendar-day__event"
                        key={e.id}
                        onClick={() => setSelectedDay(d)}
                        onDoubleClick={() => hasPermission('eventos.editar') && openEdit(e.id)}
                      >
                        <span>{e.titulo}</span>
                      </button>
                    ))}
                  </div>
                )
              })}
            </div>

            <div className="calendar-legend" role="note" aria-label="Leyenda de estados del calendario">
              <span>
                <i className="legend-dot legend-dot--confirmed" aria-hidden="true" />
                Confirmado
              </span>
              <span>
                <i className="legend-dot legend-dot--pending" aria-hidden="true" />
                Pendiente
              </span>
              <span>
                <i className="legend-dot legend-dot--canceled" aria-hidden="true" />
                Cancelado
              </span>
              <span>
                <i className="legend-dot legend-dot--today" aria-hidden="true" />
                Hoy
              </span>
              <span>
                <i className="legend-dot legend-dot--selected" aria-hidden="true" />
                Seleccionado
              </span>
            </div>
          </section>

          {config?.mostrarNotaGeneral && config.notaGeneral && (
            <>
              <aside
                className="agenda-general-note agenda-general-note--desktop"
                aria-label={`Nota general de la agenda ${selectedAgenda.name}`}
              >
                <span className="agenda-general-note__icon" aria-hidden="true">
                  i
                </span>
                <div>
                  <strong>Nota general · {selectedAgenda.name}</strong>
                  <small className="agenda-general-note__scope">
                    Nota permanente de esta agenda (no exclusiva del día seleccionado)
                  </small>
                  <p>{config.notaGeneral}</p>
                </div>
              </aside>

              <details
                key={selectedAgenda.id}
                className="agenda-general-note agenda-general-note--mobile"
              >
                <summary className="agenda-general-note__summary">
                  <span className="agenda-general-note__icon" aria-hidden="true">
                    i
                  </span>
                  <span className="agenda-general-note__heading">
                    <strong>Nota general · {selectedAgenda.name}</strong>
                    <small>Aplica a toda la agenda, no solo al día elegido</small>
                  </span>
                  <span className="agenda-general-note__chevron" aria-hidden="true">
                    <svg viewBox="0 0 20 20">
                      <path d="m5.5 7.5 4.5 5 4.5-5" />
                    </svg>
                  </span>
                </summary>
                <div className="agenda-general-note__body">
                  <p>{config.notaGeneral}</p>
                </div>
              </details>
            </>
          )}
        </div>

        <section className="selected-day">
          <div className={`selected-day__heading${hasPermission('eventos.crear') ? '' : ' selected-day__heading--no-create'}`}>
            <div className="selected-day__title-group">
              <span className="section-kicker">FECHA SELECCIONADA</span>
              <h2>{dayTitle(selectedDay, dateFormat)}</h2>
            </div>
            <div className="selected-day__nav" role="group" aria-label="Cambiar fecha seleccionada">
              <button
                type="button"
                aria-label="Día anterior"
                onClick={() => shiftSelectedDay(-1)}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20">
                  <path d="m12.5 4.5-5 5.5 5 5.5" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Día siguiente"
                onClick={() => shiftSelectedDay(1)}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20">
                  <path d="m7.5 4.5 5 5.5-5 5.5" />
                </svg>
              </button>
            </div>
            {hasPermission('eventos.crear') && (
              <button type="button" className="selected-day__new" onClick={() => openCreate(selectedDay)}>
                <svg aria-hidden="true" viewBox="0 0 20 20">
                  <path d="M10 4v12M4 10h12" />
                </svg>
                Agregar
              </button>
            )}
          </div>

          {loading && <p>Cargando eventos…</p>}
          {error && <p role="alert">{error.message}</p>}

          {selectedDayEvents.map((e) => {
            const totalValue = Number(e.montoTotal)
            const total = Number.isFinite(totalValue) ? totalValue : 0
            const saldoValue = Number(e.saldoPendiente)
            const saldo = Number.isFinite(saldoValue) ? saldoValue : 0
            const pagadoValue = Number(e.montoPagado)
            const pagado = Number.isFinite(pagadoValue) ? pagadoValue : Math.max(0, total - saldo)
            const confirmBlocked = Boolean(config?.exigirAnticipoParaConfirmar && pagado <= 0)
            const nota =
              typeof e.notas === 'string' && e.notas.trim().length > 0 ? e.notas.trim() : null

            return (
              <article className="event-card event-preview" key={e.id}>
                <div className="event-preview__top">
                  <strong className="event-preview__time">
                    {formatLocalTimeRange(e.inicioLocal, e.finLocal)}
                  </strong>
                  <span className={`event-card__status event-card__status--${e.estado.toLowerCase()}`}>
                    {e.estado}
                  </span>
                  {hasPermission('eventos.editar') && e.estado !== 'Cancelado' && (
                    <button type="button" id={`edit-event-${e.id}`} className="event-preview__edit" onClick={() => openEdit(e.id)}>
                      <svg aria-hidden="true" viewBox="0 0 20 20">
                        <path d="m4 13.8-.8 3 3-.8L16 8.2 11.8 4 2 13.8Z" />
                        <path d="m10.8 5 4.2 4.2" />
                      </svg>
                      Editar
                    </button>
                  )}
                </div>

                <div className="event-preview__title">
                  <h3>{e.titulo}</h3>
                  <p>{e.clienteNombre ?? 'Sin cliente'}</p>
                </div>

                <div className="event-tags">
                  {e.horasExtra > 0 && (
                    <span className="event-tag event-tag--hours">
                      +{e.horasExtra} h extra · termina{' '}
                      {extractLocalDate(e.finEfectivoLocal) !== extractLocalDate(e.finLocal)
                        ? `${formatLocalDate(e.finEfectivoLocal, dateFormat)} `
                        : ''}
                      {formatLocalClock(e.finEfectivoLocal)}
                    </span>
                  )}
                  <span
                    className={`event-tag ${e.tieneDecoracion ? 'event-tag--decoration' : 'event-tag--neutral'}`}
                  >
                    {e.tieneDecoracion && e.decoracionInicioLocal
                      ? `Decoración · ${formatLocalClock(e.decoracionInicioLocal)}`
                      : 'Sin decoración'}
                  </span>
                  {e.esEventoEspecial && (
                    <span className="event-tag event-tag--special">Evento especial</span>
                  )}
                </div>

                {nota && (
                  <div className="event-preview__note" title={nota}>
                    <span>Nota</span>
                    <p>{nota}</p>
                  </div>
                )}

                <div className="event-preview__finance">
                  <div>
                    <span>Total</span>
                    <strong>{formatCurrency(total, e.monedaCodigo)}</strong>
                  </div>
                  <div>
                    <span>Pagado</span>
                    <strong>{formatCurrency(pagado, e.monedaCodigo)}</strong>
                  </div>
                  <div className={saldo === 0 ? 'is-settled' : 'is-balance'}>
                    <span>Saldo</span>
                    <strong>
                      {saldo === 0
                        ? `${formatCurrency(saldo, e.monedaCodigo)} · Liquidado`
                        : formatCurrency(saldo, e.monedaCodigo)}
                    </strong>
                  </div>
                </div>

                <div className="event-card__actions">
                  {canReadMovements && (
                    <button
                      type="button"
                      id={`payments-event-${e.id}`} className="event-preview__payments"
                      onClick={() => setPaymentsEventId(e.id)}
                    >
                      <svg aria-hidden="true" viewBox="0 0 20 20">
                        <rect x="3" y="4" width="14" height="12" rx="2" />
                        <path d="M3 8h14m-9 4h4" />
                      </svg>
                      Pagos y devoluciones
                    </button>
                  )}

                  {(hasPermission('eventos.editar') || hasPermission('eventos.eliminar')) && (
                    <div className="event-card__secondary-actions">
                      {e.estado === 'Pendiente' && hasPermission('eventos.editar') && (
                        <button
                          type="button"
                          className="event-card__confirm"
                          disabled={agendaSettingsLoading || !config || confirmBlocked}
                          aria-describedby={confirmBlocked ? `confirm-hint-${e.id}` : undefined}
                          title={confirmBlocked ? 'Registra un anticipo antes de confirmar.' : undefined}
                          onClick={() => setAction({ action: 'confirm', id: e.id })}
                        >
                          Confirmar
                        </button>
                      )}
                      {e.estado !== 'Cancelado' && hasPermission('eventos.editar') && (
                        <button type="button" onClick={() => setAction({ action: 'cancel', id: e.id })}>
                          <svg aria-hidden="true" viewBox="0 0 20 20">
                            <path d="m5 5 10 10M15 5 5 15" />
                          </svg>
                          Cancelar
                        </button>
                      )}
                      {e.estado === 'Cancelado' && hasPermission('eventos.editar') && (
                        <button type="button" onClick={() => setAction({ action: 'reactivate', id: e.id })}>
                          Reactivar
                        </button>
                      )}
                      {hasPermission('eventos.eliminar') && (
                        <button
                          type="button"
                          className="event-card__delete"
                          onClick={() => setAction({ action: 'delete', id: e.id })}
                        >
                          <svg aria-hidden="true" viewBox="0 0 20 20">
                            <path d="M4 6h12M8 6V4h4v2m3 0-.7 10H5.7L5 6m3 3v4m4-4v4" />
                          </svg>
                          Eliminar
                        </button>
                      )}
                    </div>
                  )}

                  {e.estado === 'Pendiente' && hasPermission('eventos.editar') && confirmBlocked && (
                    <small id={`confirm-hint-${e.id}`} className="event-card__confirm-hint">
                      Registra un anticipo para confirmar.
                    </small>
                  )}
                </div>
              </article>
            )
          })}

          {!loading && !selectedDayEvents.length && (
            <div className="empty-day">
              <span className="empty-day__icon" aria-hidden="true">
                <svg viewBox="0 0 20 20">
                  <rect x="3.5" y="4.5" width="13" height="12" rx="2" />
                  <path d="M6.5 3v3m7-3v3M3.5 8.5h13m-8.5 4 1.8 1.8 3.7-3.8" />
                </svg>
              </span>
              <div>
                <strong>Esta fecha está disponible</strong>
                <p>
                  {hasPermission('eventos.crear')
                    ? 'No hay eventos registrados. Usa “Agregar” para programar uno.'
                    : 'No hay eventos programados para este día.'}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      <EventComposer
        open={composer.open}
        agendaId={agendaId}
        timeZone={config?.zonaHoraria ?? selectedAgenda.timeZone}
        agendaNombreEventoDefault={selectedAgenda.defaultEventName}
        monedaCodigo={config?.monedaCodigo ?? selectedAgenda.currency}
        exigirAnticipoParaConfirmar={config?.exigirAnticipoParaConfirmar ?? false}
        agendaSettingsLoading={agendaSettingsLoading}
        agendaSettingsUnavailable={!agendaSettingsLoading && !config}
        horariosSugeridosPorDia={schedule}
        initialRange={composer.range}
        editingEventoId={composer.editId}
        onClose={() => setComposer((c) => ({ ...c, open: false }))}
        onSaved={(evento) => (evento ? applyEvento(evento) : refetch())}
        onOpenPayments={canReadMovements ? setPaymentsEventId : undefined}
      />
      {action && (
        <EventActionDialog
          action={action.action}
          eventId={action.id}
          onClose={closeAction}
          onChanged={refetch}
        />
      )}
      {canReadMovements && paymentsEventId !== null && (
        <EventPaymentsDialog
          open
          eventoId={paymentsEventId}
          canRecord={Boolean(user?.esPropietario || hasPermission('movimientos.registrar'))}
          canRefund={Boolean(user?.esPropietario || hasPermission('movimientos.devoluciones'))}
          canVoid={Boolean(user?.esPropietario || hasPermission('movimientos.anular'))}
          onClose={() => setPaymentsEventId(null)}
          onChanged={() => refetch()}
        />
      )}
    </>
  )
}

export default function AgendaPage() {
  return <AgendaWorkspace />
}
