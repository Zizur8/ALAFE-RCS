import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext'
import WorkspaceLayout from './components/layout/WorkspaceLayout'
import Home from './pages/Home'
import LandingPage from './pages/Landing/LandingPage'
import RegisterPage from './pages/RegisterPage'
import ProtectedRoute from './routes/ProtectedRoute'
import './pages/Home.css'
import './pages/RegisterPage.css'
import './pages/AgendaPage.css'

function LoginRoute() {
  const { isAuthenticated, isLoading } = useAuth()
  const { theme, toggleTheme } = useWorkspace()
  const location = useLocation()
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
  if (isLoading) return <div role="status" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Cargando sesión…</div>
  if (isAuthenticated) return <Navigate to={from || '/app'} replace />
  return <Home theme={theme} onToggleTheme={toggleTheme} />
}

function RegisterRoute() {
  const { isAuthenticated, isLoading } = useAuth()
  const { theme, toggleTheme } = useWorkspace()
  if (isLoading) return <div role="status" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Cargando sesión…</div>
  if (isAuthenticated) return <Navigate to="/app" replace />
  return <RegisterPage theme={theme} onToggleTheme={toggleTheme} />
}

function AppRoutes() {
  const { pathname } = useLocation()

  return (
    <AuthProvider deferSessionRestore={pathname === '/'}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route element={<WorkspaceProvider><Outlet /></WorkspaceProvider>}>
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/registro" element={<RegisterRoute />} />
          <Route path="/movimientos" element={<Navigate to="/app" replace />} />
          <Route path="/reportes" element={<Navigate to="/app" replace />} />
          <Route path="/movements" element={<Navigate to="/app" replace />} />
          <Route path="/reports" element={<Navigate to="/app" replace />} />
          <Route path="/app/movimientos" element={<Navigate to="/app" replace />} />
          <Route path="/app/reportes" element={<Navigate to="/app" replace />} />
          <Route path="/app/movements" element={<Navigate to="/app" replace />} />
          <Route path="/app/reports" element={<Navigate to="/app" replace />} />
          <Route path="/app" element={<ProtectedRoute><WorkspaceLayout /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
