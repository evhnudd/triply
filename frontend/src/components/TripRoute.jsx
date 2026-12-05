import { useState } from 'react'
import { api } from '../lib/api'

const modes = { walk: 'Пешком', transit: 'Общественный транспорт', taxi: 'Такси' }
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 })
const km = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })

export default function TripRoute({ trip, onRoute, onSelectLeg, selectedLeg, children }) {
  const [day, setDay] = useState('')
  const [start, setStart] = useState('')
  const [finish, setFinish] = useState('')
  const [mode, setMode] = useState('walk')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const placesById = new Map(trip.places.map((place) => [place.id, place]))
  const dayPlaces = trip.days.find((item) => item.id === Number(day))?.activities.map((item) => item.place_id)
  const places = day ? [...new Set(dayPlaces || [])].map((id) => placesById.get(id)).filter(Boolean) : trip.places
  const startId = places.some((place) => place.id === Number(start)) ? Number(start) : places[0]?.id
  const finishId = places.some((place) => place.id === Number(finish) && place.id !== startId) ? Number(finish) : null

  function update(setter, value) {
    setter(value)
    setError('')
    setResult(null)
    onRoute(null)
  }

  async function route(event) {
    event.preventDefault()
    const ids = finishId ? [startId, finishId] : [startId, ...places.map((place) => place.id).filter((id) => id !== startId)]
    if (ids.length > 25) { setError('Выбери один день или конечную точку. За раз можно построить маршрут до 25 точек.'); return }
    setPending(true)
    setResult(null)
    onRoute(null)
    setError('')
    try {
      const response = await api(`/trips/${trip.id}/route`, {
        method: 'POST', body: JSON.stringify({ place_ids: ids, mode, optimize: !finishId }),
      })
      setResult(response)
      onRoute(response)
    } catch (e) { setError(e.message) }
    finally { setPending(false) }
  }

  const total = result?.legs.reduce((value, leg) => {
    const travel = leg.options.find((item) => item.mode === mode)
    return { minutes: value.minutes + travel.minutes, cost: value.cost + travel.cost_rub }
  }, { minutes: 0, cost: 0 })

  return <section className="trip-panel route-panel">
    <div><h2>Построить маршрут</h2><p>Выбери начальную точку и способ передвижения. Для поездки между двумя местами укажи конечную точку.</p></div>
    <form onSubmit={route}>
      <fieldset className="route-fields" disabled={pending}>
        <label className="field">Точки<select value={day} onChange={(e) => update(setDay, e.target.value)}><option value="">Все места поездки</option>{trip.days.map((item) => <option value={item.id} key={item.id}>День {item.day_number}</option>)}</select></label>
        <label className="field">Старт<select value={startId || ''} onChange={(e) => update(setStart, e.target.value)}>{places.map((place) => <option value={place.id} key={place.id}>{place.name}</option>)}</select></label>
        <label className="field">Финиш<select value={finishId ?? ''} onChange={(e) => update(setFinish, e.target.value)}><option value="">Обойти все точки</option>{places.filter((place) => place.id !== startId).map((place) => <option value={place.id} key={place.id}>{place.name}</option>)}</select></label>
        <label className="field">Маршрут на карте<select value={mode} onChange={(e) => update(setMode, e.target.value)}><option value="walk">Пешком</option><option value="taxi">На машине / такси</option></select></label>
        <button className="button button--primary" disabled={places.length < 2}>{pending ? 'Строим маршрут…' : 'Построить маршрут'}</button>
      </fieldset>
    </form>
    {places.length < 2 && <p>Для маршрута нужны хотя бы два места.</p>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <div className="route-map">{children}</div>
    {result && <div className="route-results" aria-live="polite">
      <div className="route-summary">
        <h3>{modes[mode]} <span>· {total.minutes} мин · {mode === 'taxi' ? '≈ ' : ''}{rubles.format(total.cost)}</span></h3>
        <p>{result.geometry_estimated ? 'Дорожный сервис недоступен. Линия и время приблизительные. ' : 'Линия построена по OpenStreetMap. '}
          {result.optimized_by === 'time' ? 'Порядок точек рассчитан по времени в пути. ' : result.optimized_by === 'distance' ? 'Порядок рассчитан по расстоянию между точками. ' : ''}
          {result.approximate_order ? 'Для длинного маршрута использован поиск ближайшей следующей точки. ' : ''}
          Цены такси и общественного транспорта ориентировочные, за всех путешественников. Наличие транспорта и расписание проверь в Картах.</p>
      </div>
      <ol className="route-legs">
        {result.legs.map((leg, index) => <li key={index} className={selectedLeg === index ? 'is-selected' : ''}>
          <div className="route-leg-heading"><h4>{placesById.get(result.order[index])?.name} → {placesById.get(result.order[index + 1])?.name}</h4>
            <button type="button" className="text-action" onClick={() => onSelectLeg(index)}>На карте</button></div>
          <dl>{leg.options.map((item) => <div key={item.mode}><dt>{modes[item.mode]}</dt>
            <dd>{item.estimated ? '≈ ' : ''}{km.format(item.distance_km)} км · {item.minutes} мин · {item.cost_rub ? '≈ ' : ''}{rubles.format(item.cost_rub)}</dd>
          </div>)}</dl>
          <a className="text-action" href={leg.transit_url} target="_blank" rel="noopener noreferrer">Транспорт и расписание в Яндекс Картах</a>
        </li>)}
      </ol>
    </div>}
  </section>
}
