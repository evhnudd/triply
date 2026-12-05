import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Header from '../components/Header'
import { api } from '../lib/api'

export default function InvitePage() {
  const { token } = useParams()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function accept() {
    setBusy(true)
    setError('')
    try {
      const joined = await api(`/invite/${encodeURIComponent(token)}/accept`, { method: 'POST' })
      navigate(`/trips/${joined.trip_id}`, { replace: true })
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  return <div className="app-shell app-shell--dark"><Header />
    <main className="page-wrap invite-page"><section className="trip-panel">
      <h1>Приглашение в поездку</h1>
      <p>Прими приглашение, чтобы открыть маршрут и бюджет поездки.</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="trip-inline-form"><button className="button button--light" onClick={accept} disabled={busy}>Принять приглашение</button><Link to="/" className="text-action">Все путешествия</Link></div>
    </section></main>
  </div>
}
