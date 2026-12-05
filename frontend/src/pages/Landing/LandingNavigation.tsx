import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LandingBrandMark, LandingIcon } from './LandingIcons'
import styles from './Landing.module.css'

const sections = [
  { href: '#funciones', label: 'Funciones' },
  { href: '#para-quien', label: 'Para quién' },
  { href: '#como-funciona', label: 'Cómo funciona' },
]
const currentYear = new Date().getFullYear()

export function SectionLink({ href, children, className, onNavigate }: {
  href: string
  children: ReactNode
  className?: string
  onNavigate?: () => void
}) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    onNavigate?.()

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const target = document.getElementById(href.slice(1))
    if (!target) return

    event.preventDefault()
    if (window.location.hash !== href) window.history.pushState(window.history.state, '', href)
    target.focus({ preventScroll: true })
    target.scrollIntoView({ behavior: 'instant' })
  }

  return <a href={href} className={className} onClick={handleClick}>{children}</a>
}

function Brand() {
  return (
    <SectionLink href="#inicio" className={styles.brand}>
      <LandingBrandMark />
      <span>alafe<span className={styles.brandDot} aria-hidden="true">.</span></span>
    </SectionLink>
  )
}

export function AccessLink({ authenticated, variant = 'primary' }: {
  authenticated: boolean
  variant?: 'primary' | 'closing' | 'text'
}) {
  const label = authenticated ? 'Ir a mi agenda' : variant === 'closing' ? 'Entrar a la plataforma' : 'Iniciar sesión'
  const className = variant === 'text' ? styles.footerAccess
    : `${styles.button} ${variant === 'closing' ? styles.closingButton : styles.primaryButton}`

  return (
    <Link to={authenticated ? '/app' : '/login'} className={className}>
      {label}<LandingIcon name="arrow" size={17} />
    </Link>
  )
}

export function LandingNavbar({ authenticated }: { authenticated: boolean }) {
  const [open, setOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)

  return (
    <header className={styles.header}>
      <div className={`${styles.container} ${styles.headerInner}`} onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false)
          menuButton.current?.focus()
        }
      }}>
        <Brand />
        <button
          type="button"
          className={styles.menuToggle}
          ref={menuButton}
          aria-expanded={open}
          aria-controls="landing-navigation"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setOpen(!open)}
        >
          <LandingIcon name={open ? 'close' : 'menu'} />
        </button>
        <nav id="landing-navigation" aria-label="Navegación principal" className={styles.navLinks} data-open={open}>
          {sections.map(({ href, label }) => (
            <SectionLink href={href} key={href} onNavigate={() => setOpen(false)}>{label}</SectionLink>
          ))}
        </nav>
        <div className={styles.navActions}><AccessLink authenticated={authenticated} /></div>
      </div>
    </header>
  )
}

export function LandingFooter({ authenticated }: { authenticated: boolean }) {
  return (
    <footer className={styles.footer}>
      <div className={`${styles.container} ${styles.footerInner}`}>
        <div className={styles.footerBrand}>
          <Brand />
          <p>Donde sea, cuando sea.</p>
        </div>
        <nav className={styles.footerLinks} aria-label="Navegación del pie de página">
          {sections.map(({ href, label }) => <SectionLink href={href} key={href}>{label}</SectionLink>)}
        </nav>
        <AccessLink authenticated={authenticated} variant="text" />
      </div>
      <div className={`${styles.container} ${styles.footerCopyright}`}>© {currentYear} ALAFE</div>
    </footer>
  )
}
