import TripCover from '../components/TripCover'
import BookingLinks from '../components/BookingLinks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { ArrowLeft, CalendarDays, Check, Clock3, GripVertical, MapPin, Plus, RefreshCw, Search, Trash2, Users, X } from 'lucide-react'
import { api, writeTrip } from '../lib/api'
import { categoryLabel, formatDateRange } from '../lib/format'
import Header from '../components/Header'
import TripFormModal from '../components/TripFormModal'
import ActivityDialog from '../components/ActivityDialog'
import TripBudget from '../components/TripBudget'
import TripRoute from '../components/TripRoute'
import TripMembers, { roles } from '../components/TripMembers'

const dayColors = ['#176253', '#ae4a24', '#345aa0', '#834188', '#866121', '#226677']
const dayColor = number => number ? dayColors[(number - 1) % dayColors.length] : '#59636a'
const markerIcon = number => L.divIcon({
  className: 'day-marker',
  html: '<b style="background:' + dayColor(number) + '">' + (Number(number) || '•') + '</b>',
  iconSize: [32, 36], iconAnchor: [16, 34],
})
const categoryOptions = ['sight', 'food', 'accommodation', 'transport', 'shopping', 'nature', 'entertainment', 'other']

function MapClick({ onPick }) { useMapEvents({ click: (event) => onPick(event.latlng) }); return null }
function FitMap({ center, features }) {
  const map = useMap()
  const previousGeometry = useRef(null)
  useEffect(() => {
    const geometry = JSON.stringify([center, features.map((feature) => feature.geometry.coordinates)])
    if (previousGeometry.current === geometry) return
    previousGeometry.current = geometry
    if (features.length) {
      const bounds = L.latLngBounds(features.map((f) => [f.geometry.coordinates[1], f.geometry.coordinates[0]]))
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 13, animate: false })
    } else if (center) map.setView([center[1], center[0]], 11, { animate: false })
  }, [map, center, features])
  return null
}

function RouteView({ points }) {
  const map = useMap()
  useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15, animate: false })
  }, [map, points])
  return null
}

function SectionStatus({ error, retry, children }) {
  return <section className="trip-panel section-status">
    {error ? <><p role="alert">{error}</p><button className="button button--primary" onClick={retry}>Повторить</button></> : <p role="status">{children}</p>}
  </section>
}

export default function TripDetail() {
  const { tripId } = useParams()
  return <TripWorkspace key={tripId} tripId={tripId} />
}

function TripWorkspace({ tripId }) {
  const navigate = useNavigate()
  const [trip, setTrip] = useState(null)
  const [geo, setGeo] = useState(null)
  const [route, setRoute] = useState(null)
  const [selectedLeg, setSelectedLeg] = useState(null)
  const mapCanvas = useRef(null)
  const [members, setMembers] = useState(null)
  const [sectionError, setSectionError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [budget, setBudget] = useState(null)
  const loadVersion = useRef(0)
  const mapDraftVersion = useRef(0)
  const path = `/trips/${tripId}`
  const editable = trip && trip.my_role !== 'viewer'
  const [tab, setTab] = useState('itinerary')
  const tabRef = useRef(tab)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const searchController = useRef(null)
  const searchTimer = useRef(null)
  const dragged = useRef(null)
  const [dropTarget, setDropTarget] = useState('')
  const [mapDay, setMapDay] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [activeDay, setActiveDay] = useState(null)
  const [visibleDayCount, setVisibleDayCount] = useState(5)
  const [activityDraft, setActivityDraft] = useState(null)
  const [notice, setNotice] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const lastVersion = useRef(null)
  const [placeDraft, setPlaceDraft] = useState(null)
  const [placeName, setPlaceName] = useState('')
  const [placeCategory, setPlaceCategory] = useState('sight')
  const [busy, setBusy] = useState(false)
  const [editTrip, setEditTrip] = useState(null)
  const [confirmDialog, setConfirmDialog] = useState(null)

  const load = useCallback(async () => {
    const version = ++loadVersion.current
    const activeTab = tabRef.current
    try {
      const detail = await api(path)
      if (version !== loadVersion.current) return
      if (lastVersion.current !== null && lastVersion.current !== detail.plan_version) {
        setNotice('План обновлён')
        setRoute(null)
        setSelectedLeg(null)
        dragged.current = null
        setDropTarget('')
      }
      lastVersion.current = detail.plan_version
      setMapDay(id => detail.days.some(day => day.id === Number(id)) ? id : '')
      setTrip(detail)
      setLoadError('')
      setLoading(false)
      setActiveDay((previous) => detail.days.some((day) => day.id === previous) ? previous : detail.days[0]?.id ?? null)
    } catch (e) {
      if (version !== loadVersion.current) return
      if ([401, 403, 404].includes(e.status)) setTrip(null)
      setLoadError(e.message)
      setLoading(false)
      return
    }

    try {
      if (activeTab === 'map') {
        const mapData = await api(path + '/map')
        if (version === loadVersion.current) setGeo(mapData)
      } else if (activeTab === 'members') {
        const membership = await api(path + '/members')
        if (version === loadVersion.current) setMembers(membership)
      } else if (activeTab === 'budget') {
        const [membership, summary, expenses] = await Promise.all([
          api(path + '/members'), api(path + '/budget/summary'), api(path + '/budget/expenses'),
        ])
        if (version === loadVersion.current) {
          setMembers(membership)
          setBudget({ summary, expenses })
        }
      }
      if (version === loadVersion.current) { setSectionError(''); return true }
    } catch (e) {
      if (version === loadVersion.current) setSectionError(e.message)
    }
  }, [path])
  useEffect(() => {
    tabRef.current = tab
    if (tab !== 'map') { setRoute(null); setMapDay(''); setSelectedLeg(null) }
    setSectionError('')
    load()
    const refreshVisible = () => { if (!document.hidden) load() }
    const timer = window.setInterval(refreshVisible, 15000)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      ++loadVersion.current
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [load, tab])

  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => setNotice(''), 5500)
    return () => clearTimeout(timeout)
  }, [notice])

  async function refreshPlan() {
    setRefreshing(true)
    setNotice('')
    const before = lastVersion.current
    if (await load() && before === lastVersion.current) setNotice('Данные актуальны')
    setRefreshing(false)
  }

  async function writePlan(suffix, method, data, version = trip.plan_version) {
    try {
      return await writeTrip(path + suffix, method, data, version)
    } catch (failure) {
      if (failure.code === 'version_conflict') await load()
      throw failure
    }
  }

  async function changePlan(suffix, method, data) {
    if (busy || !editable) return
    setBusy(true)
    setError('')
    try {
      await writePlan(suffix, method, data)
      await load()
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  const features = useMemo(() => (geo?.features || []).filter(feature =>
    !mapDay || feature.properties.day_id === Number(mapDay)
  ), [geo, mapDay])
  const center = geo?.center
  const routes = useMemo(() => features.reduce((days, feature) => {
    if (feature.properties.day_id != null) {
      const [lng, lat] = feature.geometry.coordinates
      const points = days[feature.properties.day_id] ||= []
      points.push([lat, lng])
    }
    return days
  }, {}), [features])

  const routeLine = useMemo(() => route?.geometry.map(([lng, lat]) => [lat, lng]) || [], [route])
  const routeFocus = useMemo(() => {
    if (selectedLeg == null || !route || !trip) return routeLine
    return route.order.slice(selectedLeg, selectedLeg + 2).flatMap((id) => {
      const place = trip.places.find((item) => item.id === id)
      return place ? [[Number(place.lat), Number(place.lng)]] : []
    })
  }, [route, routeLine, selectedLeg, trip?.places])

  function showLeg(index) {
    setSelectedLeg(index)
    mapCanvas.current?.scrollIntoView({ block: 'center' })
  }

  const searchPlaces = useCallback(async (event) => {
    event?.preventDefault()
    clearTimeout(searchTimer.current)
    if (query.trim().length < 3) return
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setSearched(false)
    setError('')
    setResults([])
    setSearching(true)
    const params = new URLSearchParams({ q: query.trim(), limit: '7' })
    if (center) {
      params.set('lng', center[0])
      params.set('lat', center[1])
    }
    try {
      const items = await api('/geo/search?' + params, { signal: controller.signal })
      if (!controller.signal.aborted) {
        setResults(items)
        setSearched(true)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message)
    } finally {
      if (!controller.signal.aborted) setSearching(false)
    }
  }, [query, center?.[0], center?.[1]])

  useEffect(() => {
    setSearching(false)
    if (editable && tab === 'map' && query.trim().length >= 3) {
      searchTimer.current = setTimeout(searchPlaces, 400)
    }
    return () => {
      clearTimeout(searchTimer.current)
      searchController.current?.abort()
    }
  }, [editable, tab, query, searchPlaces])

  async function savePlace(candidate) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await writePlan('/places', 'POST', {
        name: candidate.name, address: candidate.address, lat: candidate.lat, lng: candidate.lng,
        category: candidate.category || 'other', source: candidate.source || 'manual', external_id: candidate.external_id || null,
      })
      if (candidate.id === mapDraftVersion.current) {
        ++mapDraftVersion.current
        setPlaceDraft(null)
      }
      setMapDay('')
      setRoute(null)
      setResults([])
      setQuery('')
      setSearched(false)
      await load()
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function pickMapPoint(latlng) {
    if (!editable || busy) return
    setError('')
    const draftId = ++mapDraftVersion.current
    latlng = latlng.wrap()
    setPlaceDraft({ id: draftId, lat: latlng.lat, lng: latlng.lng, address: '', category: 'other', source: 'manual', external_id: null })
    setPlaceName('Новое место')
    setPlaceCategory('other')
    setTab('map')
    try {
      const found = await api(`/geo/reverse?lat=${latlng.lat}&lng=${latlng.lng}`)
      if (draftId !== mapDraftVersion.current) return
      const first = found?.[0]
      setPlaceDraft((current) => current?.id === draftId ? { ...current, address: first?.address || '', category: first?.category || 'other', source: first?.source || 'manual', external_id: first?.external_id || null } : current)
      if (first?.name) setPlaceName((current) => current === 'Новое место' ? first.name : current)

    } catch {
      // A point can still be saved manually when address lookup fails.
    }
  }

  function moveDraftPoint(event) {
    const id = ++mapDraftVersion.current
    const { lat, lng } = event.target.getLatLng().wrap()
    setPlaceDraft((current) => current ? { ...current, id, lat, lng, address: '', source: 'manual', external_id: null } : current)
  }

  function askConfirm(message, onConfirm) { setConfirmDialog({ message, onConfirm }) }

  async function addPlaceFromMap(event) {
    event.preventDefault()
    if (!placeDraft || !placeName.trim()) return
    await savePlace({ ...placeDraft, name: placeName.trim(), category: placeCategory })
  }

  function openActivity(activity = null, place = null) {
    setError('')
    setActivityDraft({ activity, place, dayId: Number(mapDay) || day?.id, version: trip.plan_version })
  }

  async function saveActivity(fields) {
    const id = activityDraft.activity?.id
    setBusy(true)
    try {
      await writePlan(id ? '/activities/' + id : '/activities', id ? 'PATCH' : 'POST', fields)
      setActivityDraft(null)
      if (fields.day_id) {
        setActiveDay(fields.day_id)
        if (!visibleDays.some(d => d.id === fields.day_id)) setVisibleDayCount(trip.days.length)
      }
      if (tab === 'map') setTab('itinerary')
      else await load()
    } finally { setBusy(false) }
  }

  function activityInfo(activity) {
    const place = trip.places.find(p => p.id === activity.place_id)
    return <div className="activity-main">
      {activity.start_time && <span className="activity-time"><Clock3 size={13} />{activity.start_time.slice(0, 5)}</span>}
      <h3>{activity.title}</h3>
      {(place || activity.estimated_cost != null) && <p className="activity-meta">
        {place && <span><MapPin size={14} /> {place.name}</span>}
        {activity.estimated_cost != null && <span>≈ {Number(activity.estimated_cost).toLocaleString('ru-RU')} ₽</span>}
      </p>}
      {activity.note && <p>{activity.note}</p>}
      {editable && <button className="text-action" disabled={busy} onClick={() => openActivity(activity)}>Изменить</button>}
    </div>
  }

  function planPlace(place) {
    return editable && place && <button type="button" className="text-action plan-place" disabled={busy}
      onClick={() => openActivity(null, place)}>Добавить в план</button>
  }

  function dropZone(type, id) {
    if (!editable || busy) return {}
    const target = type + '-' + id
    return {
      'data-over': dropTarget === target || undefined,
      onDragOver(event) {
        if (!dragged.current) return
        event.preventDefault()
        setDropTarget(target)
      },
      onDragLeave(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget('')
      },
      onDrop(event) {
        event.preventDefault()
        const source = dragged.current
        dragged.current = null
        setDropTarget('')
        if (!source) return
        if (type === 'day') {
          if (source.day_id !== id) moveActivity(source, id)
          return
        }
        const from = day.activities.findIndex(item => item.id === source.id)
        const to = day.activities.findIndex(item => item.id === id)
        if (from >= 0 && to >= 0 && from !== to) reorderActivity(from, to - from)
      },
    }
  }

  async function reorderActivity(index, offset) {
    if (busy || !editable) return
    setError('')
    const ids = day.activities.map((activity) => activity.id)
    const target = index + offset
    const [id] = ids.splice(index, 1)
    ids.splice(target, 0, id)
    await changePlan('/days/' + day.id + '/order', 'PUT', { activity_ids: ids })
  }

  function moveActivity(activity, destination) {
    return changePlan('/activities/' + activity.id, 'PATCH', { day_id: Number(destination) || null })
  }

  function dayPicker(activity) {
    return <select aria-label={`День активности: ${activity.title}`} value={activity.day_id ?? ''}
      onChange={(event) => moveActivity(activity, event.target.value)} disabled={busy}>
      <option value="">Без дня</option>
      {trip.days.map((item) => <option value={item.id} key={item.id}>{item.title || `День ${item.day_number}`}</option>)}
    </select>
  }

  function toggleActivity(activity) {
    return changePlan('/activities/' + activity.id, 'PATCH', { is_done: !activity.is_done })
  }

  function deleteActivity(activityId) {
    askConfirm('Удалить эту активность?', () => changePlan('/activities/' + activityId, 'DELETE'))
  }

  async function updateTrip(data) {
    await writePlan('', 'PATCH', data, editTrip.plan_version)
    setEditTrip(null)
    await load()
  }

  function deleteTrip() {
    askConfirm('Удалить поездку целиком? Все её дни, места и активности будут удалены.', async () => {
      try { await writePlan('', 'DELETE'); navigate('/', { replace: true }) }
      catch (e) { setError(e.message) }
    })
  }

  function deletePlace(placeId) {
    askConfirm('Удалить место с карты?', () => changePlan('/places/' + placeId, 'DELETE'))
  }

  if (loading) return <div className="app-shell"><Header /><div className="page-loader"><span className="loader" />Открываем путешествие</div></div>
  if (loadError && !trip) return <div className="app-shell"><Header /><main className="page-wrap error-page"><h1>Не удалось открыть поездку</h1><p role="alert">{loadError}</p><button className="button button--primary" onClick={load}>Повторить</button> <Link to="/" className="button button--light">Вернуться к поездкам</Link></main></div>
  if (!trip) return null

  const day = trip.days.find((item) => item.id === activeDay) || trip.days[0]
  const visibleDays = trip.days.slice(0, visibleDayCount)
  return <div className="app-shell">
    <Header />
    <main className="trip-detail page-wrap">
      <Link to="/" className="back-link"><ArrowLeft size={15} /> Все путешествия</Link>
      <section className="trip-hero">
        <TripCover trip={trip} />
        <div className="trip-hero__content"><p className="eyebrow">{trip.destination_name}</p><h1>{trip.title}</h1>{trip.origin && <p>{trip.origin} → {trip.destination_name}</p>}{trip.description && trip.description !== 'Город отправления — ' + trip.origin && <p>{trip.description}</p>}<div className="trip-hero__meta"><span><CalendarDays size={15} />{formatDateRange(trip.start_date, trip.end_date)}</span><span><Users size={15} />Путешественники: {trip.travelers_count}</span><span>Дней: {trip.days_count || trip.days.length}</span>{trip.my_role === 'owner' && <div className="trip-hero__actions"><button className="trip-edit" onClick={() => setEditTrip(trip)}>Изменить поездку</button><button className="trip-delete" onClick={deleteTrip}><Trash2 size={14} /> Удалить</button></div>}</div></div>
      </section>
      <BookingLinks trip={trip} booking={trip.booking} />
      {loadError && <SectionStatus error={loadError} retry={load} />}
      {error && <div className="inline-error" role="alert">{error}<button aria-label="Закрыть сообщение" onClick={() => setError('')}><X size={14} /></button></div>}
      <div className="detail-toolbar"><div className="detail-tabs"><button aria-pressed={tab === 'itinerary'} className={tab === 'itinerary' ? 'is-active' : ''} onClick={() => setTab('itinerary')}>План поездки</button><button aria-pressed={tab === 'map'} className={tab === 'map' ? 'is-active' : ''} onClick={() => { if (tab !== 'map') { setRoute(null); setSelectedLeg(null) }; setTab('map') }}>Карта и места</button>
        <button aria-pressed={tab === 'members'} className={tab === 'members' ? 'is-active' : ''} onClick={() => setTab('members')}>Участники</button>
        <button aria-pressed={tab === 'budget'} className={tab === 'budget' ? 'is-active' : ''} onClick={() => setTab('budget')}>Бюджет</button></div>
        <div className="plan-sync">
          <span className="eyebrow">{roles[trip.my_role]}</span>
          <button type="button" className="text-action" onClick={refreshPlan} disabled={refreshing || busy}>
            <RefreshCw size={16} />{refreshing ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </div>
      <div role="status" className="plan-notice">{notice}</div>

      {sectionError && <SectionStatus error={sectionError} retry={load} />}
      {tab === 'members' ? (members ? <TripMembers key={tripId} path={path} members={members} owner={trip.my_role === 'owner'} refresh={load} /> : !sectionError && <SectionStatus>Загружаем участников…</SectionStatus>)
        : tab === 'budget' ? (budget && members ? <TripBudget key={tripId} path={path + '/budget'} members={members} activities={[...trip.days.flatMap((day) => day.activities), ...trip.unassigned]} budget={budget} editable={editable} refresh={load} /> : !sectionError && <SectionStatus>Загружаем бюджет…</SectionStatus>)
        : tab === 'itinerary' ? <div className="itinerary-layout">
        <aside className="day-rail"><h2>По дням</h2>{visibleDays.map((item) => <button key={item.id} {...dropZone('day', item.id)} className={`day-choice ${activeDay === item.id ? 'is-active' : ''}`} aria-pressed={activeDay === item.id} onClick={() => { setActiveDay(item.id) }}><span className="day-choice__number">{String(item.day_number).padStart(2, '0')}</span><span><strong>{item.title || `День ${item.day_number}`}</strong><small>{new Date(`${item.day_date}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</small></span></button>)}{visibleDayCount < trip.days.length && <button className="day-add-more" onClick={() => { const next = trip.days[visibleDayCount]; setVisibleDayCount(trip.days.length); if (next) setActiveDay(next.id) }}><Plus size={15} /> Все дни</button>}</aside>
        <section className="day-content">{day ? <><div className="day-content__heading"><div><p className="eyebrow">{new Date(`${day.day_date}T00:00:00`).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h2>{day.title || `День ${day.day_number}`}</h2></div>{editable && <button className="button button--primary" disabled={busy} onClick={() => openActivity()}><Plus size={16} />Добавить активность</button>}</div>
          {day.activities.length ? <div className="activity-list">{day.activities.map((activity, index) => <article className={`activity-row ${activity.is_done ? 'activity-row--done' : ''}`} key={activity.id}
            {...dropZone('activity', activity.id)}
            draggable={editable && !busy}
            onDragStart={event => {
              dragged.current = activity
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', String(activity.id))
            }}
            onDragEnd={() => { dragged.current = null; setDropTarget('') }}>
            {editable && <span className="grip" title="Перетащи на другую активность или на день"><GripVertical size={18} /></span>}
            <button className="activity-check" onClick={() => toggleActivity(activity)} disabled={!editable || busy} aria-pressed={activity.is_done} aria-label="Отметить выполненным">{activity.is_done && <Check size={14} />}</button><span className="activity-index">{String(index + 1).padStart(2, '0')}</span>{activityInfo(activity)}{editable && <div className="activity-order">{dayPicker(activity)}
            <button type="button" className="icon-button" disabled={busy || index === 0} onClick={() => reorderActivity(index, -1)} aria-label="Поднять активность">↑</button>
            <button type="button" className="icon-button" disabled={busy || index === day.activities.length - 1} onClick={() => reorderActivity(index, 1)} aria-label="Опустить активность">↓</button>
            <button className="icon-button activity-delete" onClick={() => deleteActivity(activity.id)} aria-label="Удалить"><Trash2 size={16} /></button></div>}</article>)}</div> : <div className="day-empty"><h3>День пока свободен</h3></div>}
        </> : <div className="day-empty"><h3>Нет дней в маршруте</h3></div>}
          {trip.unassigned.length > 0 && <section className="trip-panel unassigned-activities">
            <h3>Без дня</h3>
            {trip.unassigned.map((activity) => <div className="trip-panel-row" key={activity.id}>
              {activityInfo(activity)}{editable && <>{dayPicker(activity)}
                <button className="icon-button" onClick={() => deleteActivity(activity.id)} aria-label={`Удалить: ${activity.title}`}><Trash2 size={16} /></button></>}
            </div>)}
          </section>}
        </section>
      </div> : <TripRoute key={trip.plan_version} trip={trip} onRoute={(value) => { setSelectedLeg(null); setRoute(value) }}
        day={mapDay} setDay={setMapDay} onSelectLeg={showLeg} selectedLeg={selectedLeg}>
      <div className="map-workspace">
        <aside className="map-sidebar"><div className="map-sidebar__head"><div><h2>Точки маршрута</h2></div><span className="place-count">{trip.places.length}</span></div>
          {editable && <><form className="place-search" onSubmit={searchPlaces}><Search size={17} /><input value={query} onChange={(e) => { setQuery(e.target.value); setSearched(false); setResults([]) }} aria-label="Найти место или адрес" placeholder="Найти место или адрес" minLength="3" /><button disabled={searching} aria-label="Искать">↵</button></form>
          {searching && <p className="map-hint" role="status">Ищем места…</p>}
          {searched && results.length === 0 && <p className="map-hint" role="status">Ничего не найдено. Попробуй добавить город к запросу.</p>}
          {results.length > 0 && <div className="search-results">{results.map((result, index) => <button key={`${result.external_id || result.name}-${index}`} onClick={() => savePlace(result)} disabled={busy}><MapPin size={16} /><span><strong>{result.name}</strong><small>{result.address || categoryLabel(result.category)}</small></span><Plus size={15} /></button>)}</div>}
          <p className="map-hint">Найди место через поиск или нажми прямо на карту, чтобы добавить точку.</p></>}
          <div className="place-list">{trip.places.map((place, index) => <article className="place-row" key={place.id}><span className="place-row__number">{String(index + 1).padStart(2, '0')}</span><div><strong>{place.name}</strong><small>{place.address || categoryLabel(place.category)}</small>{planPlace(place)}</div>{editable && <button className="icon-button" onClick={() => deletePlace(place.id)} aria-label="Удалить место"><Trash2 size={14} /></button>}</article>)}</div>
          {editable && placeDraft && <form className="place-draft" onSubmit={addPlaceFromMap}><button type="button" className="place-draft__close" onClick={() => { ++mapDraftVersion.current; setPlaceDraft(null) }}><X size={14} /></button><p className="eyebrow">Новая точка</p><label className="field">Название<input value={placeName} onChange={(e) => setPlaceName(e.target.value)} required /></label><label className="field">Категория<select value={placeCategory} onChange={(e) => setPlaceCategory(e.target.value)}>{categoryOptions.map((option) => <option value={option} key={option}>{categoryLabel(option)}</option>)}</select></label><button className="button button--light" disabled={busy}>Сохранить точку</button></form>}
        </aside>
        <div className="map-canvas" ref={mapCanvas}><MapContainer key={tripId} center={center ? [center[1], center[0]] : [46.0, 9.2]} zoom={center ? 11 : 5} scrollWheelZoom zoomAnimation={false} className="leaflet-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><MapClick onPick={pickMapPoint} />{route ? <RouteView points={routeFocus} /> : <FitMap center={center} features={features} />}{features.map((feature) => <Marker key={`${feature.properties.kind}-${feature.properties.activity_id || feature.properties.place_id}`} position={[feature.geometry.coordinates[1], feature.geometry.coordinates[0]]} icon={markerIcon(feature.properties.day_number)}><Popup>{feature.properties.day_number && <div>День {feature.properties.day_number}</div>}<strong>{feature.properties.title}</strong><br /><small>{feature.properties.place_name}</small>{planPlace(trip.places.find(p => p.id === feature.properties.place_id))}</Popup></Marker>)}{editable && placeDraft && <Marker position={[placeDraft.lat, placeDraft.lng]} icon={markerIcon(null)} draggable eventHandlers={{ dragend: moveDraftPoint }}><Popup>Новая точка · можно перетащить</Popup></Marker>}{route ? <Polyline positions={routeLine} pathOptions={{ color: '#126254', weight: 5, dashArray: route.geometry_estimated ? '7 8' : undefined }} /> : Object.entries(routes).map(([id, points]) => points.length > 1 && <Polyline key={id} positions={points} pathOptions={{ color: dayColor(trip.days.find(d => d.id === Number(id))?.day_number), weight: 3, opacity: .95, dashArray: '7 8' }} />)}</MapContainer><div className="map-overlay-label"><span className="live-dot" /> Цифра на метке — день поездки</div></div>
      </div></TripRoute>}
    </main>
    {activityDraft && editable && <ActivityDialog key={activityDraft.version} trip={trip} draft={activityDraft}
      onClose={latest => latest ? openActivity(latest) : setActivityDraft(null)} onSave={saveActivity} busy={busy} />}
    {editTrip && <TripFormModal initialTrip={editTrip} onClose={() => setEditTrip(null)} onCreate={updateTrip} />}
    {confirmDialog && <div className="modal-backdrop confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setConfirmDialog(null)}><section className="modal-panel confirm-panel" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title"><h2 id="confirm-title" className="modal-title">Подтверждение</h2><p className="muted confirm-message">{confirmDialog.message}</p><div className="form-actions"><button className="button button--ghost" onClick={() => setConfirmDialog(null)}>Отмена</button><button className="button button--danger" onClick={async () => { const action = confirmDialog.onConfirm; setConfirmDialog(null); await action() }}>Удалить</button></div></section></div>}
  </div>
}
