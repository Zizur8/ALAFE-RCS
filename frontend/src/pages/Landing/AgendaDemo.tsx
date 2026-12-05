import { useRef, useState, type KeyboardEvent } from 'react'
import { LandingIcon } from './LandingIcons'
import styles from './Landing.module.css'

interface DemoBooking {
  name: string
  space: string
  schedule: string
  extra?: string
  paid: number
  total: number
}

interface DemoMonth {
  month: number
  initialDay: number
  bookings: Partial<Record<number, DemoBooking>>
  highlightAvailable: number
}

const months: DemoMonth[] = [
  {
    month: 5,
    initialDay: 20,
    highlightAvailable: 27,
    bookings: {
      6: { name: 'Reunión de amigos', space: 'Alberca Las Palmas', schedule: '11:00 – 16:00', paid: 3500, total: 3500 },
      13: { name: 'Cumple de Camila', space: 'Terraza Brisa', schedule: '15:00 – 20:00', paid: 2100, total: 4200 },
      20: { name: 'Convivio de verano', space: 'Quinta Los Olivos', schedule: '12:00 – 19:00', extra: '+1 h extra', paid: 3000, total: 6000 },
      28: { name: 'Comida familiar', space: 'Alberca Las Palmas', schedule: '12:00 – 17:00', paid: 1900, total: 3800 },
    },
  },
  {
    month: 6,
    initialDay: 18,
    highlightAvailable: 25,
    bookings: {
      4: { name: 'Convivio familiar', space: 'Quinta Los Olivos', schedule: '12:00 – 19:00', paid: 6200, total: 6200 },
      11: { name: 'Fiesta de graduación', space: 'Salón Nube', schedule: '17:00 – 23:00', extra: '+1 h extra', paid: 4400, total: 8800 },
      16: { name: 'Tarde con amigos', space: 'Terraza Brisa', schedule: '14:00 – 19:00', paid: 3200, total: 3200 },
      18: { name: 'Cumpleaños de Sofía', space: 'Alberca Las Palmas', schedule: '13:00 – 18:00', extra: '+2 h extra', paid: 2500, total: 5000 },
    },
  },
  {
    month: 7,
    initialDay: 15,
    highlightAvailable: 22,
    bookings: {
      1: { name: 'Reunión de generación', space: 'Terraza Brisa', schedule: '17:00 – 22:00', paid: 2250, total: 4500 },
      8: { name: 'Aniversario familiar', space: 'Salón Nube', schedule: '18:00 – 23:00', paid: 7800, total: 7800 },
      15: { name: 'Tarde de verano', space: 'Alberca Las Palmas', schedule: '12:00 – 17:00', extra: '+1 h extra', paid: 2100, total: 4200 },
      29: { name: 'Reunión de fin de verano', space: 'Quinta Los Olivos', schedule: '13:00 – 20:00', paid: 2950, total: 5900 },
    },
  },
]

const year = 2026
const statuses = {
  confirmed: 'Confirmado',
  pending: 'Anticipo pendiente',
  available: 'Disponible',
} as const
const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 })
const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateLabel = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const arrowOffsets: Record<string, number | undefined> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

function getBookingStatus(booking: DemoBooking | undefined): keyof typeof statuses {
  if (!booking) return 'available'
  return booking.paid === booking.total ? 'confirmed' : 'pending'
}

export function AgendaDemo() {
  const [monthIndex, setMonthIndex] = useState(1)
  const [day, setDay] = useState(months[1].initialDay)
  const [focusDay, setFocusDay] = useState(day)
  const dayRefs = useRef<Array<HTMLButtonElement | null>>([])
  const { month, bookings, highlightAvailable } = months[monthIndex]
  const start = new Date(Date.UTC(year, month, 1))
  const offset = (start.getUTCDay() + 6) % 7
  const dayCount = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells = Array.from({ length: Math.ceil((offset + dayCount) / 7) * 7 }, (_, index) => index - offset + 1)
  const booking = bookings[day]
  const bookingStatus = getBookingStatus(booking)
  const detailLabel = booking
    ? bookingStatus === 'confirmed' ? 'Liquidado' : `Anticipo ${Math.round(booking.paid / booking.total * 100)}%`
    : statuses.available

  function goToMonth(index: number) {
    const next = months[index]
    if (!next) return
    setMonthIndex(index)
    setDay(next.initialDay)
    setFocusDay(next.initialDay)
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, currentDay: number) {
    const movement = arrowOffsets[event.key]
    if (movement === undefined) return
    event.preventDefault()
    const next = Math.min(dayCount, Math.max(1, currentDay + movement))
    dayRefs.current[next]?.focus()
  }

  return (
    <section className={styles.demo} aria-label="Demostración interactiva de la agenda">
      <header className={styles.demoHeader}>
        <div className={styles.demoBrand}>
          <span className={styles.demoBrandIcon}><LandingIcon name="calendar" size={19} /></span>
          <div><h2>Agenda de reservas</h2><p>Vista mensual</p></div>
        </div>
        <span className={styles.demoBadge}>Haz clic en una fecha</span>
      </header>
      <div className={styles.demoBody}>
        <div className={styles.calendar}>
          <div className={styles.monthBar}>
            <strong className={styles.monthName} aria-live="polite">{monthLabel.format(start)}</strong>
            <div className={styles.monthControls}>
              <button type="button" aria-label="Mes anterior" aria-disabled={monthIndex === 0} onClick={() => goToMonth(monthIndex - 1)}><LandingIcon name="left" size={15} /></button>
              <button type="button" aria-label="Mes siguiente" aria-disabled={monthIndex === months.length - 1} onClick={() => goToMonth(monthIndex + 1)}><LandingIcon name="right" size={15} /></button>
            </div>
          </div>
          <div className={styles.calendarGrid} role="group" aria-label="Días del mes. Usa las flechas para recorrerlos.">
            {weekdays.map((label) => <span className={styles.weekday} key={label} aria-hidden="true">{label}</span>)}
            {cells.map((date) => {
              if (date < 1 || date > dayCount) return <span key={date} aria-hidden="true" />
              const status = getBookingStatus(bookings[date])
              const highlighted = status !== 'available' || date === highlightAvailable
              const label = dateLabel.format(new Date(Date.UTC(year, month, date)))

              return (
                <button
                  type="button"
                  key={date}
                  className={styles.calendarDay}
                  data-status={highlighted ? status : undefined}
                  aria-pressed={date === day}
                  aria-label={`${label}, ${statuses[status]}`}
                  tabIndex={date === focusDay ? 0 : -1}
                  ref={(element) => { dayRefs.current[date] = element }}
                  onFocus={() => setFocusDay(date)}
                  onClick={() => setDay(date)}
                  onKeyDown={(event) => handleDayKey(event, date)}
                >
                  {date}
                  {highlighted ? <span className={styles.dayDot} aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>
          <ul className={styles.legend} aria-label="Estados de las reservas">
            {Object.entries(statuses).map(([status, label]) => (
              <li data-status={status} key={status}><span className={styles.dayDot} aria-hidden="true" />{label}</li>
            ))}
          </ul>
        </div>
        <div className={styles.booking} aria-live="polite" aria-atomic="true">
          <div className={styles.bookingTop}>
            <span className={styles.bookingDate}>{dateLabel.format(new Date(Date.UTC(year, month, day)))}</span>
            <span className={styles.statusBadge} data-status={bookingStatus}>{detailLabel}</span>
          </div>
          {booking ? (
            <>
              <h3>{booking.name}</h3>
              <div className={styles.bookingMeta}>
                <span><LandingIcon name="clock" size={15} />{booking.schedule}{booking.extra ? <strong>{booking.extra}</strong> : null}</span>
                <span><LandingIcon name="pin" size={15} />{booking.space}</span>
              </div>
              <div className={styles.bookingPayment}>
                <span><strong>{money.format(booking.paid)}</strong> de {money.format(booking.total)}</span>
                <span><strong>{money.format(booking.total - booking.paid)}</strong> por liquidar</span>
                <progress className={styles.progress} max={booking.total} value={booking.paid} aria-label="Progreso del pago" />
              </div>
            </>
          ) : (
            <>
              <h3>Día disponible</h3>
              <p className={styles.availableCopy}>Alberca Las Palmas · Horario de 10:00 a 22:00</p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
