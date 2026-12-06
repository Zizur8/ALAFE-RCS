import { buildLocalDateTime, extractLocalDate, formatLocalClock, formatLocalDate } from '../../features/eventos/dateUtils'
import { useWorkspace } from '../../context/WorkspaceContext'

export function RepeatedHourSelect({ zone, meta, value, onChange }: {
  zone: string
  meta: unknown
  value: string
  onChange: (value: 'Antes' | 'Despues' | '') => void
}) {
  const offsets = meta && typeof meta === 'object' && 'offsets' in meta && Array.isArray(meta.offsets) ? meta.offsets : []
  return (
    <label className="repeated-hour">
      Hora repetida en {zone}
      <select value={value} onChange={event => onChange(event.target.value as 'Antes' | 'Despues' | '')}>
        <option value="">Elige la ocurrencia</option>
        {(['Antes', 'Despues'] as const).map((choice, index) => {
          const offset = typeof offsets[index] === 'string' ? offsets[index].replace(/:00$/, '') : ''
          const utc = offset ? ` · UTC${offset.startsWith('-') || offset.startsWith('+') ? '' : '+'}${offset}` : ''
          return <option key={choice} value={choice}>{index === 0 ? 'Primera ocurrencia' : 'Segunda ocurrencia'}{utc}</option>
        })}
      </select>
    </label>
  )
}

export interface EventComposerFormState {
  titulo: string
  fechaInicio: string
  fechaFin: string
  horaInicio: string
  horaFin: string
  especial: boolean
  decoracion: boolean
  decoracionFecha: string
  decoracionHora: string
  costoBase: string
  horasExtra: string
  costoHoraExtra: string
  anticipo: string
  anticipoMoneda: string
  tipoCambio: string
  notas: string
}

export interface EventScheduleSectionProps {
  form: EventComposerFormState
  hasValidDuration: boolean
  durationHours: number
  hasValidExtraHours: boolean
  extraHours: number
  effectiveEnd: string
  invalidFields: string[]
  onUpdate: (key: keyof EventComposerFormState, value: string | boolean) => void
  onClearTitleError: () => void
}

export default function EventScheduleSection({
  form,
  hasValidDuration,
  durationHours,
  hasValidExtraHours,
  extraHours,
  effectiveEnd,
  invalidFields,
  onUpdate,
  onClearTitleError,
}: EventScheduleSectionProps) {
  const { globalConfig } = useWorkspace()
  const dateFormat = globalConfig?.formatoFecha ?? 'DD/MM/YYYY'
  return (
    <section className="composer-section">
      <div className="composer-section__heading">
        <div>
          <h3>Reserva</h3>
          <p>Datos del evento y horario.</p>
        </div>
      </div>
      <div className="composer-field-grid">
        <label className="composer-field composer-field--wide">
          Nombre del evento
          <input
            data-field="titulo"
            enterKeyHint="next"
            aria-invalid={invalidFields.includes('titulo')}
            className={invalidFields.includes('titulo') ? 'field-invalid' : undefined}
            maxLength={200}
            value={form.titulo}
            onChange={(e) => {
              onUpdate('titulo', e.target.value)
              onClearTitleError()
            }}
          />
        </label>
      </div>
      <div className="schedule-grid">
        <div className="schedule-grid__head">
          <span>Horario</span>
          {hasValidDuration && (
            <span className="duration-pill">
              Duración · {durationHours} h
              {hasValidExtraHours && extraHours > 0 ? ` (+${extraHours} h extra)` : ''}
            </span>
          )}
        </div>
        <div className="schedule-grid__block" role="group" aria-labelledby="schedule-start-heading">
          <div className="schedule-grid__subhead">
            <strong id="schedule-start-heading">Inicio</strong>
            <span className="schedule-grid__hint" aria-hidden="true">Fecha · Hora</span>
          </div>
          <div className="schedule-grid__pair">
            <label className="composer-field">
              <span className="composer-sr-only">Fecha de inicio</span>
              <input
                aria-label="Fecha de inicio"
                data-field="fechaInicio"
                aria-invalid={invalidFields.includes('fechaInicio')}
                className={invalidFields.includes('fechaInicio') ? 'field-invalid' : undefined}
                type="date"
                value={form.fechaInicio}
                onChange={(e) => onUpdate('fechaInicio', e.target.value)}
              />
            </label>
            <label className="composer-field">
              <span className="composer-sr-only">Hora de inicio</span>
              <input
                aria-label="Hora de inicio"
                data-field="horaInicio"
                aria-invalid={invalidFields.includes('horaInicio')}
                className={invalidFields.includes('horaInicio') ? 'field-invalid' : undefined}
                type="time"
                value={form.horaInicio}
                onChange={(e) => onUpdate('horaInicio', e.target.value)}
              />
            </label>
          </div>
        </div>
        <div className="schedule-grid__block" role="group" aria-labelledby="schedule-end-heading">
          <div className="schedule-grid__subhead">
            <strong id="schedule-end-heading">Fin</strong>
          </div>
          <div className="schedule-grid__pair">
            <label className="composer-field">
              <span className="composer-sr-only">Fecha de fin</span>
              <input
                aria-label="Fecha de fin"
                data-field="fechaFin"
                aria-invalid={invalidFields.includes('fechaFin')}
                className={invalidFields.includes('fechaFin') ? 'field-invalid' : undefined}
                type="date"
                value={form.fechaFin}
                onChange={(e) => onUpdate('fechaFin', e.target.value)}
              />
            </label>
            <label className="composer-field">
              <span className="composer-sr-only">Hora de fin</span>
              <input
                aria-label="Hora de fin"
                data-field="horaFin"
                aria-invalid={invalidFields.includes('horaFin')}
                className={invalidFields.includes('horaFin') ? 'field-invalid' : undefined}
                type="time"
                value={form.horaFin}
                onChange={(e) => onUpdate('horaFin', e.target.value)}
              />
            </label>
          </div>
        </div>
      </div>
      {Number(form.horasExtra) > 0 && effectiveEnd && (
        <div className="effective-end-note">
          <strong>Horario extendido (+{Number(form.horasExtra)} h):</strong> base{' '}
          {formatLocalClock(buildLocalDateTime(form.fechaFin, form.horaFin))} → finaliza{' '}
          {extractLocalDate(effectiveEnd) !== form.fechaFin ? `${formatLocalDate(effectiveEnd, dateFormat)} ` : ''}
          {formatLocalClock(effectiveEnd)}
        </div>
      )}
      <div className="composer-switches composer-switches--inline">
        {([
          ['especial', 'Evento especial'],
          ['decoracion', 'Requiere decoración'],
        ] as const).map(([key, label]) => (
          <label className="composer-switch-card" key={key}>
            <span>{label}</span>
            <input
              type="checkbox"
              role="switch"
              checked={form[key]}
              onChange={(e) => onUpdate(key, e.target.checked)}
            />
            <i aria-hidden="true" />
          </label>
        ))}
      </div>
      {form.decoracion && (
        <div className="decoration-panel">
          <span>Horario de decoración</span>
          <label className="composer-field">
            Fecha
            <input
              aria-label="Fecha de decoración"
              data-field="decoracionFecha"
              aria-invalid={invalidFields.includes('decoracionFecha')}
              className={invalidFields.includes('decoracionFecha') ? 'field-invalid' : undefined}
              type="date"
              value={form.decoracionFecha}
              onChange={(e) => onUpdate('decoracionFecha', e.target.value)}
            />
          </label>
          <label className="composer-field">
            Hora
            <input
              aria-label="Hora de decoración"
              data-field="decoracionHora"
              aria-invalid={invalidFields.includes('decoracionHora')}
              className={invalidFields.includes('decoracionHora') ? 'field-invalid' : undefined}
              type="time"
              value={form.decoracionHora}
              onChange={(e) => onUpdate('decoracionHora', e.target.value)}
            />
          </label>
        </div>
      )}
    </section>
  )
}
