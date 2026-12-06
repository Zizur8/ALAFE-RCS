import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getPaises, getPlanes, type PaisCatalogo, type PlanCatalogo } from '../features/catalogos/catalogosService'
import type { RegisterOwnerRequest } from '../features/auth/authService'
import './RegisterPage.css'

interface RegisterPageProps {
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

const CURRENT_YEAR = new Date().getFullYear()

const features: Array<{ key: 'incluyeMovimientos' | 'incluyeReportes' | 'incluyeInventario'; label: string }> = [
  { key: 'incluyeMovimientos', label: 'Control de movimientos' },
  { key: 'incluyeReportes', label: 'Reportes' },
  { key: 'incluyeInventario', label: 'Inventario' },
]

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

export default function RegisterPage({ theme, onToggleTheme }: RegisterPageProps) {
  const { registerOwner } = useAuth()
  const navigate = useNavigate()
  const [plans, setPlans] = useState<PlanCatalogo[]>([])
  const [countries, setCountries] = useState<PaisCatalogo[]>([])
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [values, setValues] = useState({ nombreCompleto: '', correo: '', password: '', confirmPassword: '', nombreEspacioTrabajo: '', paisCodigo: '', telefono: '', nombreAgenda: '' })
  const selectedPlan = useMemo(() => plans.find((plan) => plan.id === selectedPlanId) ?? null, [plans, selectedPlanId])
  const selectedCountry = countries.find((country) => country.codigo === values.paisCodigo)

  const loadCatalogs = async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [loadedPlans, loadedCountries] = await Promise.all([getPlanes(), getPaises()])
      setPlans(loadedPlans)
      setCountries(loadedCountries)
      setSelectedPlanId((current) => loadedPlans.some((plan) => plan.id === current) ? current : loadedPlans[0]?.id ?? null)
      setValues((current) => ({ ...current, paisCodigo: loadedCountries.some((country) => country.codigo === current.paisCodigo) ? current.paisCodigo : loadedCountries[0]?.codigo ?? '' }))
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'No pudimos cargar los planes. Inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let live = true
    Promise.all([getPlanes(), getPaises()])
      .then(([loadedPlans, loadedCountries]) => {
        if (!live) return
        setPlans(loadedPlans)
        setCountries(loadedCountries)
        setSelectedPlanId((current) =>
          loadedPlans.some((plan) => plan.id === current) ? current : (loadedPlans[0]?.id ?? null),
        )
        setValues((current) => ({
          ...current,
          paisCodigo: loadedCountries.some((country) => country.codigo === current.paisCodigo)
            ? current.paisCodigo
            : (loadedCountries[0]?.codigo ?? ''),
        }))
      })
      .catch((cause) => {
        if (live) {
          setLoadError(
            cause instanceof Error ? cause.message : 'No pudimos cargar los planes. Inténtalo de nuevo.',
          )
        }
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [])

  const update = (field: keyof typeof values, value: string) => setValues((current) => ({ ...current, [field]: value }))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (!selectedPlan || !selectedCountry) {
      setError('Selecciona un plan y un país para continuar.')
      return
    }
    if (values.password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (values.password !== values.confirmPassword) {
      setError('Las contraseñas no coinciden.')
      return
    }
    const phoneDigits = values.telefono.replace(/\D/g, '')
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setError('El teléfono debe contener entre 10 y 15 dígitos, sin contar la lada.')
      return
    }
    setSubmitting(true)
    const request: RegisterOwnerRequest = {
      nombreCompleto: values.nombreCompleto.trim(),
      correo: values.correo.trim(),
      password: values.password,
      nombreEspacioTrabajo: values.nombreEspacioTrabajo.trim(),
      paisCodigo: selectedCountry.codigo,
      telefonoPaisCodigo: selectedCountry.codigo,
      telefono: values.telefono,
      planId: selectedPlan.id,
      nombreAgenda: values.nombreAgenda.trim(),
    }
    try {
      await registerOwner(request)
      navigate('/app', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible crear la cuenta.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="register-shell">
      <header className="register-header">
        <Link className="brand" to="/login" aria-label="ALAFE, inicio"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 40 40" fill="none"><rect x="1" y="1" width="38" height="38" rx="13" fill="currentColor" /><path d="M10 22.5 16.4 29 30 12M10 14.5h8" stroke="var(--mark-stroke)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg></span><span className="brand__name">alafe<span className="brand__period">.</span></span></Link>
        <div className="register-header__actions"><Link to="/login">¿Ya tienes cuenta? <strong>Inicia sesión</strong></Link><button className="theme-toggle" type="button" onClick={onToggleTheme} aria-label={`Cambiar a modo ${theme === 'light' ? 'oscuro' : 'claro'}`}>{theme === 'light' ? '☾' : '☀'}</button></div>
      </header>

      <main className="register-main">
        <div className="register-intro"><p className="register-eyebrow">EMPIEZA CON ALAFE</p><h1>Tu espacio, mejor organizado.</h1><p>Elige el plan que se adapta a tu operación y crea tu cuenta en unos minutos.</p></div>
        <section className="plans-section" aria-labelledby="plans-title">
          <div className="section-heading"><div><span className="step-label">01 · PLAN</span><h2 id="plans-title">Selecciona tu plan</h2></div><span className="section-caption">Todos los precios son mensuales</span></div>
          {loading ? <div className="plan-grid" aria-label="Cargando planes">{[1, 2, 3].map((key) => <div className="plan-skeleton" key={key}><span /><span /><span /><span /></div>)}</div> : loadError ? <div className="catalog-message" role="alert"><p>{loadError}</p><button className="secondary-button" type="button" onClick={() => void loadCatalogs()}>Reintentar</button></div> : plans.length === 0 ? <div className="catalog-message">No hay planes disponibles por el momento.</div> : <div className="plan-grid">{plans.map((plan) => {
            const selected = selectedPlanId === plan.id
            return <button type="button" className={`plan-card${selected ? ' is-selected' : ''}`} key={plan.id} onClick={() => setSelectedPlanId(plan.id)} aria-pressed={selected}>
              {selected && <span className="selected-badge">Plan seleccionado</span>}
              <span className="plan-name">{plan.nombre}</span><span className="plan-description">{plan.descripcion || 'Herramientas para administrar tu espacio.'}</span>
              <span className="plan-price">{money(plan.precioMensual, plan.monedaCodigo)}<small> / mes</small></span>
              <span className="plan-limits"><span>{plan.limiteAgendas ?? 'Ilimitadas'} agendas</span><span>{plan.limiteUsuarios ?? 'Ilimitados'} usuarios</span></span>
              <span className="feature-list">{features.map(({ key, label }) => <span key={key} className={plan[key] ? 'feature-on' : 'feature-off'}><i aria-hidden="true">{plan[key] ? '✓' : '–'}</i>{label}</span>)}</span>
            </button>
          })}</div>}
        </section>

        <section className="owner-section" aria-labelledby="owner-title">
          <div className="section-heading"><div><span className="step-label">02 · TU CUENTA</span><h2 id="owner-title">Datos del propietario</h2></div></div>
          <div className="owner-layout">
            <form className="owner-form" onSubmit={handleSubmit} aria-busy={submitting}>
              <div className="field-grid">
                <label className="register-field"><span>Nombre completo</span><input enterKeyHint="next" autoComplete="name" minLength={2} maxLength={160} required value={values.nombreCompleto} onChange={(event) => update('nombreCompleto', event.target.value)} /></label>
                <label className="register-field"><span>Correo electrónico</span><input enterKeyHint="next" type="email" autoComplete="email" maxLength={254} required value={values.correo} onChange={(event) => update('correo', event.target.value)} /></label>
                <label className="register-field"><span>Nombre del negocio o espacio</span><input enterKeyHint="next" minLength={2} maxLength={120} required value={values.nombreEspacioTrabajo} onChange={(event) => update('nombreEspacioTrabajo', event.target.value)} /></label>
                <label className="register-field"><span>Nombre de la agenda</span><input enterKeyHint="next" minLength={2} maxLength={100} required value={values.nombreAgenda} onChange={(event) => update('nombreAgenda', event.target.value)} /></label>
                <label className="register-field"><span>País</span><select required value={values.paisCodigo} onChange={(event) => update('paisCodigo', event.target.value)}>{countries.map((country) => <option value={country.codigo} key={country.codigo}>{country.nombre}</option>)}</select></label>
                <label className="register-field"><span>Teléfono de contacto</span><span className="phone-control"><span>{selectedCountry?.codigoLada || '+'}</span><input enterKeyHint="next" type="tel" autoComplete="tel-national" minLength={4} maxLength={30} required value={values.telefono} onChange={(event) => update('telefono', event.target.value)} /></span></label>
                <label className="register-field"><span>Contraseña <small>(mínimo 8 caracteres)</small></span><input enterKeyHint="next" type="password" autoComplete="new-password" minLength={8} maxLength={200} required value={values.password} onChange={(event) => update('password', event.target.value)} /></label>
                <label className="register-field"><span>Confirma tu contraseña</span><input enterKeyHint="done" type="password" autoComplete="new-password" minLength={8} required value={values.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} /></label>
              </div>
              {error && <p className="register-error" role="alert">{error}</p>}
              <button className="register-submit" type="submit" disabled={submitting || loading || Boolean(loadError) || !selectedPlan}>{submitting ? <><span className="register-spinner" /> Creando cuenta…</> : 'Crear cuenta y continuar'}</button>
              <p className="secure-note">Tu cuenta y suscripción se activan al registrarte. No necesitas ingresar datos de tarjeta.</p>
            </form>
            <aside className="subscription-card" aria-label="Resumen de suscripción"><span className="summary-kicker">RESUMEN DE SUSCRIPCIÓN</span>{selectedPlan ? <><h3>{selectedPlan.nombre}</h3><p className="summary-price">{money(selectedPlan.precioMensual, selectedPlan.monedaCodigo)}<small> / mes</small></p><div className="summary-divider"/><div className="summary-limits"><span><b>Agendas</b>{selectedPlan.limiteAgendas ?? 'Ilimitadas'}</span><span><b>Usuarios</b>{selectedPlan.limiteUsuarios ?? 'Ilimitados'}</span></div><p className="summary-description">{selectedPlan.descripcion}</p></> : <p className="summary-description">Selecciona un plan para ver el resumen.</p>}</aside>
          </div>
        </section>
      </main>
      <footer className="register-footer">© {CURRENT_YEAR} ALAFE</footer>
    </div>
  )
}
