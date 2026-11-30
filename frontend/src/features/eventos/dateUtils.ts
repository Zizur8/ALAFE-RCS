import type { EventoResumen } from './types'

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const LOCAL_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/

export function extractLocalDate(value: string): string {
  const match = LOCAL_RE.exec(value)
  if (!match) throw new RangeError(`Fecha local inválida: ${value}`)
  return match[1]
}

export function extractLocalTime(value: string): string {
  const match = LOCAL_RE.exec(value)
  if (!match) throw new RangeError(`Fecha local inválida: ${value}`)
  return match[2]
}

export function buildLocalDateTime(date: string, time: string): string {
  if (!DATE_RE.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new RangeError('Fecha u hora de formulario inválida.')
  return `${date}T${time}:00`
}

/** Adds whole hours to a timezone-free local datetime using calendar arithmetic only. */
export function addWholeHoursToLocalDateTime(value: string, hours: number): string {
  const match = LOCAL_RE.exec(value)
  if (!match || !Number.isInteger(hours) || hours < 0) throw new RangeError('Fecha local u horas extra inválidas.')
  const [, date, time] = match
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const timestamp = Date.UTC(year, month - 1, day, hour, minute) + hours * 3_600_000
  const result = new Date(timestamp)
  return `${String(result.getUTCFullYear()).padStart(4, '0')}-${String(result.getUTCMonth() + 1).padStart(2, '0')}-${String(result.getUTCDate()).padStart(2, '0')}T${String(result.getUTCHours()).padStart(2, '0')}:${String(result.getUTCMinutes()).padStart(2, '0')}:00`
}

/** Formats local calendar components without interpreting the string in the browser timezone. */
export function formatLocalClock(value: string): string {
  const [hour, minute] = extractLocalTime(value).split(':').map(Number)
  const suffix = hour < 12 ? 'a. m.' : 'p. m.'
  const hour12 = hour % 12 || 12
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`
}

export type DateFormat = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'

export function formatLocalDate(value: string, format: DateFormat = 'DD/MM/YYYY'): string {
  const [year, month, day] = extractLocalDate(value).split('-')
  if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`
  if (format === 'YYYY-MM-DD') return `${year}-${month}-${day}`
  return `${day}/${month}/${year}`
}

function dayNumber(date: string): number {
  const parts = DATE_RE.exec(date)
  if (!parts) throw new RangeError(`Fecha inválida: ${date}`)
  const [, year, month, day] = parts
  const numeric = Date.UTC(Number(year), Number(month) - 1, Number(day))
  const check = new Date(numeric)
  if (check.getUTCFullYear() !== Number(year) || check.getUTCMonth() !== Number(month) - 1 || check.getUTCDate() !== Number(day)) throw new RangeError(`Fecha inválida: ${date}`)
  return numeric / 86_400_000
}

function dateFromDayNumber(day: number): string {
  const date = new Date(day * 86_400_000)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function weekday(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

/** Visible calendar interval as local ISO boundaries, end exclusive; includes adjacent grid days. */
export function getVisibleMonthRange(month: Date, includeAdjacentDays = true): { desde: string; hasta: string } {
  const first = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-01`
  const nextMonth = new Date(Date.UTC(month.getFullYear(), month.getMonth() + 1, 1))
  let start = dayNumber(first)
  let end = dayNumber(`${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, '0')}-01`)
  if (includeAdjacentDays) {
    start -= weekday(first)
    end += (7 - (end - start) % 7) % 7
    if ((end - start) < 28) end += 7
  }
  return { desde: `${dateFromDayNumber(start)}T00:00:00`, hasta: `${dateFromDayNumber(end)}T00:00:00` }
}

/** Calendar day keys occupied by the event, including pre-event decoration, end-exclusive. */
export function getEventoCalendarDays(event: Pick<EventoResumen, 'inicioLocal' | 'finLocal' | 'finEfectivoLocal' | 'tieneDecoracion' | 'decoracionInicioLocal'>): string[] {
  const start = event.tieneDecoracion && event.decoracionInicioLocal ? extractLocalDate(event.decoracionInicioLocal) : extractLocalDate(event.inicioLocal)
  const startDay = dayNumber(start)
  let endDay = dayNumber(extractLocalDate(event.finEfectivoLocal))
  if (extractLocalTime(event.finEfectivoLocal) !== '00:00') endDay += 1
  const dates: string[] = []
  for (let cursor = startDay; cursor < endDay; cursor++) dates.push(dateFromDayNumber(cursor))
  return dates
}

export function formatLocalTimeRange(startLocal: string, endLocal: string, locale = 'es-MX'): string {
  const startDate = extractLocalDate(startLocal)
  const endDate = extractLocalDate(endLocal)
  const startTime = extractLocalTime(startLocal)
  const endTime = extractLocalTime(endLocal)
  const fmt = (time: string) => {
    const [h, m] = time.split(':').map(Number)
    return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m))
  }
  const suffix = startDate === endDate ? '' : ' (día siguiente o posterior)'
  return `${fmt(startTime)} – ${fmt(endTime)}${suffix}`
}

export function formatCurrency(amount: number, currencyCode: string, locale = 'es-MX'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode }).format(amount)
}
