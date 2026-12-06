import type { ClipboardEvent, KeyboardEvent } from 'react'
import type { MonedaCatalogo } from '../../features/catalogos/catalogosService'
import { formatCurrency } from '../../features/eventos/dateUtils'
import { exchangeHelpText, formatCurrencyAmount } from '../../features/eventos/currencyUtils'
import type { EventComposerFormState } from './EventScheduleSection'

export interface EventFinanceAsideProps {
  isEdit: boolean
  canRecordAdvance: boolean
  monedaCodigo: string
  tipoCambioUsdMxn: number
  currencySymbol: string
  moneyOptions: MonedaCatalogo[]
  form: EventComposerFormState
  hasValidExtraHours: boolean
  extraHours: number
  advance: number
  paid: number
  total: number
  displayedTotal: number
  displayedPaid: number
  displayedBalance: number
  totalBelowPaid: boolean
  invalidFields: string[]
  resultingState: 'Confirmado' | 'Pendiente'
  exigirAnticipoParaConfirmar: boolean
  confirmWithoutAdvance: boolean
  advanceMethod: 'Efectivo' | 'Transferencia'
  advanceReference: string
  advancePaymentDate: string
  editHasUnsavedChanges: boolean
  canOpenPayments: boolean
  onUpdate: (key: keyof EventComposerFormState, value: string | boolean) => void
  onDecimalChange: (key: 'costoBase' | 'costoHoraExtra' | 'anticipo', value: string) => void
  onExchangeRateChange: (value: string) => void
  onExtraHoursChange: (value: string) => void
  onSetAdvanceMethod: (method: 'Efectivo' | 'Transferencia') => void
  onSetAdvanceReference: (reference: string) => void
  onAdvancePaymentDateChange: (dateTime: string) => void
  onSetConfirmWithoutAdvance: (confirmed: boolean) => void
  onOpenPayments: () => void
}

export default function EventFinanceAside({
  isEdit,
  canRecordAdvance,
  monedaCodigo,
  tipoCambioUsdMxn,
  currencySymbol,
  moneyOptions,
  form,
  hasValidExtraHours,
  extraHours,
  advance,
  paid,
  total,
  displayedTotal,
  displayedPaid,
  displayedBalance,
  totalBelowPaid,
  invalidFields,
  resultingState,
  exigirAnticipoParaConfirmar,
  confirmWithoutAdvance,
  advanceMethod,
  advanceReference,
  advancePaymentDate,
  editHasUnsavedChanges,
  canOpenPayments,
  onUpdate,
  onDecimalChange,
  onExchangeRateChange,
  onExtraHoursChange,
  onSetAdvanceMethod,
  onSetAdvanceReference,
  onAdvancePaymentDateChange,
  onSetConfirmWithoutAdvance,
  onOpenPayments,
}: EventFinanceAsideProps) {
  const handleExtraHoursKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (['e', 'E', '+', '-', '.', ','].includes(event.key)) event.preventDefault()
  }

  const handleExtraHoursPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (!/^\d+$/.test(event.clipboardData.getData('text'))) event.preventDefault()
  }

  return (
    <aside className="composer-finance">
      <div className="composer-section__heading">
        <div>
          <h3>{isEdit ? 'Costos y pagos' : canRecordAdvance ? 'Costos y anticipo' : 'Costos'}</h3>
          <p>Importes en {monedaCodigo}.</p>
        </div>
      </div>

      <div className="composer-field-grid">
        <label className="composer-field composer-field--wide">
          Costo base
          <div className="money-input">
            <i>{currencySymbol}</i>
            <input
              aria-label="Costo base"
              data-field="costoBase"
              aria-invalid={invalidFields.includes('costoBase')}
              className={invalidFields.includes('costoBase') ? 'field-invalid' : undefined}
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              placeholder="0.00"
              value={form.costoBase}
              onChange={(e) => onDecimalChange('costoBase', e.target.value)}
            />
            <span>{monedaCodigo}</span>
          </div>
        </label>
        <label className="composer-field">
          Horas extra
          <div className="hours-stepper">
            <button
              type="button"
              aria-label="Reducir horas extra"
              disabled={!hasValidExtraHours || extraHours === 0}
              onClick={() => onUpdate('horasExtra', String(Math.max(0, extraHours - 1)))}
            >
              −
            </button>
            <input
              aria-label="Horas extra"
              data-field="horasExtra"
              aria-invalid={invalidFields.includes('horasExtra')}
              className={invalidFields.includes('horasExtra') ? 'field-invalid' : undefined}
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              placeholder="0"
              value={form.horasExtra}
              onKeyDown={handleExtraHoursKeyDown}
              onPaste={handleExtraHoursPaste}
              onChange={(e) => onExtraHoursChange(e.target.value)}
            />
            <span>h</span>
            <button
              type="button"
              aria-label="Aumentar horas extra"
              disabled={!hasValidExtraHours}
              onClick={() => onUpdate('horasExtra', String(extraHours + 1))}
            >
              +
            </button>
          </div>
        </label>
        <label className="composer-field">
          Costo / hora extra
          <div className="money-input">
            <i>{currencySymbol}</i>
            <input
              aria-label="Costo por hora extra"
              data-field="costoHoraExtra"
              aria-invalid={invalidFields.includes('costoHoraExtra')}
              className={invalidFields.includes('costoHoraExtra') ? 'field-invalid' : undefined}
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              placeholder="0.00"
              value={form.costoHoraExtra}
              onChange={(e) => onDecimalChange('costoHoraExtra', e.target.value)}
            />
          </div>
        </label>
      </div>

      <div className="finance-divider" />

      {!isEdit && canRecordAdvance && (
        <div className="composer-field-grid">
          <label className="composer-field">
            Anticipo
            <div className="money-input">
              <i>{currencySymbol}</i>
              <input
                aria-label="Anticipo"
              data-field="anticipo"
              aria-invalid={invalidFields.includes('anticipo')}
              className={invalidFields.includes('anticipo') ? 'field-invalid' : undefined}
                type="text"
                inputMode="decimal"
              enterKeyHint="next"
                autoComplete="off"
                placeholder="0.00"
                value={form.anticipo}
                onChange={(e) => onDecimalChange('anticipo', e.target.value)}
              />
            </div>
          </label>
          <label className="composer-field">
            Moneda
            <span className="composer-select-wrap">
              <select
                aria-label="Moneda del anticipo"
                value={form.anticipoMoneda}
                onChange={(e) => onUpdate('anticipoMoneda', e.target.value)}
              >
                {moneyOptions.map((m) => (
                  <option key={m.codigo} value={m.codigo}>
                    {m.codigo}
                  </option>
                ))}
              </select>
              <svg className="composer-select-wrap__chevron" aria-hidden="true" viewBox="0 0 16 16">
                <path d="M4.2 6.2 8 10l3.8-3.8" />
              </svg>
            </span>
          </label>
          {advance > 0 && form.anticipoMoneda !== monedaCodigo && (
            <>
              <label className="composer-field">
                Tipo de cambio
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="next"
                  autoComplete="off"
                  placeholder="0.0000"
                  data-field="tipoCambio"
                  aria-invalid={invalidFields.includes('tipoCambio')}
                  className={invalidFields.includes('tipoCambio') ? 'field-invalid' : undefined}
                  value={form.tipoCambio}
                  onChange={(e) => onExchangeRateChange(e.target.value)}
                />
                <small>{exchangeHelpText(form.anticipoMoneda, monedaCodigo, tipoCambioUsdMxn)}</small>
              </label>
              <div className="payment-equivalent">
                <span>Equivalente</span>
                <strong>{formatCurrencyAmount(paid, monedaCodigo)}</strong>
              </div>
            </>
          )}
          {advance > 0 && (
            <>
              <div
                className="payment-method-segment"
                role="group"
                aria-label="Método de pago del anticipo"
              >
                <button
                  type="button"
                  aria-pressed={advanceMethod === 'Efectivo'}
                  onClick={() => onSetAdvanceMethod('Efectivo')}
                >
                  Efectivo
                </button>
                <button
                  type="button"
                  aria-pressed={advanceMethod === 'Transferencia'}
                  onClick={() => onSetAdvanceMethod('Transferencia')}
                >
                  Transferencia
                </button>
              </div>
              <label className="composer-field">
                Referencia (opcional)
                <input
                  enterKeyHint="next"
                  maxLength={100}
                  value={advanceReference}
                  onChange={(e) => onSetAdvanceReference(e.target.value)}
                />
              </label>
              <label className="composer-field composer-field--wide">
                Fecha y hora del anticipo (opcional)
                <input
                  type="datetime-local"
                  value={advancePaymentDate}
                  onChange={(e) => onAdvancePaymentDateChange(e.target.value)}
                />
              </label>
            </>
          )}
        </div>
      )}

      {isEdit && (
        <>
          <div className="event-preview__finance">
            <div>
              <span>Total</span>
              <strong>{formatCurrency(displayedTotal, monedaCodigo)}</strong>
            </div>
            <div>
              <span>Pagado</span>
              <strong>{formatCurrency(displayedPaid, monedaCodigo)}</strong>
            </div>
            <div className={displayedBalance === 0 ? 'is-settled' : 'is-balance'}>
              <span>Saldo pendiente</span>
              <strong>{formatCurrency(displayedBalance, monedaCodigo)}</strong>
            </div>
          </div>
          {totalBelowPaid && (
            <p className="composer-feedback composer-feedback--error" role="alert">
              El nuevo total ({formatCurrency(displayedTotal, monedaCodigo)}) es menor que lo pagado (
              {formatCurrency(displayedPaid, monedaCodigo)}). Registra una devolución o corrige los
              costos antes de guardar.
            </p>
          )}
        </>
      )}

      {!isEdit && (
        <div className="cost-summary">
          <div>
            <span>Total</span>
            <strong>{formatCurrency(total, monedaCodigo)}</strong>
          </div>
          <div>
            <span>Anticipo / Pagado</span>
            <strong>{formatCurrency(paid, monedaCodigo)}</strong>
          </div>
          <div className="cost-summary__balance">
            <span>Saldo pendiente</span>
            <strong>{formatCurrency(Math.max(0, total - paid), monedaCodigo)}</strong>
          </div>
        </div>
      )}

      {canOpenPayments && (
        <div className="composer-payments-action">
          <button
            type="button"
            className="event-preview__edit composer-payments-action__button"
            onClick={onOpenPayments}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <rect x="3" y="4" width="14" height="12" rx="2" />
              <path d="M3 8h14m-9 4h4" />
            </svg>
            Gestionar pagos y devoluciones
          </button>
          {editHasUnsavedChanges && <small>Hay cambios sin guardar en este evento.</small>}
        </div>
      )}

      <div className={`booking-status booking-status--${resultingState.toLowerCase()}`}>
        <span>
          {resultingState === 'Confirmado'
            ? `Confirmado · ${advance > 0 ? 'Con anticipo' : 'Sin anticipo'}`
            : exigirAnticipoParaConfirmar && advance <= 0
              ? 'Pendiente · Requiere anticipo para confirmar'
              : 'Pendiente · Apartado sin anticipo'}
        </span>
      </div>

      {!isEdit && advance <= 0 && !exigirAnticipoParaConfirmar && (
        <label className="composer-switch-card confirm-without-advance">
          <span>Confirmar sin anticipo</span>
          <input
            type="checkbox"
            role="switch"
            checked={confirmWithoutAdvance}
            onChange={(e) => onSetConfirmWithoutAdvance(e.target.checked)}
          />
          <i aria-hidden="true" />
        </label>
      )}
    </aside>
  )
}
