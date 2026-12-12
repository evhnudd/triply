import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ children }) {
  const { user, loading, sessionError, retrySession } = useAuth()
  const location = useLocation()
  if (loading) return <div className="page-loader"><span className="loader" />Проверяем сессию</div>
  if (sessionError) return <main className="page-wrap error-page">
    <h1>Не удалось проверить сессию</h1>
    <p role="alert">{sessionError}</p>
    <button className="button button--primary" onClick={retrySession}>Повторить</button>
  </main>
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return children
}
