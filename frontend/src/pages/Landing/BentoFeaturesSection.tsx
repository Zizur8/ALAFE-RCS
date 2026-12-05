import type { ReactNode } from 'react'
import { LandingIcon, type LandingIconName } from './LandingIcons'
import styles from './Landing.module.css'

function FeatureCard({ icon, title, description, className = '', children }: {
  icon: LandingIconName
  title: string
  description: string
  className?: string
  children: ReactNode
}) {
  return (
    <article className={`${styles.featureCard} ${className}`}>
      <div className={styles.featureCopy}>
        <span className={styles.featureIcon}><LandingIcon name={icon} /></span>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {children}
    </article>
  )
}

export function BentoFeaturesSection() {
  return (
    <section className={`${styles.section} ${styles.featuresSection}`} id="funciones" tabIndex={-1} aria-labelledby="features-title">
      <div className={styles.container}>
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Funciones</p>
          <h2 id="features-title">Todo lo que necesitas para tomar una reserva.</h2>
          <p>Desde la primera consulta de disponibilidad hasta el último pago.</p>
        </div>
        <div className={styles.bento}>
          <FeatureCard className={styles.featureWide} icon="calendar" title="Agenda anti-empalmes" description="Consulta horarios libres y evita reservar dos veces el mismo espacio.">
            <div className={styles.timeline}>
              <div className={styles.miniHeading}><LandingIcon name="calendar" size={16} />Sábado 18 de julio</div>
              <div className={styles.timelineHours} aria-hidden="true"><span>10:00</span><span>12:00</span><span>14:00</span><span>16:00</span><span>18:00</span></div>
              <div className={styles.timelineSlots}>
                <span>Disponible <small>10:00 – 13:00</small></span>
                <span>Reservado <small>13:00 – 18:00</small></span>
              </div>
            </div>
          </FeatureCard>
          <FeatureCard className={styles.featurePayment} icon="wallet" title="Anticipos, saldos y multimoneda" description="Registra cada abono y consulta cuánto falta por cobrar.">
            <div className={styles.finance}>
              <div><span>Anticipo recibido</span><strong>$3,200 MXN</strong></div>
              <div><span>Saldo pendiente</span><strong>$1,800 MXN</strong></div>
              <div className={styles.currency}><span>Ejemplo en dólares</span><b>$250 USD</b></div>
            </div>
          </FeatureCard>
          <FeatureCard icon="users" title="Equipo con roles y permisos" description="Define quién puede editar, registrar pagos o solo consultar.">
            <ul className={styles.roles}>
              <li><span>Administrador</span><b>Gestiona</b></li>
              <li><span>Encargado</span><b>Opera</b></li>
              <li><span>Consulta</span><b>Solo lectura</b></li>
            </ul>
          </FeatureCard>
          <FeatureCard className={styles.featureSecure} icon="shield" title="Espacio aislado y seguro" description="Cada negocio tiene su propio espacio, accesible solo para su equipo.">
            <div className={styles.secureVisual}>
              <span className={styles.secureIcon}><LandingIcon name="shield" size={30} /></span>
              <span className={styles.secureLabel}><LandingIcon name="lock" size={14} />Acceso privado</span>
              <ul className={styles.securityChecks}>
                <li><LandingIcon name="check" size={13} />Datos aislados por negocio</li>
                <li><LandingIcon name="check" size={13} />Sesión protegida</li>
              </ul>
            </div>
          </FeatureCard>
          <FeatureCard className={styles.featureMobile} icon="phone" title="Siempre lista en tu celular" description="Revisa fechas libres y responde al cliente en segundos.">
            <div className={styles.phoneFrame}>
              <div className={styles.phoneSpeaker} aria-hidden="true" />
              <div className={styles.miniHeading}><LandingIcon name="calendar" size={15} />Disponibilidad</div>
              <div className={styles.phoneDate}><span><small>SÁB</small><strong>25</strong></span><span>Julio <small data-status="available">Disponible</small></span></div>
            </div>
          </FeatureCard>
        </div>
      </div>
    </section>
  )
}
