import { useRef, useState, type KeyboardEvent } from 'react'
import { LandingIcon, type LandingIconName } from './LandingIcons'
import styles from './Landing.module.css'

interface BusinessExample {
  id: string
  icon: LandingIconName
  label: string
  title: string
  benefits: string[]
  name: string
  space: string
  schedule: string
  total: string
  paid: string
  balance: string
}

const businesses: BusinessExample[] = [
  {
    id: 'albercas', icon: 'waves', label: 'Albercas', title: 'Organiza tus rentas por turno.',
    benefits: [
      'Separa los turnos de mañana y tarde en una misma fecha.',
      'Agrega horas extra a una reserva sin empalmar el siguiente turno.',
      'Consulta el anticipo y el saldo antes de recibir al grupo.',
    ],
    name: 'Reunión familiar Garza', space: 'Alberca Los Nogales',
    schedule: 'Dom. 26 de julio · 12:00 – 17:00 + 1 h extra',
    total: '$4,200', paid: '$1,500', balance: '$2,700',
  },
  {
    id: 'quintas', icon: 'house', label: 'Quintas', title: 'Coordina estancias de fin de semana.',
    benefits: [
      'Reserva un fin de semana completo con entrada y salida definidas.',
      'Deja tiempo entre reservas para la limpieza y la entrega.',
      'Comparte las fechas ocupadas con el equipo que recibe a los huéspedes.',
    ],
    name: 'Fin de semana familiar', space: 'Quinta Los Olivos',
    schedule: 'Vie. 21 a dom. 23 de agosto · Entrada 15:00',
    total: '$12,000', paid: '$4,000', balance: '$8,000',
  },
  {
    id: 'salones', icon: 'sparkle', label: 'Salones de eventos', title: 'Da seguimiento a cada evento y a sus pagos.',
    benefits: [
      'Reserva el horario de montaje, evento y desmontaje.',
      'Registra el anticipo y los abonos conforme se reciben.',
      'Consulta el saldo restante antes del día del evento.',
    ],
    name: 'Boda de Ana y Luis', space: 'Salón Nube',
    schedule: 'Sáb. 12 de septiembre · 17:00 – 00:00',
    total: '$24,000', paid: '$14,000', balance: '$10,000',
  },
]

export function BusinessTabsSection() {
  const [active, setActive] = useState(0)
  const tabs = useRef<Array<HTMLButtonElement | null>>([])

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index + businesses.length - 1) % businesses.length; break
      case 'ArrowRight': next = (index + 1) % businesses.length; break
      case 'Home': next = 0; break
      case 'End': next = businesses.length - 1; break
      default: return
    }

    event.preventDefault()
    setActive(next)
    tabs.current[next]?.focus()
  }

  return (
    <section className={`${styles.section} ${styles.businessSection}`} id="para-quien" tabIndex={-1} aria-labelledby="business-title">
      <div className={styles.container}>
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Para quién</p>
          <h2 id="business-title">Una agenda que se adapta a tu negocio.</h2>
        </div>
        <div className={styles.tabList} role="tablist" aria-label="Tipo de negocio">
          {businesses.map((business, index) => (
            <button
              key={business.id}
              ref={(element) => { tabs.current[index] = element }}
              type="button"
              id={`landing-tab-${business.id}`}
              role="tab"
              aria-selected={index === active}
              aria-controls={`landing-panel-${business.id}`}
              tabIndex={index === active ? 0 : -1}
              onClick={() => setActive(index)}
              onKeyDown={(event) => handleKey(event, index)}
            >
              <LandingIcon name={business.icon} size={18} />{business.label}
            </button>
          ))}
        </div>
        {businesses.map((business, index) => (
          <div
            key={business.id}
            className={styles.businessPanel}
            id={`landing-panel-${business.id}`}
            role="tabpanel"
            aria-labelledby={`landing-tab-${business.id}`}
            tabIndex={0}
            hidden={index !== active}
          >
            {index === active ? (
              <>
                <div className={styles.businessCopy}>
                  <h3>{business.title}</h3>
                  <ul className={styles.checkList}>
                    {business.benefits.map((benefit) => <li key={benefit}><span><LandingIcon name="check" size={15} /></span>{benefit}</li>)}
                  </ul>
                </div>
                <div className={styles.businessExample}>
                  <div className={styles.exampleTop}>
                    <span className={styles.featureIcon}><LandingIcon name={business.icon} /></span>
                    <span className={styles.exampleLabel}>Ejemplo de reserva</span>
                  </div>
                  <h4>{business.name}</h4>
                  <div className={styles.bookingMeta}>
                    <span><LandingIcon name="pin" size={16} />{business.space}</span>
                    <span><LandingIcon name="clock" size={16} />{business.schedule}</span>
                  </div>
                  <dl className={styles.exampleAmounts}>
                    <div><dt>Total</dt><dd>{business.total}</dd></div>
                    <div><dt>Recibido</dt><dd>{business.paid}</dd></div>
                    <div><dt>Por liquidar</dt><dd>{business.balance}</dd></div>
                  </dl>
                </div>
              </>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  )
}
