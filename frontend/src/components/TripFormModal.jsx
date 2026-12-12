import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

const initial = { origin: '', title: '', destination_name: '', description: '', start_date: '', end_date: '', travelers_count: 1, budget_limit: '' }

export default function TripFormModal({ onClose, onCreate, initialTrip = null }) {
  const [form, setForm] = useState(() => initialTrip ? { origin: initialTrip.origin || '', title: initialTrip.title || '', destination_name: initialTrip.destination_name || '', description: initialTrip.description === 'Город отправления — ' + initialTrip.origin ? '' : initialTrip.description || '', start_date: initialTrip.start_date || '', end_date: initialTrip.end_date || '', travelers_count: initialTrip.travelers_count || 1, budget_limit: initialTrip.budget_limit ?? '' } : initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  const update = (key, value) => setForm((old) => ({ ...old, [key]: value }))

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!form.title.trim() || !form.destination_name.trim()) return setError('Укажи название и направление поездки.')
    if (!form.start_date || !form.end_date) return setError('Укажи даты начала и окончания поездки.')
    if (form.end_date < form.start_date) return setError('Дата окончания не может быть раньше даты начала.')
    if ((new Date(`${form.end_date}T00:00:00Z`) - new Date(`${form.start_date}T00:00:00Z`)) / 86400000 >= 60) return setError('Поездка может длиться до 60 дней включительно.')
    setBusy(true)
    try { await onCreate({ ...form, origin: form.origin.trim() || null, title: form.title.trim(), destination_name: form.destination_name.trim(), travelers_count: Number(form.travelers_count), budget_limit: form.budget_limit === '' ? null : form.budget_limit }) }
    catch (e) {
      const field = e.details?.[0]?.loc?.at(-1)
      if (field === 'budget_limit') setError('Укажи бюджет от 0 до 9 999 999 999,99 ₽.')
      else setError(e.message)
    }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} className="modal-backdrop trip-form-dialog" aria-labelledby="trip-form-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}
    onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose() }}>
    <section className="modal-panel">
      <button type="button" className="modal-close icon-button" onClick={onClose} disabled={busy} aria-label="Закрыть"><X /></button>
      <h2 id="trip-form-title" className="modal-title">{initialTrip ? 'Изменить поездку' : 'Новая поездка'}</h2>
      <form className="form-grid" onSubmit={submit}>
        <label className="field field--wide">Название поездки<input required maxLength="120" value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Например, Лето у озера Комо" /></label>
        <label className="field">Откуда (необязательно)<input maxLength="100" value={form.origin} onChange={(e) => update('origin', e.target.value)} placeholder="Город отправления" /></label>
        <label className="field">Куда<input required maxLength="200" value={form.destination_name} onChange={(e) => update('destination_name', e.target.value)} placeholder="Город, регион или страна" /></label>
        <label className="field field--wide">Короткое описание<textarea rows="2" value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Что хочется увидеть?" /></label>
        <label className="field">Начало поездки<input type="date" required value={form.start_date} onInput={(e) => update('start_date', e.currentTarget.value)} /></label>
        <label className="field">Окончание<input type="date" required min={form.start_date || undefined} value={form.end_date} onInput={(e) => update('end_date', e.currentTarget.value)} /></label>
        <label className="field">Путешественники<input type="number" min="1" max="20" required value={form.travelers_count} onChange={(e) => update('travelers_count', e.target.value)} /></label>
        <label className="field">Бюджет, ₽ (необязательно)<input type="number" min="0" max="9999999999.99" step="0.01" value={form.budget_limit} onChange={(e) => update('budget_limit', e.target.value)} placeholder="Например, 1500" /></label>
        {error && <p className="form-error field--wide" role="alert">{error}</p>}
        <div className="form-actions field--wide"><button type="button" className="button button--ghost" disabled={busy} onClick={onClose}>Отмена</button><button className="button button--primary" disabled={busy}>{busy ? 'Сохраняем…' : initialTrip ? 'Сохранить изменения' : 'Создать поездку'}</button></div>
      </form>
    </section>
  </dialog>
}
