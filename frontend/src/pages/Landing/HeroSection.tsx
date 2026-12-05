import { AgendaDemo } from './AgendaDemo'
import { LandingIcon } from './LandingIcons'
import { AccessLink, SectionLink } from './LandingNavigation'
import styles from './Landing.module.css'

const benefits = [
  'Cero reservas duplicadas',
  'Control exacto de pagos',
  'Acceso desde cualquier dispositivo',
]

export function HeroSection({ authenticated }: { authenticated: boolean }) {
  return (
    <section className={styles.hero} aria-labelledby="landing-title">
      <div className={`${styles.container} ${styles.heroInner}`}>
        <div className={styles.heroCopy}>
          <p className={styles.heroPill}><LandingIcon name="sparkle" size={16} />Plataforma de reservas · Donde sea, cuando sea</p>
          <h1 id="landing-title">Adiós a las libretas <span>y reservas empalmadas.</span></h1>
          <p className={styles.heroDescription}>Centraliza tu calendario, controla anticipos y coordina a tu equipo en tiempo real. Hecho para albercas, quintas y salones de eventos.</p>
          <div className={styles.heroActions}>
            <AccessLink authenticated={authenticated} />
            <SectionLink href="#funciones" className={`${styles.button} ${styles.secondaryButton}`}>Ver funciones<LandingIcon name="down" size={17} /></SectionLink>
          </div>
          <ul className={styles.heroBenefits}>
            {benefits.map((benefit) => (
              <li key={benefit}><span><LandingIcon name="check" size={13} /></span>{benefit}</li>
            ))}
          </ul>
        </div>
        <div className={styles.heroVisual}><AgendaDemo /></div>
      </div>
    </section>
  )
}
