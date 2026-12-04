import { AdminDashboard } from './routes/AdminDashboard'
import { Dashboard } from './routes/Dashboard'
import { LoginScreen } from './routes/LoginScreen'
import { RegisterScreen } from './routes/RegisterScreen'
import { useAuth } from './lib/auth'

export default function App() {
  const { session, ready } = useAuth()

  // Espera resolver a sessao admin via cookie HttpOnly antes do primeiro render
  // (evita flash da tela de login quando o usuario ja esta logado via GitHub).
  if (!ready) {
    return (
      <div className="min-h-screen grid place-items-center bg-bg">
        <span className="w-6 h-6 rounded-full border-2 border-white/20 border-t-white/80 animate-spin" />
      </div>
    )
  }

  if (!session) return <LoginScreen />
  if (session.kind === 'admin') return <AdminDashboard />
  if (!session.hasProfile) return <RegisterScreen />
  return <Dashboard />
}
