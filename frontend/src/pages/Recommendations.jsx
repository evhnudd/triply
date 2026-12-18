import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Check, Landmark, Trees, Footprints, Minus, Plus } from 'lucide-react'
import Header from '../components/Header'
import TripCover from '../components/TripCover'
import BookingLinks from '../components/BookingLinks'
import { api } from '../lib/api'
import './Recommendations.css'

const interests = { culture: ['Культура', Landmark], nature: ['Природа', Trees], city: ['Прогулки', Footprints] }
const tiers = { economy: 'Эконом', standard: 'Оптимум', comfort: 'Комфорт' }
const labels = { flights: 'Билеты туда и обратно', accommodation: 'Жильё', food: 'Еда', transport: 'По городу', activities: 'Входные билеты' }
const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 })
const money = (amount) => currency.format(amount)
const initial = { origin: 'Москва', destination_name: '', start_date: '', end_date: '', travelers_count: 2, budget_limit: '', interests: [] }

function CityInput({ label, field, value, cities, change }) {
  const [matches, setMatches] = useState([])
  const query = value.trim()
  const origin = field === 'origin'
  useEffect(() => {
    setMatches([])
    if (query.length < 2 || cities.includes(query) || query.includes(',')) return
    const request = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const options = await api('/recommendations/cities?q=' + encodeURIComponent(query), { signal: request.signal })
        if (!request.signal.aborted) setMatches(options)
      } catch { /* Suggestions are optional. The server checks the typed city on submit. */ }
    }, 250)
    return () => { clearTimeout(timer); request.abort() }
  }, [query, cities])
  return <label>{label}
    <input type="text" list={field + '-cities'} value={value} required={origin} maxLength={100}
      placeholder={origin ? 'Город отправления' : 'Любой город'} autoComplete="off"
      onFocus={e => e.target.select()} onChange={e => change(field, e.target.value)} />
    <datalist id={field + '-cities'}>
      {(matches.length ? matches : cities).map(city => <option key={city} value={city} />)}
    </datalist>
  </label>
}

function balanceAfterReserve(limit, option) {
  return (Math.round(limit * 100) - Math.round(option.total * 100) - Math.round(option.reserve * 100)) / 100
}

function Comparison({ results, busy, selected, choice, onSelect }) {
  const [tier, setTier] = useState('')
  const [sort, setSort] = useState('city')
  const rows = results.flatMap(({ data, packages }, index) => packages
    .filter(option => !tier || option.tier === tier)
    .map(option => ({ index, option, city: data.destination_name, left: balanceAfterReserve(data.budget_limit, option) })))
  if (sort === 'price') rows.sort((a, b) => a.option.total - b.option.total)
  return <section className="comparison" aria-label="Сравнение направлений">
    <div className="compare-tools">
      <div className="city-picks">{Object.entries({ '': 'Все уровни', ...tiers }).map(([id, label]) =>
        <button key={id} type="button" aria-pressed={tier === id} onClick={() => setTier(id)}>{label}</button>)}</div>
      <select aria-label="Сортировка вариантов" value={sort} onChange={event => setSort(event.target.value)}>
        <option value="city">По городам</option><option value="price">Сначала дешевле</option>
      </select>
    </div>
    <p>Остаток указан после вычета резерва. Минус показывает, сколько не хватает. Выбери вариант для подробностей.</p>
    <div className="compare-scroll" tabIndex={0} role="region" aria-label="Стоимость по городам и уровням">
      <table>
        <thead><tr>{['Город и уровень', 'Стоимость', 'Остаток', 'Резерв', 'Жильё', 'Билеты туда и обратно'].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(({ index, city, option, left }) => {
          const picked = index === selected && option.tier === choice
          return <tr key={city + option.tier} data-selected={picked || undefined}>
            <th scope="row"><button disabled={busy} aria-pressed={picked} onClick={() => onSelect(index, option.tier)}>
              {city}<span>{tiers[option.tier]} ↘</span>
            </button></th>
            <td><b>{money(option.total)}</b></td><td className={left < 0 ? 'deficit' : ''}>{money(left)}</td>
            <td>{money(option.reserve)}</td><td>{money(option.breakdown.accommodation)}</td><td>{money(option.breakdown.flights)}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}

function Estimate({ option, data, onApply, busy, highlighted }) {
  const { breakdown, reserve, total, days } = option
  const nights = days.length - 1
  const people = data.travelers_count
  const fits = Number(option.shortfall) === 0
  const remaining = balanceAfterReserve(data.budget_limit, option)
  return <article className="estimate" data-picked={highlighted || undefined} tabIndex={-1}>
    <div className="estimate-title">
      <div><h3>{tiers[option.tier]}</h3><strong>≈ {money(total)}</strong></div>
      {fits && <span><Check size={17} /> В бюджете</span>}
    </div>
    <div className="cost-strip" aria-hidden="true">
      {Object.entries(breakdown).map(([key, amount]) => <i key={key} className={key} style={{ flexGrow: Number(amount) }} />)}
    </div>
    <dl>{Object.entries(breakdown).map(([key, amount]) => <div key={key}>
      <dt><i className={key} />{labels[key]}</dt><dd>{money(amount)}</dd>
    </div>)}</dl>
    <p>Резерв 10% · {money(reserve)}</p>
    <p className={fits ? 'balance' : 'shortfall'}>{fits ? 'Останется сверх резерва' : 'Не хватает с учётом резерва'} <b>{money(Math.abs(remaining))}</b></p>
    <details>
      <summary>Как посчитали</summary>
      <p>Учебная модель Triply. Цены не обновляются с сайтов бронирования. Сезонность, пересадки и наличие мест не учитываются.</p>
      <p>Билеты · (1 800 ₽ + 3 ₽ × {option.distance_km} км по прямой) × 2 направления × {people} чел. Это условная формула для планирования.</p>
      <p>Жильё · {money(option.room_night)} за номер × {Math.ceil(people / 2)} ном. × {nights} ноч.</p>
      <p>Еда и городской транспорт · {money(option.daily_food)} и {money(option.daily_transit)} в день × {days.length} дн. × {people} чел.</p>
      <p>{option.average_rates ? 'Средние ставки по городам справочника Triply. Стоимость посещений не включена.' : 'Ставки из справочника Triply для города ' + data.destination_name + '. Стоимость посещений берём из списка мест на всю группу.'} Для жилья, еды и транспорта коэффициенты составляют 1, 1,35 и 1,8.</p>
    </details>
    {fits && <details>
      <summary>План по дням</summary>
      {days.map(day => <p key={day.day_number}><b>День {day.day_number}</b> · {day.places.map(place => place.name).join(' → ') || 'Свободный день'}</p>)}
    </details>}
    <div className="estimate-actions">
      {fits && <button className="button button--primary" disabled={busy} onClick={onApply}>Создать поездку</button>}
    </div>
  </article>
}

export default function Recommendations() {
  const navigate = useNavigate()
  const heading = useRef(null)
  const [cities, setCities] = useState([])
  const { state } = useLocation()
  const [form, setForm] = useState(() => ({ ...initial, destination_name: state?.destination || '' }))
  const [results, setResults] = useState([])
  const [selected, setSelected] = useState(0)
  const [choice, setChoice] = useState('')
  const estimates = useRef(null)

  function viewOption(index, tier) {
    setSelected(index)
    setChoice(tier)
    setError('')
    requestAnimationFrame(() => {
      const card = estimates.current?.querySelector('[data-picked]')
      card?.focus({ preventScroll: true })
      card?.scrollIntoView({ block: 'center' })
    })
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function loadCities() {
    setLoading(true)
    setError('')
    try { setCities(await api('/recommendations/cities')) }
    catch (failure) { setError(failure.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { loadCities() }, [])
  useEffect(() => {
    if (!results.length) return
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }, [results])

  function change(key, value) {
    const next = { ...form, [key]: value }
    if (key === 'start_date' && next.end_date < value) next.end_date = ''
    setForm(next)
    setResults([])
    setError('')
  }

  const origin = form.origin.trim()
  const destination = form.destination_name.trim()
  const destinations = cities.filter(city => city.toLowerCase() !== origin.toLowerCase())
  const duration = form.start_date && form.end_date ? (Date.parse(form.end_date) - Date.parse(form.start_date)) / 86400000 + 1 : 0
  const current = results[selected]
  async function calculate(event) {
    event.preventDefault()
    if (busy) return
    if (!origin) return setError('Укажи город отправления.')
    if (origin.toLowerCase() === destination.toLowerCase()) return setError('Укажи разные города отправления и назначения.')
    if (!destination && !destinations.length) return setError('Введи город назначения или повтори загрузку направлений.')
    if (duration < 1 || duration > 60) return setError('Выбери от 1 до 60 дней включительно.')
    setBusy(true)
    setError('')
    setResults([])
    try {
      const targets = destination ? [destination] : destinations
      const plans = (await Promise.all(targets.map(async city => {
        const data = { ...form, origin, destination_name: city }
        try {
          const packages = await api('/recommendations', { method: 'POST', body: JSON.stringify(data) })
          return { data, packages }
        } catch (failure) {
          if (!destination && failure.code === 'same_city') return null
          throw failure
        }
      }))).filter(Boolean)
      plans.sort((a, b) => Number(a.packages[0].total) - Number(b.packages[0].total))
      setSelected(0)
      setChoice('')
      setResults(plans)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  async function apply(tier) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const trip = await api('/recommendations/apply', {
        method: 'POST', body: JSON.stringify({ ...current.data, tier }),
      })
      navigate(`/trips/${trip.id}`)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <div className="app-shell"><Header />
    <main className="page-wrap planner">
      <Link to="/" className="planner-back"><ArrowLeft size={18} /> Мои поездки</Link>
      <div className="planner-sheet">
        <aside className="postcard">
          <h1>Куда поедем?</h1>
          <p>Укажи бюджет на всех. Сравним направления и оценим расходы на дорогу, жильё и отдых.</p>
          <div className="postcard-art">
            {cities.includes(destination) && <TripCover trip={form} />}
          </div>
          <div className="ticket"><strong>{form.origin} → {form.destination_name || 'Любой город'}</strong>
            <span>{duration > 0 ? `Дней: ${duration} · Ночей: ${duration - 1}` : 'Выбери даты'} · Гостей: {form.travelers_count}</span>
            {Number(form.budget_limit) > 0 && <span>{money(form.budget_limit / form.travelers_count)} на человека</span>}
          </div>
        </aside>
        <form onSubmit={calculate}>
          <fieldset disabled={busy || loading}>
            <label className="wide">Бюджет на всех, ₽
              <input type="number" min="1" max="9999999999.99" step="0.01" value={form.budget_limit} required placeholder="Например, 150 000" onChange={e => change('budget_limit', e.target.value)} />
            </label>
            <CityInput label="Откуда" field="origin" value={form.origin} cities={cities} change={change} />
            <CityInput label="Куда" field="destination_name" value={form.destination_name} cities={cities} change={change} />
            <small className="wide city-help">Введи свой город или оставь «Куда» пустым, чтобы сравнить направления из подборки.</small>
            <label>Туда<input type="date" required value={form.start_date} onInput={e => change('start_date', e.currentTarget.value)} /></label>
            <label>Обратно<input type="date" min={form.start_date} required value={form.end_date} onInput={e => change('end_date', e.currentTarget.value)} /></label>
            <div className="wide party">Путешественники
              <div><button type="button" aria-label="Уменьшить число гостей" disabled={form.travelers_count <= 1} onClick={() => change('travelers_count', form.travelers_count - 1)}><Minus size={18} /></button>
              <output>{form.travelers_count}</output>
              <button type="button" aria-label="Увеличить число гостей" disabled={form.travelers_count >= 20} onClick={() => change('travelers_count', form.travelers_count + 1)}><Plus size={18} /></button></div>
            </div>
            <div className="wide">Что интересно?
              <div className="interest-list">{Object.entries(interests).map(([id, [label, Icon]]) => {
                const active = form.interests.includes(id)
                return <button type="button" key={id} aria-pressed={active} onClick={() => change('interests', active ? form.interests.filter(item => item !== id) : [...form.interests, id])}><Icon size={18} />{label}</button>
              })}</div>
            </div>
            <button className="wide button button--primary">{busy ? 'Считаем…' : destination ? 'Сравнить варианты' : 'Подобрать направления'} <ArrowUpRight size={20} /></button>
          </fieldset>
          {loading && <p role="status">Загружаем направления…</p>}
          {!loading && !cities.length && <button type="button" className="button button--secondary" onClick={loadCities}>Повторить загрузку</button>}
          {error && !current && <p role="alert">{error}</p>}
        </form>
      </div>
      {current && <section className="planner-results">
        <h2 ref={heading} tabIndex={-1}>Варианты на {money(form.budget_limit)}</h2>
        <p>Примерные расходы на всю группу. На непредвиденные траты оставляем 10% бюджета.</p>
        <Comparison results={results} busy={busy} selected={selected} choice={choice} onSelect={viewOption} />
        <h3>{current.data.origin} → {current.data.destination_name}</h3>
        <BookingLinks booking={current.packages[0].booking} />
        {current.packages[0].average_rates && <p className="rate-note">Для этого города пока нет местных цен. Жильё, питание и транспорт оценили по средним ставкам восьми городов России. Входные билеты не учтены. Места можно добавить на карте после создания поездки.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="estimate-grid" ref={estimates}>
          {current.packages.map(option => (
            <Estimate key={current.data.destination_name + option.tier} option={option}
              data={current.data} highlighted={option.tier === choice} busy={busy} onApply={() => apply(option.tier)} />
          ))}
        </div>
      </section>}
    </main>
  </div>
}
