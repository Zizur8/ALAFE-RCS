import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useWorkspace } from '../../context/WorkspaceContext'
import { filterMonedasByUse, getMonedas, type MonedaCatalogo } from '../../features/catalogos/catalogosService'
import type { ClienteOptionDto } from '../../features/clientes/clientesService'
import {
  addWholeHoursToLocalDateTime,
  buildLocalDateTime,
  extractLocalDate,
  extractLocalTime,
  formatLocalClock,
} from '../../features/eventos/dateUtils'
import { confirmarEvento, createEvento, getEventoById, updateEvento } from '../../features/eventos/eventosService'
import type {
  CreateEventoPayload,
  DesambiguacionDst,
  EventoDetalle,
  EventoProblemDetails,
  EventoTraslapeMeta,
} from '../../features/eventos/types'
import { getEventoErrorMessage } from '../../features/eventos/useEventosAgenda'
import { calculateEquivalent, isUsdMxnPair, normalizeDecimalInput } from '../../features/eventos/currencyUtils'
import EventClientSection from './EventClientSection'
import EventFinanceAside from './EventFinanceAside'
import EventScheduleSection, { type EventComposerFormState } from './EventScheduleSection'
import './EventComposer.css'

export interface EventComposerProps {
  open: boolean
  agendaId: number
  agendaNombreEventoDefault: string
  monedaCodigo: string
  exigirAnticipoParaConfirmar: boolean
  agendaSettingsLoading: boolean
  agendaSettingsUnavailable: boolean
  horariosSugeridosPorDia: Record<string, { start: string; end: string; activo: boolean }>
  initialRange: { startDate: string; endDate: string }
  editingEventoId?: number | null
  onClose: () => void
  onSaved: (evento?: EventoDetalle) => void
  onOpenPayments?: (eventoId: number) => void
}

const initialTimes = (date: string, schedule: EventComposerProps['horariosSugeridosPorDia']) => {
  const weekday = new Date(`${date}T12:00:00`).getDay()
  const keys = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
  const day = schedule[keys[weekday]]
  return day && /^([01]\d|2[0-3]):[0-5]\d/.test(day.start) && /^([01]\d|2[0-3]):[0-5]\d/.test(day.end) && day.start !== day.end ? day : { start: '10:00', end: '22:00' }
}

function toEventDraft(e: EventoDetalle): EventComposerFormState {
  return {
  titulo: e.titulo,
  fechaInicio: extractLocalDate(e.inicioLocal),
  fechaFin: extractLocalDate(e.finLocal),
  horaInicio: extractLocalTime(e.inicioLocal),
  horaFin: extractLocalTime(e.finLocal),
  especial: e.esEventoEspecial,
  decoracion: e.tieneDecoracion,
  decoracionFecha: e.decoracionInicioLocal
    ? extractLocalDate(e.decoracionInicioLocal)
    : extractLocalDate(e.inicioLocal),
  decoracionHora: e.decoracionInicioLocal ? extractLocalTime(e.decoracionInicioLocal) : '',
  costoBase: String(e.costoBase),
  horasExtra: String(e.horasExtra),
  costoHoraExtra: String(e.costoHoraExtra),
  anticipo: String(e.anticipoMonto),
  anticipoMoneda: e.anticipoMonedaCodigo ?? e.monedaCodigo,
  tipoCambio: e.anticipoTipoCambio ? String(e.anticipoTipoCambio) : '',
  notas: e.notas ?? '',
  }
}

export default function EventComposer(props: EventComposerProps) {
  const { user, hasPermission } = useAuth()
  const { globalConfig, globalConfigLoading } = useWorkspace()
  const tipoCambioUsdMxn = globalConfig?.tipoCambioUsdMxn ?? 18
  const isEdit = Boolean(props.editingEventoId)
  const canConsultClients = hasPermission('clientes.consultar')
  const canRecordAdvance = Boolean(user?.esPropietario || hasPermission('movimientos.registrar'))
  const identity = `${props.open}:${props.agendaId}:${props.editingEventoId ?? 'new'}`
  const identityRef = useRef(identity)
  useLayoutEffect(() => { identityRef.current = identity }, [identity])
  const mountedRef = useRef(false)
  const mutationRef = useRef(false)
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])
  const defaultTitleDependency = isEdit ? '' : props.agendaNombreEventoDefault
  const waitingForNewEventDefaults = !isEdit && (props.agendaSettingsLoading || globalConfigLoading)
  const [detail, setDetail] = useState<EventoDetalle | null>(null)
  const effectiveCurrency = isEdit && detail ? detail.monedaCodigo : props.monedaCodigo
  const [blocked, setBlocked] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{
    code?: string
    message: string
    meta?: EventoProblemDetails['meta']
  } | null>(null)
  const [ambiguity, setAmbiguity] = useState<DesambiguacionDst | ''>('')
  const [currencies, setCurrencies] = useState<MonedaCatalogo[]>([])
  const [selectedClient, setSelectedClient] = useState<ClienteOptionDto | null>(null)
  const [invalidFields, setInvalidFields] = useState<string[]>([])
  const [confirmWithoutAdvance, setConfirmWithoutAdvance] = useState(false)
  useEffect(() => {
    if (props.exigirAnticipoParaConfirmar) setConfirmWithoutAdvance(false)
  }, [props.exigirAnticipoParaConfirmar])
  const [advanceMethod, setAdvanceMethod] = useState<'Efectivo' | 'Transferencia'>('Efectivo')
  const [advanceReference, setAdvanceReference] = useState('')
  const [advancePaymentDate, setAdvancePaymentDate] = useState('')
  const [advanceDateModified, setAdvanceDateModified] = useState(false)
  const [editHasUnsavedChanges, setEditHasUnsavedChanges] = useState(false)
  const [form, setForm] = useState<EventComposerFormState>({
    titulo: props.agendaNombreEventoDefault || 'Evento',
    fechaInicio: props.initialRange.startDate,
    fechaFin: props.initialRange.endDate,
    horaInicio: '',
    horaFin: '',
    especial: false,
    decoracion: false,
    decoracionFecha: props.initialRange.startDate,
    decoracionHora: '',
    costoBase: '',
    horasExtra: '0',
    costoHoraExtra: '',
    anticipo: '',
    anticipoMoneda: props.monedaCodigo,
    tipoCambio: '',
    notas: '',
  })

  useEffect(() => {
    if (!props.open) return
    if (waitingForNewEventDefaults) {
      setLoading(true)
      return
    }
    let live = true
    const load = async () => {
      setLoading(true)
      setError(null)
      setBlocked(false)
      setDetail(null)
      setAdvanceMethod('Efectivo')
      setAdvanceReference('')
      setAdvanceDateModified(false)
      setEditHasUnsavedChanges(false)
      const now = new Date()
      const localDateTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      setAdvancePaymentDate(localDateTime)
      try {
        const currencyList = await getMonedas()
        if (!live) return
        setCurrencies(currencyList)
        if (props.editingEventoId) {
          const e = await getEventoById(props.editingEventoId)
          if (!live) return
          setDetail(e)
          setBlocked(e.estado === 'Cancelado')
          setSelectedClient(e.clienteId === null ? null : { id: e.clienteId, nombreCompleto: e.clienteNombre ?? 'Cliente', telefono: e.clienteTelefono, activo: true })
          setForm(toEventDraft(e))
          setConfirmWithoutAdvance(e.estado === 'Confirmado' && e.anticipoMonto === 0)
        } else {
          const suggested = initialTimes(
            props.initialRange.startDate,
            props.horariosSugeridosPorDia,
          )
          setForm({
            titulo: defaultTitleDependency.trim() || 'Evento',
            fechaInicio: props.initialRange.startDate,
            fechaFin: props.initialRange.endDate,
            horaInicio: suggested.start,
            horaFin: suggested.end,
            especial: false,
            decoracion: false,
            decoracionFecha: props.initialRange.startDate,
            decoracionHora: '',
            costoBase: '',
            horasExtra: '0',
            costoHoraExtra: '',
            anticipo: '',
            anticipoMoneda: props.monedaCodigo,
            tipoCambio: '',
            notas: '',
          })
          setSelectedClient(null)
          setConfirmWithoutAdvance(false)
        }
      } catch (e) {
        if (live) setError(getEventoErrorMessage(e))
      } finally {
        if (live) setLoading(false)
      }
    }
    void load()
    return () => {
      live = false
    }
  }, [props.open, props.editingEventoId, props.agendaId, props.agendaSettingsLoading,
    defaultTitleDependency, props.monedaCodigo, props.horariosSugeridosPorDia, props.initialRange,
    waitingForNewEventDefaults, canConsultClients])

  const update = (key: keyof EventComposerFormState, value: string | boolean) => {
    if (isEdit) setEditHasUnsavedChanges(true)
    setForm((current) => {
      if (key !== 'anticipoMoneda' || typeof value !== 'string')
        return { ...current, [key]: value }
      const sameCurrency = value === effectiveCurrency
      const useUsdMxnRate = isUsdMxnPair(value, effectiveCurrency)
      return {
        ...current,
        anticipoMoneda: value,
        tipoCambio: sameCurrency ? '1' : useUsdMxnRate ? String(tipoCambioUsdMxn) : '',
      }
    })
    setInvalidFields((fields) => fields.filter((field) => field !== key))
  }

  const total = useMemo(
    () =>
      Math.round(
        ((Number(form.costoBase) || 0) +
          (Number(form.horasExtra) || 0) * (Number(form.costoHoraExtra) || 0)) *
          100,
      ) / 100,
    [form.costoBase, form.horasExtra, form.costoHoraExtra],
  )
  const advance = (isEdit || canRecordAdvance) && form.anticipo.trim() !== '' ? Number(form.anticipo) : 0
  const paid = calculateEquivalent(advance, form.anticipoMoneda, effectiveCurrency, Number(form.tipoCambio) || 0)
  const displayedTotal = total
  const displayedPaid = isEdit && detail ? detail.montoPagado : paid
  const displayedBalance = Math.max(0, displayedTotal - displayedPaid)
  const totalBelowPaid = Boolean(isEdit && detail && displayedTotal < displayedPaid)
  const resultingState = isEdit
    ? detail?.estado === 'Confirmado'
      ? 'Confirmado'
      : 'Pendiente'
    : paid > 0 || (advance <= 0 && confirmWithoutAdvance && !props.exigirAnticipoParaConfirmar)
      ? 'Confirmado'
      : 'Pendiente'


  const duration = (() => {
    if (!form.fechaInicio || !form.fechaFin || !form.horaInicio || !form.horaFin) return null
    const start = new Date(`${form.fechaInicio}T${form.horaInicio}`).getTime()
    const end = new Date(`${form.fechaFin}T${form.horaFin}`).getTime()
    return Number.isFinite(start) && Number.isFinite(end) && end > start
      ? Number(((end - start) / 3600000).toFixed(2))
      : null
  })()
  const durationHours = Number(duration)
  const hasValidDuration = duration !== null && Number.isFinite(durationHours) && durationHours > 0
  const extraHours = Number(form.horasExtra)
  const hasValidExtraHours =
    Number.isFinite(extraHours) && Number.isInteger(extraHours) && extraHours >= 0
  const effectiveEnd =
    form.fechaFin && form.horaFin
      ? addWholeHoursToLocalDateTime(
          buildLocalDateTime(form.fechaFin, form.horaFin),
          Number(form.horasExtra) || 0,
        )
      : ''

  const handleExtraHoursChange = (value: string) => {
    if (/^\d*$/.test(value)) update('horasExtra', value)
  }

  const handleDecimalChange = (
    key: 'costoBase' | 'costoHoraExtra' | 'anticipo',
    value: string,
  ) => {
    let normalized = value
    const comma = value.lastIndexOf(',')
    const dot = value.lastIndexOf('.')
    if (comma >= 0 && dot >= 0) {
      normalized =
        comma > dot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '')
    } else if (comma >= 0) normalized = value.replace(',', '.')
    const decimalValue = normalizeDecimalInput(normalized, 2)
    if (decimalValue !== null) {
      update(key, decimalValue)
      if (error?.code === 'COSTO_INVALIDO') setError(null)
    } else {
      setInvalidFields([key])
      setError({
        code: 'COSTO_INVALIDO',
        message:
          'Usa solo números y hasta dos decimales; puedes separar los decimales con punto o coma.',
      })
    }
  }

  const handleExchangeRateChange = (value: string) => {
    const normalized = normalizeDecimalInput(value, 4)
    if (normalized !== null) update('tipoCambio', normalized)
  }

  const save = async (ev: FormEvent) => {
    ev.preventDefault()
    if (mutationRef.current) return
    setError(null)
    setInvalidFields([])
    const reject = (message: string, field?: string, code?: string) => {
      setError({ message, ...(code ? { code } : {}) })
      if (field) {
        setInvalidFields([field])
        requestAnimationFrame(() => {
          const target = document.querySelector<HTMLElement>(`[data-field="${field}"]`)
          target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          target?.focus({ preventScroll: true })
        })
      }
    }
    const titulo = form.titulo.trim()
    if (!titulo) {
      reject('El nombre del evento es obligatorio.', 'titulo')
      return
    }
    if (!form.fechaInicio || !form.horaInicio) {
      reject('Indica la fecha y hora de inicio del evento.', !form.fechaInicio ? 'fechaInicio' : 'horaInicio')
      return
    }
    if (!form.fechaFin || !form.horaFin) {
      reject('Indica la fecha y hora de fin del evento.', !form.fechaFin ? 'fechaFin' : 'horaFin')
      return
    }
    const inicioLocal = buildLocalDateTime(form.fechaInicio, form.horaInicio)
    const finLocal = buildLocalDateTime(form.fechaFin, form.horaFin)
    if (finLocal <= inicioLocal) {
      reject('La hora de fin debe ser posterior a la hora de inicio.', 'horaFin')
      return
    }
    if (form.decoracion) {
      if (!form.decoracionFecha || !form.decoracionHora) {
        reject('Indica la fecha y hora de decoración.', !form.decoracionFecha ? 'decoracionFecha' : 'decoracionHora')
        return
      }
      if (buildLocalDateTime(form.decoracionFecha, form.decoracionHora) >= inicioLocal) {
        reject('La decoración debe iniciar antes que el evento.', 'decoracionHora')
        return
      }
    }
    const costoBase = form.costoBase.trim() === '' ? Number.NaN : Number(form.costoBase)
    if (!Number.isFinite(costoBase) || costoBase < 0) {
      reject(form.costoBase.trim() === '' ? 'Ingresa el costo base del evento.' : 'Indica un costo base válido, mayor o igual que cero.', 'costoBase')
      return
    }
    if (!hasValidExtraHours) {
      reject('Las horas extra deben ser un número entero igual o mayor que cero.', 'horasExtra', 'HORAS_EXTRA_INVALIDAS')
      return
    }
    const costoHoraExtra = form.costoHoraExtra.trim() === '' ? 0 : Number(form.costoHoraExtra)
    if (!Number.isFinite(costoHoraExtra) || costoHoraExtra < 0) {
      reject('Indica un costo por hora extra válido, mayor o igual que cero.', 'costoHoraExtra')
      return
    }
    if (!isEdit && (!Number.isFinite(advance) || advance < 0)) {
      reject('Indica un anticipo válido, mayor o igual que cero.', 'anticipo')
      return
    }
    if (!isEdit && form.anticipoMoneda === effectiveCurrency && advance > total) {
      reject('El anticipo no puede ser mayor que el total del evento.', 'anticipo')
      return
    }
    if (!isEdit && advance > 0 && form.anticipoMoneda !== effectiveCurrency) {
      const rate = Number(form.tipoCambio)
      if (!Number.isFinite(rate) || rate <= 0) {
        reject('Indica un tipo de cambio mayor que cero para convertir el anticipo.', 'tipoCambio', 'TIPO_CAMBIO_INVALIDO')
        return
      }
    }
    if (!isEdit && paid > total) {
      reject('El anticipo convertido no puede ser mayor que el total del evento.', 'anticipo')
      return
    }
    if (isEdit && !detail) {
      reject('No se pudo cargar el evento para editarlo. Recarga el evento antes de guardar.')
      return
    }
    if (totalBelowPaid) {
      reject('El nuevo total queda por debajo de lo ya pagado. Ajusta los costos o registra una devolución antes de guardar.', 'costoBase', 'TOTAL_MENOR_A_PAGADO')
      return
    }
    if (!isEdit && resultingState === 'Confirmado' && props.exigirAnticipoParaConfirmar && paid <= 0) {
      reject('La agenda requiere un anticipo para confirmar.', 'anticipo', 'ANTICIPO_REQUERIDO_PARA_CONFIRMAR')
      return
    }
    const payload: CreateEventoPayload = {
      agendaId: props.agendaId,
      clienteId: selectedClient?.id ?? null,
      titulo,
      esEventoEspecial: form.especial,
      inicioLocal,
      finLocal,
      tieneDecoracion: form.decoracion,
      decoracionInicioLocal: form.decoracion
        ? buildLocalDateTime(form.decoracionFecha, form.decoracionHora)
        : null,
      desambiguacionDst: ambiguity || null,
      costoBase,
      horasExtra: extraHours,
      costoHoraExtra,
      anticipoMonto: isEdit ? (detail?.anticipoMonto ?? 0) : advance,
      anticipoMonedaCodigo: isEdit
        ? (detail?.anticipoMonedaCodigo ?? null)
        : advance
          ? form.anticipoMoneda
          : null,
      anticipoTipoCambio: isEdit
        ? (detail?.anticipoTipoCambio ?? null)
        : advance && form.anticipoMoneda !== effectiveCurrency
          ? Number(form.tipoCambio) || null
          : null,
      anticipoMetodoPago: !isEdit && advance > 0 ? advanceMethod : null,
      anticipoReferencia: !isEdit && advance > 0 ? advanceReference.trim() || null : null,
      anticipoFechaPagoLocal:
        !isEdit && advance > 0 && advanceDateModified ? `${advancePaymentDate}:00` : null,
      estado: resultingState,
      notas: form.notas || null,
    }
    mutationRef.current = true
    const saveIdentity = identity
    const isCurrent = () => mountedRef.current && identityRef.current === saveIdentity
    setSaving(true)
    try {
      let savedEvent: EventoDetalle
      if (isEdit && detail) {
        const { agendaId: _agendaId, ...editable } = payload
        void _agendaId
        const updated = await updateEvento(detail.id, { ...editable, rowVersion: detail.rowVersion })
        if (!isCurrent()) return
        setEditHasUnsavedChanges(false)
        savedEvent =
          updated.estado === 'Pendiente' && resultingState === 'Confirmado'
            ? await confirmarEvento(updated.id, { rowVersion: updated.rowVersion })
            : updated
      } else if (!isEdit) {
        savedEvent = await createEvento(payload)
      } else {
        throw new Error('No se pudo cargar el evento para editarlo.')
      }
      if (!isCurrent()) return
      props.onSaved(savedEvent)
      props.onClose()
    } catch (e) {
      if (!isCurrent()) return
      const parsed = getEventoErrorMessage(e)
      setError(parsed)
      const fieldByCode: Record<string, string> = {
        HORAS_EXTRA_INVALIDAS: 'horasExtra',
        ANTICIPO_REQUERIDO_PARA_CONFIRMAR: 'anticipo',
        TIPO_CAMBIO_INVALIDO: 'tipoCambio',
        TOTAL_MENOR_A_PAGADO: 'costoBase',
        EVENTO_TRASLAPE: 'horaInicio',
      }
      const dstField =
        parsed.code === 'HORA_LOCAL_AMBIGUA' || parsed.code === 'HORA_LOCAL_INEXISTENTE'
          ? (parsed.meta as { campo?: string } | undefined)?.campo
          : undefined
      const dstFieldMap: Record<string, string> = {
        inicioLocal: 'horaInicio',
        finLocal: 'horaFin',
        decoracionInicioLocal: 'decoracionHora',
      }
      const invalidField = fieldByCode[parsed.code ?? ''] ?? dstFieldMap[dstField ?? '']
      setInvalidFields(invalidField ? [invalidField] : [])
      if (parsed.code === 'HORA_LOCAL_AMBIGUA') setAmbiguity('Antes')
    } finally {
      mutationRef.current = false
      if (isCurrent()) setSaving(false)
    }
  }

  const reloadDetail = async () => {
    if (!props.editingEventoId) return
    const reloadIdentity = identity
    setLoading(true)
    try {
      const e = await getEventoById(props.editingEventoId)
      if (!mountedRef.current || identityRef.current !== reloadIdentity) return
      setDetail(e)
      setForm(toEventDraft(e))
      setSelectedClient(e.clienteId === null ? null : { id: e.clienteId, nombreCompleto: e.clienteNombre ?? 'Cliente', telefono: e.clienteTelefono, activo: true })
      setConfirmWithoutAdvance(e.estado === 'Confirmado' && e.anticipoMonto === 0)
      setEditHasUnsavedChanges(false)
      setInvalidFields([])
      setAmbiguity('')
      setBlocked(e.estado === 'Cancelado')
      setError(null)
    } catch (e) {
      if (mountedRef.current && identityRef.current === reloadIdentity) setError(getEventoErrorMessage(e))
    } finally {
      if (mountedRef.current && identityRef.current === reloadIdentity) setLoading(false)
    }
  }

  if (!props.open) return null
  const conflict = error?.meta && 'eventoId' in error.meta ? (error.meta as EventoTraslapeMeta) : null
  const moneyOptions = filterMonedasByUse(currencies, 'movimiento', form.anticipoMoneda)
  const currencySymbol = currencies.find((m) => m.codigo === effectiveCurrency)?.simbolo || '$'
  const close = () => { if (!mutationRef.current) props.onClose() }

  return (
    <div className="agenda-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>
      <section className="event-composer" role="dialog" aria-modal="true" aria-labelledby="composer-title">
        <header className="event-composer__header">
          <div>
            <span className="section-kicker">{isEdit ? 'EVENTO' : 'NUEVA RESERVA'}</span>
            <h2 id="composer-title">{isEdit ? 'Editar evento' : 'Agendar evento'}</h2>
          </div>
          <button type="button" className="dialog-close" aria-label="Cerrar" disabled={saving} onClick={close}>
            ×
          </button>
        </header>

        {props.agendaSettingsUnavailable ? (
          <div className="composer-sections" role="alert">No se pudo cargar la configuración de esta agenda. Recarga la página para volver a intentarlo.</div>
        ) : loading ? (
          <div className="composer-sections">Cargando…</div>
        ) : blocked ? (
          <div className="composer-sections">
            <p>Este evento está cancelado. Usa la acción Reactivar para cambiar su estado.</p>
          </div>
        ) : (
          <form className="event-composer__form" onSubmit={save} noValidate>
            <div className="composer-sections">
              <div className="composer-main-column">
                {props.horariosSugeridosPorDia[['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][new Date(`${form.fechaInicio}T12:00:00`).getDay()]]?.activo === false && (
                  <p role="status">Este día está marcado como cerrado en el horario habitual de la agenda.</p>
                )}
                <EventScheduleSection
                  form={form}
                  hasValidDuration={hasValidDuration}
                  durationHours={durationHours}
                  hasValidExtraHours={hasValidExtraHours}
                  extraHours={extraHours}
                  effectiveEnd={effectiveEnd}
                  invalidFields={invalidFields}
                  onUpdate={update}
                  onClearTitleError={() => {
                    if (error?.message === 'El nombre del evento es obligatorio.') setError(null)
                  }}
                />

                <EventClientSection
                  key={identity}
                  searchIdentity={identity}
                  selected={selectedClient ?? undefined}
                  canConsultClients={canConsultClients}
                  canManageClients={hasPermission('clientes.gestionar')}
                  saving={saving}
                  errorMessage={error?.message}
                  onSelectClient={(client) => {
                    setSelectedClient(client)
                    if (isEdit) setEditHasUnsavedChanges(true)
                  }}
                  onClientCreated={(created) => {
                    setSelectedClient(created)
                    if (isEdit) setEditHasUnsavedChanges(true)
                  }}
                  onError={setError}
                />

                <label className="composer-field composer-notes">
                  Notas
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={form.notas}
                    onChange={(e) => update('notas', e.target.value)}
                    placeholder="Indicaciones adicionales…"
                  />
                </label>
              </div>

              <EventFinanceAside
                isEdit={isEdit}
                canRecordAdvance={canRecordAdvance}
                monedaCodigo={effectiveCurrency}
                tipoCambioUsdMxn={tipoCambioUsdMxn}
                currencySymbol={currencySymbol}
                moneyOptions={moneyOptions}
                form={form}
                hasValidExtraHours={hasValidExtraHours}
                extraHours={extraHours}
                advance={advance}
                paid={paid}
                total={total}
                displayedTotal={displayedTotal}
                displayedPaid={displayedPaid}
                displayedBalance={displayedBalance}
                totalBelowPaid={totalBelowPaid}
                invalidFields={invalidFields}
                resultingState={resultingState}
                exigirAnticipoParaConfirmar={props.exigirAnticipoParaConfirmar}
                confirmWithoutAdvance={confirmWithoutAdvance}
                advanceMethod={advanceMethod}
                advanceReference={advanceReference}
                advancePaymentDate={advancePaymentDate}
                editHasUnsavedChanges={editHasUnsavedChanges}
                canOpenPayments={Boolean(isEdit && detail && props.onOpenPayments)}
                onUpdate={update}
                onDecimalChange={handleDecimalChange}
                onExchangeRateChange={handleExchangeRateChange}
                onExtraHoursChange={handleExtraHoursChange}
                onSetAdvanceMethod={setAdvanceMethod}
                onSetAdvanceReference={setAdvanceReference}
                onAdvancePaymentDateChange={(dateTime) => {
                  setAdvanceDateModified(true)
                  setAdvancePaymentDate(dateTime)
                }}
                onSetConfirmWithoutAdvance={setConfirmWithoutAdvance}
                onOpenPayments={() => {
                  if (!detail || !props.onOpenPayments) return
                  if (
                    editHasUnsavedChanges &&
                    !window.confirm(
                      'Hay cambios sin guardar. Se conservarán al volver a esta edición. ¿Deseas abrir pagos y devoluciones?',
                    )
                  ) {
                    return
                  }
                  props.onOpenPayments(detail.id)
                }}
              />
            </div>

            {error && (
              <div className="composer-feedback composer-feedback--error" role="alert" aria-live="assertive">
                <svg className="composer-feedback__icon" aria-hidden="true" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/><path d="M10 6v4m0 3h.01"/></svg>
                <div className="composer-feedback__content"><strong>Revisa los campos marcados</strong>
                <p>
                  {conflict
                    ? `Se empalma con “${conflict.titulo}” (${extractLocalTime(conflict.inicioLocal)}–${extractLocalTime(conflict.finLocal)}${conflict.horasExtra > 0 ? `; fin efectivo ${formatLocalClock(conflict.finEfectivoLocal)} (${conflict.horasExtra} h extra)` : ''}).`
                    : error.message}
                </p>
                {error.code === 'HORA_LOCAL_AMBIGUA' && (
                  <label className="composer-field">
                    Hora local repetida
                    <span className="composer-select-wrap">
                      <select
                        value={ambiguity}
                        onChange={(e) => setAmbiguity(e.target.value as DesambiguacionDst)}
                      >
                        <option value="">Selecciona una ocurrencia</option>
                        <option value="Antes">Antes</option>
                        <option value="Despues">Después</option>
                      </select>
                      <svg className="composer-select-wrap__chevron" aria-hidden="true" viewBox="0 0 16 16">
                        <path d="M4.2 6.2 8 10l3.8-3.8" />
                      </svg>
                    </span>
                  </label>
                )}
                {error.code === 'CONCURRENCY_CONFLICT' && (
                  <button type="button" onClick={() => void reloadDetail()}>
                    Recargar evento
                  </button>
                )}
                </div>
                <button type="button" className="composer-feedback__dismiss" aria-label="Descartar alerta" onClick={() => setError(null)}><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
              </div>
            )}

            <footer className="event-composer__footer">
              <div>
                <button type="button" className="cancel-button" disabled={saving} onClick={close}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="new-event-button"
                  disabled={saving || (isEdit && !detail)}
                >
                  {saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Agendar evento'}
                </button>
              </div>
            </footer>
          </form>
        )}
      </section>
    </div>
  )
}
