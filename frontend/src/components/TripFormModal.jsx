import { useState } from 'react'
import { X } from 'lucide-react'

const initial = { title: '', destination_name: '', description: '', start_date: '', end_date: '', travelers_count: 1, budget_limit: '', flight_offer_url: '', hotel_offer_url: '' }

export default function TripFormModal({ onClose, onCreate, initialTrip = null }) {
  const [form, setForm] = useState(() => initialTrip ? { title: initialTrip.title || '', destination_name: initialTrip.destination_name || '', description: initialTrip.description || '', start_date: initialTrip.start_date || '', end_date: initialTrip.end_date || '', travelers_count: initialTrip.travelers_count || 1, budget_limit: initialTrip.budget_limit ?? '', flight_offer_url: initialTrip.flight_offer_url ?? '', hotel_offer_url: initialTrip.hotel_offer_url ?? '' } : initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (key, value) => setForm((old) => ({ ...old, [key]: value }))

  async function submit(event) {
    event.preventDefault(); setError('')
    if (form.end_date < form.start_date) return setError('Дата окончания не может быть раньше даты начала.')
    if ((new Date(`${form.end_date}T00:00:00`) - new Date(`${form.start_date}T00:00:00`)) / 86400000 >= 60) return setError('Поездка не может длиться 60 дней или больше.')
    setBusy(true)
    try { await onCreate({ ...form, travelers_count: Number(form.travelers_count), budget_limit: form.budget_limit === '' ? null : form.budget_limit, flight_offer_url: form.flight_offer_url.trim() || null, hotel_offer_url: form.hotel_offer_url.trim() || null }) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="trip-form-title">
      <button className="modal-close icon-button" onClick={onClose} aria-label="Закрыть"><X /></button>
      <p className="eyebrow eyebrow--dark">A NEW JOURNEY</p><h2 id="trip-form-title" className="modal-title">Куда отправимся?</h2>
      <p className="muted">Соберём основу путешествия. Маршрут и места можно добавить позже.</p>
      <form className="form-grid" onSubmit={submit}>
        <label className="field field--wide">Название поездки<input required maxLength="120" value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Например, Лето у озера Комо" /></label>
        <label className="field field--wide">Страна, регион или город<input required maxLength="200" value={form.destination_name} onChange={(e) => update('destination_name', e.target.value)} placeholder="Город, регион или страна" /></label>
        <label className="field field--wide">Короткое описание<textarea rows="2" value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Что хочется увидеть?" /></label>
        <label className="field">Начало поездки<input type="date" required value={form.start_date} onChange={(e) => update('start_date', e.target.value)} /></label>
        <label className="field">Окончание<input type="date" required value={form.end_date} onChange={(e) => update('end_date', e.target.value)} /></label>
        <label className="field">Путешественники<input type="number" min="1" max="20" required value={form.travelers_count} onChange={(e) => update('travelers_count', e.target.value)} /></label>
        <label className="field">Бюджет (необязательно)<input type="number" min="0" step="0.01" value={form.budget_limit} onChange={(e) => update('budget_limit', e.target.value)} placeholder="Например, 1500" /></label>
        <label className="field">Ссылка на билеты<input type="url" maxLength={2083} value={form.flight_offer_url} onChange={(e) => update('flight_offer_url', e.target.value)} /></label>
        <label className="field">Ссылка на жильё<input type="url" maxLength={2083} value={form.hotel_offer_url} onChange={(e) => update('hotel_offer_url', e.target.value)} /></label>
        {error && <p className="form-error field--wide">{error}</p>}
        <div className="form-actions field--wide"><button type="button" className="button button--ghost" onClick={onClose}>Отмена</button><button className="button button--light" disabled={busy}>{busy ? 'Сохраняем…' : initialTrip ? 'Сохранить изменения ↗' : 'Создать поездку ↗'}</button></div>
      </form>
    </section>
  </div>
}
