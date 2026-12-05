import { useEffect, useState } from 'react'
import { ArrowRight, ArrowUpRight, Compass, Map, MapPin, Plus, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import Header from '../components/Header'
import TripCard from '../components/TripCard'
import TripFormModal from '../components/TripFormModal'

export default function Home() {
  const { user } = useAuth()
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(false)

  async function loadTrips() {
    setError('')
    try { setTrips(await api('/trips')) }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { if (user) loadTrips(); else setLoading(false) }, [user])

  async function createTrip(data) {
    const created = await api('/trips', { method: 'POST', body: JSON.stringify(data) })
    setModal(false)
    window.location.href = `/trips/${created.id}`
  }

  return <div className="app-shell app-shell--light triply-home">
    <Header />
    <main className="dashboard page-wrap">
      <section className="home-hero">
        <div className="home-hero__copy">
          <h1>{user ? <>Твоё следующее<br /><em>путешествие</em><br />начинается здесь.</> : <>Открой мир<br /><em>по-своему.</em></>}</h1>
          <p className="dashboard-lead">{user ? `Привет, ${user.display_name}. Собирай идеи, планируй маршруты и сохраняй впечатления.` : 'Планируй путешествия, сохраняй впечатления и открывай новые места.'}</p>

        </div>
        <div className="hero-visual" aria-label="Декоративная стеклянная метка путешествия">
          <div className="hero-visual__halo hero-visual__halo--outer" />
          <div className="hero-visual__halo hero-visual__halo--inner" />
          <div className="hero-visual__shine" />
          <div className="hero-pin"><div className="hero-pin__core"><MapPin strokeWidth={1.25} /></div><span className="hero-pin__glint" /></div>
          <span className="hero-visual__dot hero-visual__dot--one" /><span className="hero-visual__dot hero-visual__dot--two" />
        </div>
      </section>

      <section className="home-lower" id="my-trips">
        <div className="collection-panel glass-panel">
          <div className="panel-heading"><div><p className="eyebrow">ПУТЕШЕСТВИЯ</p><h2>{user ? 'Мои поездки' : 'Начни свою историю'}</h2></div>{user && trips.length > 0 && <span className="collection-count">{trips.length} {trips.length === 1 ? 'поездка' : 'поездок'}</span>}</div>
          {!user ? <div className="collection-empty"><div className="collection-empty__image" aria-hidden="true" /><div className="collection-empty__copy"><h3>Мир ближе,<br /><em>чем кажется.</em></h3><p>Создай аккаунт, чтобы собирать места, планировать путешествия и хранить маршруты в одном пространстве.</p><Link className="text-link" to="/register">Создать аккаунт <ArrowUpRight size={15} /></Link></div></div>
            : loading ? <div className="home-state"><span className="loader" /> Загружаем твои путешествия</div>
            : error ? <div className="home-state home-state--error"><p>Не удалось загрузить поездки: {error}</p><button className="text-link" onClick={loadTrips}>Повторить <ArrowRight size={15} /></button></div>
            : trips.length ? <div className="trip-grid">{trips.map((trip, index) => <TripCard key={trip.id} trip={trip} index={index} />)}</div>
            : <div className="collection-empty collection-empty--first"><div className="collection-empty__image" aria-hidden="true" /><div className="collection-empty__copy"><h3>Пока здесь<br /><em>чистый лист.</em></h3><p>Самое время придумать путешествие, которое захочется вспоминать.</p></div></div>}
        </div>

        <aside className="home-aside">
          <div className="quick-panel glass-panel">
            <div className="panel-heading panel-heading--compact"><h2>Быстрые действия</h2><span className="panel-sparkle"><Sparkles size={15} /></span></div>
            <div className="quick-actions">
              {user ? <button className="quick-action" onClick={() => setModal(true)}><span><Plus /></span><b>Новая<br />поездка</b></button> : <Link className="quick-action" to="/login"><span><Plus /></span><b>Новая<br />поездка</b></Link>}
              {user ? <a className="quick-action" href="#my-trips"><span><Map /></span><b>Мои<br />маршруты</b></a> : <Link className="quick-action" to="/login"><span><Map /></span><b>Мои<br />маршруты</b></Link>}
              <Link className="quick-action" to="/recommendations"><span><Compass /></span><b>Подбор по<br />бюджету</b></Link>
            </div>
          </div>
        </aside>
      </section>
    </main>
    {modal && <TripFormModal onClose={() => setModal(false)} onCreate={createTrip} />}
  </div>
}
