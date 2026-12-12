import { useEffect, useState } from 'react'
import { ArrowUpRight, Compass, MapPin, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import Header from '../components/Header'
import TripCard from '../components/TripCard'
import TripFormModal from '../components/TripFormModal'

const ideas = [
  { destination_name: 'Сочи', title: 'На море в Сочи' },
  { destination_name: 'Казань', title: 'Выходные в Казани' },
  { destination_name: 'Калининград', title: 'На Балтику' },
]

function TripShelf({ trips }) {
  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const upcoming = trips.filter(t => t.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const past = trips.filter(t => t.end_date < today).sort((a, b) => b.end_date.localeCompare(a.end_date))
  const [first, ...others] = upcoming.length ? upcoming : past
  const suggestions = ideas
    .filter(idea => ![first, ...others].some(t => t.destination_name === idea.destination_name))
    .slice(0, Math.max(0, 2 - others.length))
  const caption = !upcoming.length ? 'Последняя поездка' : first.start_date <= today ? 'Сейчас в пути' : 'Ближайшая поездка'

  return <div className="journey-grid">
    <section>
      <h2>{caption}</h2>
      <TripCard trip={first} featured />
    </section>
    <section>
      <h2>{others.length ? (upcoming.length ? 'Дальше по плану' : 'Прошлые поездки') : 'Куда дальше?'}</h2>
      {others.map(trip => <TripCard key={trip.id} trip={trip} />)}
      {(upcoming.length > 0 || !others.length) && suggestions.map(trip =>
        <TripCard key={trip.destination_name} trip={trip} idea />)}
    </section>
    {upcoming.length > 0 && past.length > 0 && <section className="journey-archive">
      <h2>Прошлые поездки</h2>
      {past.map(trip => <TripCard key={trip.id} trip={trip} />)}
    </section>}
  </div>
}

export default function Home() {
  const { user, loading: sessionLoading, sessionError, retrySession } = useAuth()
  const navigate = useNavigate()
  const [trips, setTrips] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [modal, setModal] = useState(false)

  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    setTrips(null)
    setError('')
    api('/trips', { signal: controller.signal }).then((items) => {
      if (!controller.signal.aborted) setTrips(items)
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [user, attempt])

  async function createTrip(data) {
    const created = await api('/trips', { method: 'POST', body: JSON.stringify(data) })
    setModal(false)
    navigate(`/trips/${created.id}`)
  }

  return <div className="app-shell">
    <Header />
    <main className="page-wrap journeys">
      {sessionLoading || sessionError ? <section className="trip-panel section-status">
        {sessionError ? <>
          <h1>Не удалось проверить сессию</h1>
          <p role="alert">{sessionError}</p>
          <button className="button button--primary" onClick={retrySession}>Повторить</button>
        </> : <p role="status">Проверяем сессию…</p>}
      </section> : user ? <>
        <section className="journeys-heading">
          <h1>Мои поездки</h1>
          <div className="journeys-actions">
            <Link to="/recommendations"><Compass /> Подобрать поездку</Link>
            <button type="button" className="button button--primary" onClick={() => setModal(true)}><Plus /> Новая поездка</button>
          </div>
        </section>
        {error ? <section className="trip-panel section-status">
          <p role="alert">{error}</p><button className="button button--primary" onClick={() => setAttempt((value) => value + 1)}>Повторить</button>
        </section> : trips === null ? <p className="trip-panel" role="status">Загружаем поездки…</p>
          : trips.length ? <TripShelf trips={trips} />
          : <section className="trip-panel journeys-empty">
            <span className="journeys-empty__icon"><MapPin size={26} /></span>
            <h2>Пока нет поездок</h2>
            <p>Создай первую поездку, чтобы сохранить места и составить план по дням.</p>
            <button type="button" className="button button--primary" onClick={() => setModal(true)}><Plus size={18} /> Создать поездку</button>
          </section>}
      </> : <section className="welcome">
        <div className="welcome-copy">
          <h1>Путешествие начинается с плана</h1>
          <p>Собирай места на карте, составляй маршрут по дням и веди общий бюджет с попутчиками.</p>
          <Link to="/register" className="button button--primary">Создать аккаунт <ArrowUpRight size={18} /></Link>
        </div>
        <div className="welcome-image" aria-hidden="true" />
      </section>}
    </main>
    {modal && <TripFormModal onClose={() => setModal(false)} onCreate={createTrip} />}
  </div>
}
