import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { buildLocalDateTime, extractLocalDate, formatCurrency, formatLocalClock, formatLocalDate } from '../../features/eventos/dateUtils'
import { anularMovimiento, createMovimiento, getEventoMovimientos } from '../../features/movimientos/movimientosService'
import { getMovimientoErrorMessage, type AnularMovimientoPayload, type ConceptoMovimiento, type CreateMovimientoPayload, type EventoMovimientosResponse, type MetodoPago, type MovimientoDto, type MovimientoError, type TipoMovimiento } from '../../features/movimientos/types'
import { filterMonedasByUse, getMonedas, type MonedaCatalogo } from '../../features/catalogos/catalogosService'
import { useWorkspace } from '../../context/WorkspaceContext'
import { calculateEquivalent, decimalInputError, exchangeHelpText, exchangeQuote, formatCurrencyAmount, isUsdMxnPair, parseDecimalInput } from '../../features/eventos/currencyUtils'
import './EventPaymentsDialog.css'

export interface EventPaymentsDialogProps {
  open: boolean
  eventoId: number
  canRecord: boolean
  canRefund: boolean
  canVoid: boolean
  monedas?: MonedaCatalogo[]
  onClose: () => void
  onChanged: () => void
}

const conceptLabels: Record<ConceptoMovimiento, string> = {
  Anticipo: 'Anticipo', Abono: 'Abono', Liquidacion: 'Liquidación', HorasExtra: 'Horas extra', Devolucion: 'Devolución',
}

function zonedNow(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ''
  return { date: `${value('year')}-${value('month')}-${value('day')}`, time: `${value('hour')}:${value('minute')}` }
}

function utcParts(value: string, timeZone: string) {
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

function utcDisplay(value: string | null, timeZone: string, dateFormat: Parameters<typeof formatLocalDate>[1]) {
  if (!value) return '—'
  const parts = utcParts(value, timeZone)
  return `${formatLocalDate(`${parts.date}T${parts.time}:00`, dateFormat)} · ${formatLocalClock(`${parts.date}T${parts.time}:00`)}`
}

export default function EventPaymentsDialog(props: EventPaymentsDialogProps) {
  const { globalConfig } = useWorkspace()
  const dateFormat = globalConfig?.formatoFecha ?? 'DD/MM/YYYY'
  const tipoCambioUsdMxn = globalConfig?.tipoCambioUsdMxn ?? 18
  const [summary, setSummary] = useState<EventoMovimientosResponse | null>(null)
  const [currencies, setCurrencies] = useState<MonedaCatalogo[]>(props.monedas ?? [])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<MovimientoError | null>(null)
  const [selectedOperation, setOperation] = useState<TipoMovimiento>('Pago')
  const singleOperation = props.canRefund ? 'Devolucion' : 'Pago'
  const operation = props.canRecord && props.canRefund ? selectedOperation : singleOperation
  const [concept, setConcept] = useState<ConceptoMovimiento>('Abono')
  const [conceptWasChosen, setConceptWasChosen] = useState(false)
  const [method, setMethod] = useState<MetodoPago>('Efectivo')
  const [currency, setCurrency] = useState('')
  const [amount, setAmount] = useState('')
  const [exchangeRate, setExchangeRate] = useState('1')
  const [paymentDate, setPaymentDate] = useState('')
  const [paymentTime, setPaymentTime] = useState('')
  const [ambiguity, setAmbiguity] = useState<'Antes' | 'Despues' | ''>('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [annullingId, setAnnullingId] = useState<number | null>(null)
  const [annulReason, setAnnulReason] = useState('')
  const [annulError, setAnnulError] = useState('')
  const [annulSaving, setAnnulSaving] = useState(false)

  const identity = `${props.open}:${props.eventoId}`
  const identityRef = useRef(identity)
  useLayoutEffect(() => { identityRef.current = identity }, [identity])
  const mountedRef = useRef(false)
  const mutationRef = useRef(false)
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])

  useEffect(() => {
    if (!props.open || !props.eventoId) return
    let live = true
    const load = async () => {
      setLoading(true)
      setError(null)
      setSummary(null)
      setOperation('Pago')
      setConcept('Abono')
      setConceptWasChosen(false)
      setCurrency('')
      setAmount('')
      setExchangeRate('1')
      setReference('')
      setNotes('')
      setAmbiguity('')
      setAnnullingId(null)
      try {
        const [result, currencyList] = await Promise.all([
          getEventoMovimientos(props.eventoId), props.monedas ? Promise.resolve(props.monedas) : getMonedas(),
        ])
        if (!live) return
        setSummary(result)
        setCurrencies(currencyList)
        setCurrency(result.monedaCodigo)
        const now = zonedNow(result.zonaHorariaIana)
        setPaymentDate(now.date)
        setPaymentTime(now.time)
      } catch (reason) {
        if (live) setError(getMovimientoErrorMessage(reason))
      } finally {
        if (live) setLoading(false)
      }
    }
    void load()
    return () => { live = false }
  }, [props.open, props.eventoId, props.monedas])

  const amountNumber = parseDecimalInput(amount, 2)
  const rateNumber = parseDecimalInput(exchangeRate, 4)
  const equivalent = useMemo(() => calculateEquivalent(amountNumber || 0, currency, summary?.monedaCodigo ?? currency, rateNumber || 0),
    [amountNumber, currency, rateNumber, summary?.monedaCodigo])
  const currenciesForSelect = filterMonedasByUse(currencies, 'movimiento', currency)
  const currencySymbol = currenciesForSelect.find(item => item.codigo === currency)?.simbolo || '$'
  const canPay = Boolean(props.canRecord && summary && summary.estado !== 'Cancelado' && summary.saldoPendiente > 0)
  const canRefund = Boolean(props.canRefund && summary && summary.montoPagado > 0)

  const effectiveConcept: ConceptoMovimiento =
    operation === 'Devolucion'
      ? 'Devolucion'
      : conceptWasChosen || !summary || !(amountNumber > 0)
        ? concept
        : summary.horasExtra > 0 && equivalent === Math.round(summary.horasExtra * summary.costoHoraExtra * 100) / 100
          ? 'HorasExtra'
          : equivalent === summary.saldoPendiente
            ? 'Liquidacion'
            : 'Abono'

  const setOperationMode = (value: TipoMovimiento) => {
    setOperation(value)
    setError(null)
    setAmbiguity('')
    setConcept(value === 'Devolucion' ? 'Devolucion' : 'Abono')
    setConceptWasChosen(false)
  }

  const onAmountChange = (value: string) => {
    setAmount(value)
    setConceptWasChosen(false)
  }

  const onCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency)
    setConceptWasChosen(false)
    if (nextCurrency === summary?.monedaCodigo) setExchangeRate('1')
    else if (summary && isUsdMxnPair(nextCurrency, summary.monedaCodigo)) setExchangeRate(String(tipoCambioUsdMxn))
    else setExchangeRate('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!summary || mutationRef.current || (operation === 'Pago' ? !canPay : !canRefund)) return
    setError(null)
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setError({ message: !Number.isFinite(amountNumber) && amount.trim() ? decimalInputError(2) : 'Escribe un monto mayor que cero.' })
      return
    }
    if (currency !== summary.monedaCodigo && (!Number.isFinite(rateNumber) || rateNumber <= 0)) {
      setError({ code: 'TIPO_CAMBIO_INVALIDO', message: !Number.isFinite(rateNumber) && exchangeRate.trim() ? decimalInputError(4) : 'Indica un tipo de cambio mayor que cero.' })
      return
    }
    if (!paymentDate || !paymentTime) { setError({ message: 'Indica la fecha y la hora del pago.' }); return }
    const payload: CreateMovimientoPayload = {
      tipo: operation,
      concepto: effectiveConcept,
      metodoPago: method,
      monedaCodigo: currency,
      montoOriginal: amountNumber,
      tipoCambio: currency === summary.monedaCodigo ? 1 : rateNumber,
      referencia: reference.trim() || null,
      notas: notes.trim() || null,
      fechaPagoLocal: buildLocalDateTime(paymentDate, paymentTime),
      fechaPagoAmbiguityPreference: ambiguity || null,
      eventoRowVersion: summary.eventoRowVersion,
    }
    mutationRef.current = true
    const currentIdentity = identity
    const isCurrent = () => mountedRef.current && identityRef.current === currentIdentity
    setSaving(true)
    try {
      const updated = await createMovimiento(props.eventoId, payload)
      if (!isCurrent()) return
      props.onChanged()
      if (!updated) { props.onClose(); return }
      setSummary(updated)
      setAmount('')
      setReference('')
      setNotes('')
      setAmbiguity('')
      setConcept('Abono')
      setConceptWasChosen(false)
    } catch (reason) {
      if (!isCurrent()) return
      const parsed = getMovimientoErrorMessage(reason)
      setError(parsed)
      if (parsed.code === 'HORA_LOCAL_AMBIGUA') setAmbiguity('')
    } finally { mutationRef.current = false; if (isCurrent()) setSaving(false) }
  }

  const startAnnul = (movement: MovimientoDto) => {
    setAnnullingId(movement.id)
    setAnnulReason('')
    setAnnulError('')
  }

  const confirmAnnul = async (movement: MovimientoDto) => {
    if (!props.canVoid || mutationRef.current) return
    const motivo = annulReason.trim()
    if (motivo.length < 1 || motivo.length > 300) { setAnnulError('El motivo debe tener entre 1 y 300 caracteres.'); return }
    const payload: AnularMovimientoPayload = { motivo, rowVersion: movement.rowVersion }
    mutationRef.current = true
    const currentIdentity = identity
    const isCurrent = () => mountedRef.current && identityRef.current === currentIdentity
    setAnnulSaving(true)
    setAnnulError('')
    try {
      const updated = await anularMovimiento(props.eventoId, movement.id, payload)
      if (!isCurrent()) return
      props.onChanged()
      if (!updated) { props.onClose(); return }
      setSummary(updated)
      setAnnullingId(null)
    } catch (reason) {
      if (!isCurrent()) return
      const parsed = getMovimientoErrorMessage(reason)
      setAnnulError(parsed.message)
    } finally { mutationRef.current = false; if (isCurrent()) setAnnulSaving(false) }
  }

  if (!props.open) return null

  const close = () => { if (!mutationRef.current) props.onClose() }
  return <div className="payments-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close() }} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>
    <section className="payments-dialog" role="dialog" aria-modal="true" aria-labelledby="payments-title">
      <header className="payments-header">
        <div className="payments-header__title">
          <span className="payments-kicker">MOVIMIENTOS DEL EVENTO</span>
          <h2 id="payments-title">{summary?.titulo ?? 'Pagos y devoluciones'}</h2>
          {summary && <div className="payments-subtitle"><span>{summary.clienteNombre ?? 'Sin cliente'}</span><span className={`payments-state payments-state--${summary.estado.toLowerCase()}`}>{summary.estado}</span></div>}
        </div>
        <button type="button" className="payments-close" aria-label="Cerrar" disabled={saving || annulSaving} onClick={close}>×</button>
      </header>

      {loading ? <div className="payments-loading" role="status">Cargando movimientos…</div> : error?.code && !summary ? <div className="payments-load-error" role="alert">{error.message}</div> : summary && <div className="payments-body">
        <div className="payments-summary" aria-label="Resumen financiero">
          <div><span>Total</span><strong>{formatCurrency(summary.montoTotal, summary.monedaCodigo)}</strong></div>
          <div><span>Pagado</span><strong>{formatCurrency(summary.montoPagado, summary.monedaCodigo)}</strong></div>
          <div className="payments-summary__balance"><span>Saldo pendiente</span>{summary.saldoPendiente <= 0
            ? <strong className="payments-settled">Liquidado</strong>
            : <strong>{formatCurrency(summary.saldoPendiente, summary.monedaCodigo)}</strong>}</div>
        </div>

        <div className="payments-content">
          {(props.canRecord || props.canRefund) && <section className="payments-form-panel" aria-labelledby="movement-form-title">
            <div className="payments-section-heading"><div><h3 id="movement-form-title">Registrar movimiento</h3><p>El saldo se actualiza al guardar.</p></div></div>
            <div className="payments-tabs" role="tablist" aria-label="Tipo de operación">
              {props.canRecord && <button type="button" role="tab" aria-selected={operation === 'Pago'} className={operation === 'Pago' ? 'is-active' : ''}
                disabled={!canPay} onClick={() => setOperationMode('Pago')}>Registrar pago</button>}
              {props.canRefund && <button type="button" role="tab" aria-selected={operation === 'Devolucion'} className={operation === 'Devolucion' ? 'is-active' : ''}
                disabled={!canRefund} onClick={() => setOperationMode('Devolucion')}>Devolución</button>}
            </div>
            {props.canRecord && !canPay && <p className="payments-hint" role="status">{summary.estado === 'Cancelado' ? 'Registrar pago está deshabilitado: el evento está cancelado.' : 'Registrar pago está deshabilitado: no hay saldo pendiente.'}</p>}
            {props.canRefund && !canRefund && <p className="payments-hint" role="status">Devolución está deshabilitada: no hay pagos disponibles para devolver.</p>}
            {error && <div className="payments-feedback" role="alert"><p>{error.message}</p>{error.code === 'HORA_LOCAL_AMBIGUA' && <label className="payments-field payments-ambiguity">La hora ocurrió dos veces
              <span className="payments-select-wrap">
                <select value={ambiguity} onChange={event => setAmbiguity(event.target.value as 'Antes' | 'Despues' | '')}>
                  <option value="">Elige la ocurrencia</option><option value="Antes">Antes</option><option value="Despues">Después</option>
                </select>
                <svg className="payments-select-wrap__chevron" aria-hidden="true" viewBox="0 0 16 16"><path d="M4.2 6.2 8 10l3.8-3.8" /></svg>
              </span>
            </label>}{error.code === 'CONCURRENCY_CONFLICT' && <button type="button" className="payments-text-button" onClick={() => void getEventoMovimientos(props.eventoId).then(updated => { setSummary(updated); setError(null) }).catch(reason => setError(getMovimientoErrorMessage(reason)))}>Actualizar información</button>}</div>}

            <form onSubmit={submit}>
              {operation === 'Pago' && <button type="button" className="payments-settle-button" disabled={!canPay} onClick={() => {
                setAmount(summary.saldoPendiente.toFixed(2)); setCurrency(summary.monedaCodigo); setExchangeRate('1');
                setConcept('Liquidacion'); setConceptWasChosen(true)
              }}>Liquidar saldo <strong>{formatCurrency(summary.saldoPendiente, summary.monedaCodigo)}</strong></button>}

              <div className="payments-field-row payments-field-row--amount">
                <label className="payments-field">Monto
                  <div className="payments-money-input"><span>{currencySymbol}</span><input aria-label="Monto" type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off" placeholder="0.00" value={amount} onChange={event => onAmountChange(event.target.value)} /></div>
                </label>
                <label className="payments-field">Moneda
                  <span className="payments-select-wrap">
                    <select aria-label="Moneda" value={currency || summary.monedaCodigo} onChange={event => onCurrencyChange(event.target.value)}>
                      {currenciesForSelect.map(item => <option key={item.codigo} value={item.codigo}>{item.codigo} · {item.nombre}</option>)}
                    </select>
                    <svg className="payments-select-wrap__chevron" aria-hidden="true" viewBox="0 0 16 16"><path d="M4.2 6.2 8 10l3.8-3.8" /></svg>
                  </span>
                </label>
              </div>
              {currency !== summary.monedaCodigo && <div className="payments-field-row payments-exchange-row">
                <label className="payments-field">Tipo de cambio
                  <input type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off" placeholder="1.0000" value={exchangeRate} onChange={event => { setExchangeRate(event.target.value); setConceptWasChosen(false) }} />
                  <small>{exchangeHelpText(currency, summary.monedaCodigo, tipoCambioUsdMxn)}</small>
                </label>
                <div className="payments-equivalent"><span>Equivalente</span><strong>{formatCurrencyAmount(equivalent, summary.monedaCodigo)}</strong></div>
              </div>}

              <fieldset className="payments-method"><legend>Método de pago</legend><div>
                {(['Efectivo', 'Transferencia'] as const).map(value => <button key={value} type="button" aria-pressed={method === value} className={method === value ? 'is-active' : ''} onClick={() => setMethod(value)}>{value}</button>)}
              </div></fieldset>

              {operation === 'Pago' && <label className="payments-field">Concepto
                <span className="payments-select-wrap">
                  <select aria-label="Concepto" value={effectiveConcept} onChange={event => { setConcept(event.target.value as ConceptoMovimiento); setConceptWasChosen(true) }}>
                    {(['Abono', 'Liquidacion', 'HorasExtra', 'Anticipo'] as const).map(value => <option key={value} value={value}>{conceptLabels[value]}</option>)}
                  </select>
                  <svg className="payments-select-wrap__chevron" aria-hidden="true" viewBox="0 0 16 16"><path d="M4.2 6.2 8 10l3.8-3.8" /></svg>
                </span>
              </label>}

              <fieldset className="payments-date-group"><legend>Fecha y hora del pago</legend><div className="payments-field-row">
                <label className="payments-field">Fecha<input type="date" max={zonedNow(summary.zonaHorariaIana).date} value={paymentDate} onChange={event => { setPaymentDate(event.target.value); setAmbiguity('') }} /></label>
                <label className="payments-field">Hora<input type="time" value={paymentTime} onChange={event => { setPaymentTime(event.target.value); setAmbiguity('') }} /></label>
              </div></fieldset>

              <label className="payments-field">Referencia <span className="payments-optional">opcional</span><input enterKeyHint="next" maxLength={100} value={reference} onChange={event => setReference(event.target.value)} placeholder={method === 'Transferencia' ? 'Folio SPEI / últimos 4 dígitos' : 'Número de recibo o referencia'} /></label>
              <label className="payments-field">Notas <span className="payments-optional">opcional</span><textarea rows={2} maxLength={300} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Detalle adicional…" /></label>
              <button type="submit" className={`payments-submit ${operation === 'Devolucion' ? 'payments-submit--refund' : ''}`} disabled={saving || annulSaving || (operation === 'Pago' ? !canPay : !canRefund)}>
                {saving ? 'Guardando…' : operation === 'Pago' ? 'Registrar pago' : 'Registrar devolución'}
              </button>
            </form>
          </section>}

          <section className="payments-history" aria-labelledby="payments-history-title">
            <div className="payments-section-heading"><div><h3 id="payments-history-title">Historial</h3><p>{summary.movimientos.length} {summary.movimientos.length === 1 ? 'movimiento' : 'movimientos'}</p></div></div>
            {summary.movimientos.length === 0 ? <div className="payments-empty"><span aria-hidden="true">＋</span><strong>Aún no hay movimientos</strong><p>Los pagos y devoluciones aparecerán aquí.</p></div> : <ol className="payments-list">
              {summary.movimientos.map(movement => {
                const paidDay = extractLocalDate(movement.fechaPagoLocal)
                const registered = utcParts(movement.fechaRegistroUtc, summary.zonaHorariaIana)
                const separateDays = paidDay !== registered.date
                const isRefund = movement.tipo === 'Devolucion'
                const displayAmount = isRefund ? -movement.montoEquivalente : movement.montoEquivalente
                return <li key={movement.id} className={`payments-movement ${movement.anulado ? 'is-void' : ''}`}>
                  <div className="payments-movement__top">
                    <div className="payments-badges"><span className={`payments-concept payments-concept--${isRefund ? 'refund' : 'payment'}`}>{conceptLabels[movement.concepto]}</span><span className="payments-method-badge">{movement.metodoPago}</span>{movement.anulado && <span className="payments-void-badge">Anulado</span>}</div>
                    <strong className={`payments-movement__amount ${isRefund ? 'is-refund' : ''}`}>{isRefund ? '−' : '+'}{formatCurrency(Math.abs(displayAmount), summary.monedaCodigo)}</strong>
                  </div>
                  {movement.monedaCodigo !== summary.monedaCodigo && <p className="payments-original-amount">Original: {formatCurrency(movement.montoOriginal, movement.monedaCodigo)} · Cotización aplicada: {exchangeQuote(movement.monedaCodigo, summary.monedaCodigo, movement.tipoCambio)}</p>}
                  <div className="payments-movement__details">
                    <div className="payments-dates"><span>Pagado: {formatLocalDate(movement.fechaPagoLocal, dateFormat)} · {formatLocalClock(movement.fechaPagoLocal)}</span>
                      {separateDays && <span className="payments-audit-date">Capturado: {utcDisplay(movement.fechaRegistroUtc, summary.zonaHorariaIana, dateFormat)}</span>}
                    </div>
                    <span>Registró {movement.registradoPorNombre}</span>
                  </div>
                  {movement.referencia && <p className="payments-detail-text"><strong>Referencia:</strong> {movement.referencia}</p>}
                  {movement.notas && <p className="payments-detail-text"><strong>Notas:</strong> {movement.notas}</p>}
                  {movement.anulado && <div className="payments-void-details"><p><strong>Motivo:</strong> {movement.motivoAnulacion}</p><span>Anuló {movement.anuladoPorNombre ?? '—'}{movement.anuladoEnUtc ? ` · ${utcDisplay(movement.anuladoEnUtc, summary.zonaHorariaIana, dateFormat)}` : ''}</span></div>}
                  {props.canVoid && !movement.anulado && <div className="payments-annul-area">
                    {annullingId === movement.id ? <div className="payments-annul-form"><label className="payments-field">Motivo de anulación<textarea rows={2} maxLength={300} value={annulReason} onChange={event => setAnnulReason(event.target.value)} placeholder="Explica por qué se anula este movimiento" /></label>
                      {annulError && <p className="payments-annul-error" role="alert">{annulError}</p>}
                      <div><button type="button" className="payments-cancel-button" onClick={() => setAnnullingId(null)}>Volver</button><button type="button" className="payments-confirm-annul" disabled={annulSaving || !annulReason.trim()} onClick={() => void confirmAnnul(movement)}>{annulSaving ? 'Anulando…' : 'Confirmar anulación'}</button></div>
                    </div> : <button type="button" className="payments-annul-trigger" onClick={() => startAnnul(movement)}>Anular</button>}
                  </div>}
                </li>
              })}
            </ol>}
          </section>
        </div>
        {!props.canRecord && !props.canRefund && !props.canVoid && <p className="payments-readonly-note">Tienes acceso de consulta al historial de movimientos.</p>}
      </div>}
    </section>
  </div>
}
