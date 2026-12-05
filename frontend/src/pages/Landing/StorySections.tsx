import { LandingIcon, type LandingIconName } from './LandingIcons'
import { AccessLink } from './LandingNavigation'
import styles from './Landing.module.css'

const comparisons = [
  {
    title: 'Sin un sistema centralizado',
    icon: 'book',
    items: [
      'La libreta se queda en el negocio.',
      'Las confirmaciones se pierden entre mensajes de WhatsApp.',
      'Para saber si el sábado está libre, alguien tiene que revisar.',
      'Los anticipos quedan dispersos entre recibos y conversaciones.',
    ],
  },
  {
    title: 'Con ALAFE',
    icon: 'calendar',
    items: [
      'Consulta el mismo calendario, sincronizado al instante.',
      'Evita empalmes con el bloqueo automático de horarios.',
      'Confirma la disponibilidad sin esperar a que otra persona revise.',
      'Consulta el historial de clientes, anticipos y liquidaciones.',
    ],
  },
] as const

const steps: { icon: LandingIconName; title: string; description: string }[] = [
  { icon: 'settings', title: 'Configura tus espacios', description: 'Define tus horarios y asigna accesos a tu equipo.' },
  { icon: 'calendar', title: 'Registra tus reservas', description: 'Guarda los datos del cliente y su anticipo en segundos.' },
  { icon: 'phone', title: 'Consulta tu agenda', description: 'Revisa la disponibilidad real y los saldos desde donde estés.' },
]

export function BeforeAfterSection() {
  return (
    <section className={`${styles.section} ${styles.comparisonSection}`} aria-labelledby="comparison-title">
      <div className={styles.container}>
        <div className={styles.sectionIntro}>
          <h2 id="comparison-title">De la libreta a una agenda compartida.</h2>
        </div>
        <div className={styles.comparisonGrid}>
          {comparisons.map(({ title, icon, items }, index) => (
            <article className={`${styles.comparisonCard} ${index === 1 ? styles.comparisonPositive : ''}`} key={title}>
              <div className={styles.comparisonHeading}><span className={styles.featureIcon}><LandingIcon name={icon} /></span><h3>{title}</h3></div>
              <ul className={styles.checkList}>
                {items.map((item) => <li key={item}><span><LandingIcon name={index === 1 ? 'check' : 'minus'} size={15} /></span>{item}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export function HowItWorksSection() {
  return (
    <section className={styles.section} id="como-funciona" tabIndex={-1} aria-labelledby="steps-title">
      <div className={styles.container}>
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Cómo funciona</p>
          <h2 id="steps-title">Empieza en tres pasos.</h2>
        </div>
        <ol className={styles.steps}>
          {steps.map(({ icon, title, description }, index) => (
            <li key={title}>
              <div className={styles.stepMarker}>
                <span className={styles.featureIcon}><LandingIcon name={icon} size={24} /></span>
                <span className={styles.stepNumber} aria-hidden="true">0{index + 1}</span>
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function FinalCtaSection({ authenticated }: { authenticated: boolean }) {
  return (
    <section className={`${styles.container} ${styles.ctaWrap}`} aria-labelledby="closing-title">
      <div className={styles.cta}>
        <h2 id="closing-title">Tu agenda bajo control. Donde sea, cuando sea.</h2>
        <p>Abre ALAFE para consultar tus reservas, disponibilidad y anticipos desde cualquier dispositivo.</p>
        <AccessLink authenticated={authenticated} variant="closing" />
        <p className={styles.ctaNote}>Acceso disponible para negocios registrados en ALAFE.</p>
      </div>
    </section>
  )
}
