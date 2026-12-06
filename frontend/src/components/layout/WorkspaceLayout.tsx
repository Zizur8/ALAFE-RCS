import { useOverlayDialog } from '../../hooks/useOverlayDialog'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useWorkspace, WORKSPACE_MODULES, type Theme } from '../../context/WorkspaceContext'
import AgendaSettings from '../agenda/AgendaSettings'
import ClientsModule from '../modules/ClientsModule'
import UsersModule from '../modules/UsersModule'
import AgendaPage from '../../pages/AgendaPage'

function ThemeIcon({ theme }: { theme: Theme }) {
  return theme === 'light' ? (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20.1 15.4A8.3 8.3 0 0 1 8.6 3.9 8.5 8.5 0 1 0 20.1 15.4Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3.6" stroke="currentColor" strokeWidth="1.7" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
  )
}

function Sidebar({ onLogout }: { onLogout: () => void }) {
  const { user } = useAuth()
  const {
    activeModule, allowedModules, setActiveModule, theme, toggleTheme,
    sidebarOpen, setSidebarOpen,
  } = useWorkspace()
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 760px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 760px)')
    const update = () => {
      setMobile(query.matches)
      if (!query.matches) setSidebarOpen(false)
    }
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [setSidebarOpen])
  const drawerRef = useOverlayDialog(() => setSidebarOpen(false))
  const drawerActive = mobile && sidebarOpen
  const visibleModules = WORKSPACE_MODULES.filter((module) => allowedModules.includes(module.id))

  return (
    <>
      {drawerActive && <button aria-hidden="true" tabIndex={-1} type="button" className="agenda-backdrop" aria-label="Cerrar menú" onClick={() => setSidebarOpen(false)} />}
      <aside ref={drawerActive ? drawerRef : undefined} inert={mobile && !sidebarOpen} tabIndex={drawerActive ? -1 : undefined}
        role={drawerActive ? 'dialog' : undefined} aria-modal={drawerActive || undefined} aria-labelledby="workspace-menu-title" className={`agenda-sidebar${sidebarOpen ? ' agenda-sidebar--open' : ''}`}>
        <div className="agenda-sidebar__brand">
          <span className="agenda-brand-mark" aria-hidden="true"><span>A</span></span>
          <span className="agenda-brand-name">alafe<span>.</span></span>
          <button className="sidebar-close" type="button" aria-label="Cerrar menú" onClick={() => setSidebarOpen(false)}>×</button>
        </div>
        <div id="workspace-menu-title" className="agenda-sidebar__caption">ESPACIO DE TRABAJO</div>
        <nav className="module-nav" aria-label="Módulos">
          {visibleModules.map((module) => (
            <button type="button" key={module.id} className={`module-nav__item${activeModule === module.id ? ' is-active' : ''}`} aria-current={activeModule === module.id ? 'page' : undefined} onClick={() => { setActiveModule(module.id); setSidebarOpen(false) }}>
              <span className="module-nav__icon" aria-hidden="true">{module.icon}</span><span>{module.label}</span>
              {module.id === 'agenda' && <span className="module-nav__active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <button className="sidebar-theme-toggle" type="button" onClick={toggleTheme} aria-label={`Cambiar a modo ${theme === 'light' ? 'oscuro' : 'claro'}`}><ThemeIcon theme={theme} /><span>{theme === 'light' ? 'Modo oscuro' : 'Modo claro'}</span></button>
        <div className="sidebar-account">
          <span className="avatar">{(user?.nombreCompleto ?? 'U').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('es-MX')}</span><span className="sidebar-account__text"><strong>{user?.nombreCompleto ?? 'Usuario'}</strong><small>{user?.rolNombre ?? ''}</small></span><button type="button" className="account-menu" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión">↪</button>
        </div>
      </aside>
    </>
  )
}

export default function WorkspaceLayout() {
  const { logout, hasPermission, user } = useAuth()
  const { activeModule, allowedModules, sidebarOpen, setSidebarOpen } = useWorkspace()
  const navigate = useNavigate()

  const handleLogout = async () => {
    try {
      await logout()
    } finally {
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="agenda-shell" onClickCapture={event => {
      // Safari does not focus tapped buttons. Remember the actual invoker before opening its layer.
      const button = event.target instanceof Element ? event.target.closest('button') : null
      if (button && button !== document.activeElement) button.focus({ preventScroll: true })
    }}>
      <Sidebar onLogout={() => { void handleLogout() }} />
      <div className="agenda-main">
        <header className="agenda-topbar">
          <button type="button" className="menu-toggle" aria-label="Abrir menú de módulos" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><span /><span /><span /></button>
          <div className="topbar-brand"><span className="agenda-brand-mark" aria-hidden="true"><span>A</span></span><span className="agenda-brand-name">alafe<span>.</span></span></div>
          <button type="button" className="exit-demo" onClick={() => { void handleLogout() }} aria-label="Cerrar sesión" title="Cerrar sesión"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10 5H5.8A1.8 1.8 0 0 0 4 6.8v10.4A1.8 1.8 0 0 0 5.8 19H10M14 8l4 4-4 4M18 12H8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        </header>

        <main className={`agenda-content${activeModule !== 'agenda' && activeModule !== 'configuracion' ? ' agenda-content--module' : ''}`}>
          {allowedModules.length === 0 ? (
            <section className="agenda-empty-state"><span className="section-kicker">SIN MÓDULOS DISPONIBLES</span><h1>Tu rol no tiene módulos asignados</h1><p>Solicita acceso a un administrador.</p></section>
          ) : (
            <>
              <AgendaPage />
              {activeModule === 'clientes' && hasPermission('clientes.consultar') && <ClientsModule />}
              {activeModule === 'usuarios' && (hasPermission('usuarios.administrar') || hasPermission('permisos.administrar')) && <UsersModule />}
              {activeModule === 'configuracion' && (user?.esPropietario || hasPermission('config.cuenta.editar') || hasPermission('config.agenda.editar') || hasPermission('agendas.administrar')) && <AgendaSettings />}
            </>
          )}
        </main>
      </div>
    </div>
  )
}
