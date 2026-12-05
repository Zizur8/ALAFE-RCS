import { useAuth } from '../../context/AuthContext'
import { BentoFeaturesSection } from './BentoFeaturesSection'
import { BusinessTabsSection } from './BusinessTabsSection'
import { HeroSection } from './HeroSection'
import { LandingFooter, LandingNavbar, SectionLink } from './LandingNavigation'
import { BeforeAfterSection, FinalCtaSection, HowItWorksSection } from './StorySections'
import styles from './Landing.module.css'

export default function LandingPage() {
  const { isAuthenticated } = useAuth()

  return (
    <div className={`lp-root ${styles.root}`}>
      <SectionLink href="#inicio" className={styles.skipLink}>Saltar al contenido</SectionLink>
      <LandingNavbar authenticated={isAuthenticated} />
      <main id="inicio" className={styles.main} tabIndex={-1}>
        <HeroSection authenticated={isAuthenticated} />
        <BeforeAfterSection />
        <BentoFeaturesSection />
        <BusinessTabsSection />
        <HowItWorksSection />
        <FinalCtaSection authenticated={isAuthenticated} />
      </main>
      <LandingFooter authenticated={isAuthenticated} />
    </div>
  )
}
