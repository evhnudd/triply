import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import { api } from '../lib/api'

const tiers = { economy: 'Эконом', standard: 'Оптимум', comfort: 'Комфорт' }
const interestLabels = { culture: 'Культура', nature: 'Природа', city: 'Городские прогулки' }
const categories = { flights: 'Билеты', accommodation: 'Жильё', food: 'Еда', transport: 'Транспорт', activities: 'Активности' }
const rubles = new Intl.NumberFormat('ru-RU', { currency: 'RUB', style: 'currency' })
const initial = {
  origin: '', destination_name: '', start_date: '', end_date: '',
  travelers_count: 2, budget_limit: '', flights_total: '', accommodation_total: '', flight_offer_url: '', hotel_offer_url: '', interests: [],
}

function BookingLinks({ links }) {
  return <div className="booking-links">
    <a className="button button--light" href={links.flights} target="_blank" rel="noopener noreferrer">Найти билеты · Авиасейлс</a>
    <a className="button button--light" href={links.hotels} target="_blank" rel="noopener noreferrer">Найти жильё · Яндекс Путешествия</a>
    <small>{links.flights_prefilled ? 'Перед покупкой сверь даты, год и число пассажиров.' : 'Если сайт не заполнил параметры перелёта, введи их вручную.'} Наличие и итоговые цены проверяются на сайтах поиска.</small>
  </div>
}

export default function Recommendations() {
  const navigate = useNavigate()
  const resultsHeading = useRef(null)
  const [cities, setCities] = useState([])
  const [form, setForm] = useState(initial)
  const [result, setResult] = useState(null)
  const [booking, setBooking] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loadingCities, setLoadingCities] = useState(true)
  const [error, setError] = useState('')

  async function loadCities() {
    setLoadingCities(true)
    setError('')
    try { setCities(await api('/recommendations/cities')) }
    catch (e) { setError(e.message) }
    finally { setLoadingCities(false) }
  }

  useEffect(() => { loadCities() }, [])
  useEffect(() => { if (result) resultsHeading.current?.focus() }, [result])

  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
    setResult(null)
    if (['origin', 'destination_name', 'start_date', 'end_date', 'travelers_count'].includes(key)) setBooking(null)
    setError('')
  }

  function requestData() {
    return {
      ...form, origin: form.origin.trim(), travelers_count: Number(form.travelers_count),
      accommodation_total: form.accommodation_total === '' ? null : form.accommodation_total,
      flight_offer_url: form.flight_offer_url.trim() || null,
      hotel_offer_url: form.hotel_offer_url.trim() || null,
    }
  }

  async function findBooking() {
    if (!form.origin.trim() || !form.destination_name || !form.start_date || !form.end_date) {
      setError('Для поиска укажи города, даты и количество путешественников.')
      return
    }
    setBusy(true)
    setError('')
    try {
      setBooking(await api('/recommendations/booking', {
        method: 'POST',
        body: JSON.stringify({ ...requestData(), budget_limit: '0', flights_total: '0', accommodation_total: null, flight_offer_url: null, hotel_offer_url: null }),
      }))
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function calculate(event) {
    event.preventDefault()
    if (!form.origin.trim()) { setError('Укажи город отправления.'); return }
    setBusy(true)
    setError('')
    const data = requestData()
    try { setResult({ data, packages: await api('/recommendations', { method: 'POST', body: JSON.stringify(data) }) }) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function apply(tier) {
    setBusy(true)
    setError('')
    try {
      const trip = await api('/recommendations/apply', {
        method: 'POST', body: JSON.stringify({ ...result.data, tier }),
      })
      navigate(`/trips/${trip.id}`)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  return <div className="app-shell app-shell--dark"><Header />
    <main className="page-wrap recommendations">
      <Link to="/" className="back-link">Все путешествия</Link>
      <section className="trip-panel">
        <h1>Подбор поездки по бюджету</h1>
        <p>Сравни три плана поездки. Цены на жильё, еду, городской транспорт и активности ориентировочные. В каждом плане заложен резерв 10%.</p>
        <form onSubmit={calculate}>
          <fieldset className="recommendation-fields" disabled={busy || loadingCities || !cities.length}>
            <label className="field">Откуда<input required maxLength={100} value={form.origin} onChange={(e) => change('origin', e.target.value)} placeholder="Москва" /></label>
            <label className="field">Куда<select required value={form.destination_name} onChange={(e) => change('destination_name', e.target.value)}><option value="">Выбери город</option>{cities.map((city) => <option key={city}>{city}</option>)}</select></label>
            <label className="field">Дата начала<input type="date" required value={form.start_date} onChange={(e) => change('start_date', e.target.value)} /></label>
            <label className="field">Дата окончания<input type="date" required min={form.start_date} value={form.end_date} onChange={(e) => change('end_date', e.target.value)} /></label>
            <label className="field">Путешественники<input type="number" min="1" max="20" required value={form.travelers_count} onChange={(e) => change('travelers_count', e.target.value)} /></label>
            <label className="field">Общий бюджет, ₽<input type="number" min="0" max="9999999999.99" step="0.01" required value={form.budget_limit} onChange={(e) => change('budget_limit', e.target.value)} /></label>
            <label className="field">Билеты туда и обратно на всех, ₽<input type="number" min="0" max="9999999999.99" step="0.01" required value={form.flights_total} onChange={(e) => change('flights_total', e.target.value)} /><small>Введи найденную цену. Если билеты не нужны, укажи 0.</small></label>
            <fieldset className="interest-options"><legend>Интересы</legend>{Object.entries(interestLabels).map(([key, label]) => <label className="budget-check" key={key}><input type="checkbox" checked={form.interests.includes(key)} onChange={(e) => change('interests', e.target.checked ? [...form.interests, key] : form.interests.filter((value) => value !== key))} />{label}</label>)}</fieldset>
            <label className="field">Жильё на весь срок, ₽<input type="number" min="0" max="9999999999.99" step="0.01" value={form.accommodation_total} onChange={(e) => change('accommodation_total', e.target.value)} /><small>Оставь пустым для оценки по справочнику или введи цену выбранного жилья за всех гостей.</small></label>
            <label className="field">Ссылка на выбранные билеты<input type="url" maxLength={2083} value={form.flight_offer_url} onChange={(e) => change('flight_offer_url', e.target.value)} placeholder="Необязательно" /></label>
            <label className="field">Ссылка на выбранное жильё<input type="url" maxLength={2083} value={form.hotel_offer_url} onChange={(e) => change('hotel_offer_url', e.target.value)} placeholder="Необязательно" /></label>
            <div className="recommendation-actions">
              <button type="button" className="button button--light" onClick={findBooking}>Получить ссылки на билеты и жильё</button>
              <button className="button button--primary">Рассчитать варианты</button>
            </div>
          </fieldset>
        </form>
        {(booking || result?.packages[0]?.booking) && <BookingLinks links={booking || result.packages[0].booking} />}
        {loadingCities && <p role="status">Загружаем направления…</p>}
        {!loadingCities && !cities.length && <button className="button button--light" onClick={loadCities}>Повторить загрузку</button>}
        {busy && <p role="status">Обрабатываем запрос…</p>}
        {error && <p role="alert" className="inline-error">{error}</p>}
      </section>
      {result && <section>
        <h2 tabIndex="-1" ref={resultsHeading}>Варианты для поездки</h2>
        <div className="package-grid">{result.packages.map((option) => {
          const fits = Number(option.shortfall) === 0
          return <article className="trip-panel package-card" key={option.tier}>
            <h3>{tiers[option.tier]}</h3>
            <p className="package-price">≈ {rubles.format(option.total)}</p>
            <p>Резерв {rubles.format(option.reserve)}</p>
            {!fits && <p className="package-shortfall">Не хватает {rubles.format(option.shortfall)} с учётом резерва</p>}
            <dl className="package-breakdown">{Object.entries(option.breakdown).map(([key, amount]) => <div key={key}><dt>{categories[key]}</dt><dd>{rubles.format(amount)}</dd></div>)}</dl>
            {fits && <details><summary>Посмотреть маршрут по дням</summary>
              {option.days.map((day) => <div key={day.day_number}><h4>День {day.day_number}</h4>
                {day.places.length ? <ul>{day.places.map((place) => <li key={place.name}>{place.name}</li>)}</ul> : <p>Свободное время</p>}
              </div>)}
            </details>}
            <button className="button button--light" type="button" disabled={busy || !fits} onClick={() => apply(option.tier)}>Создать поездку</button>
          </article>
        })}</div>
      </section>}
    </main>
  </div>
}
