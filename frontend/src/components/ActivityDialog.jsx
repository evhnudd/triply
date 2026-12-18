import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { formatDateRange } from '../lib/format'

function initialFields(activity, dayId, place) {
  return {
    title: activity?.title ?? place?.name ?? '',
    day_id: activity ? activity.day_id ?? '' : dayId ?? '',
    place_id: activity?.place_id ?? place?.id ?? '',
    start_time: activity?.start_time?.slice(0, 5) ?? '',
    note: activity?.note ?? '',
    estimated_cost: activity?.estimated_cost ?? '',
  }
}

export default function ActivityDialog({ trip, draft, onSave, onClose, busy }) {
  const ref = useRef(null)
  const { activity, dayId, place, version } = draft
  const [values, setValues] = useState(() => initialFields(activity, dayId, place))
  const [error, setError] = useState('')
  const current = activity && [...trip.days.flatMap(d => d.activities), ...trip.unassigned].find(a => a.id === activity.id)
  const conflict = activity && version !== trip.plan_version && JSON.stringify(activity) !== JSON.stringify(current)
  const missingPlace = values.place_id && !trip.places.some(p => p.id === Number(values.place_id))
  const missingDay = values.day_id && !trip.days.some(d => d.id === Number(values.day_id))

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const field = key => ({ value: values[key], onChange: event => setValues({ ...values, [key]: event.target.value }) })
  async function submit(event) {
    event.preventDefault()
    if (busy || conflict || missingDay || missingPlace) return
    if (!values.title.trim()) return setError('Укажи название активности.')
    setError('')
    try {
      await onSave({
        title: values.title.trim(), day_id: Number(values.day_id) || null, place_id: Number(values.place_id) || null,
        start_time: values.start_time || null, note: values.note.trim() || null,
        estimated_cost: values.estimated_cost === '' ? null : values.estimated_cost,
      })
    } catch (failure) { setError(failure.message) }
  }

  return <dialog ref={ref} className="modal-backdrop trip-form-dialog" aria-labelledby="activity-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <section className="modal-panel">
      <button className="modal-close icon-button" disabled={busy} onClick={() => onClose()} aria-label="Закрыть"><X /></button>
      <h2 className="modal-title" id="activity-title">{activity ? 'Изменить активность' : 'Добавить в план'}</h2>
      <form className="form-grid" onSubmit={submit}>
        <label className="field field--wide">Название активности<input required maxLength={200} {...field('title')} /></label>
        <label className="field">День<select {...field('day_id')} required={Boolean(place)}>
          {missingDay && <option value={values.day_id} disabled>День удалён</option>}
          <option value="">{place ? 'Выбери день' : 'Без дня'}</option>
          {trip.days.map(d => <option key={d.id} value={d.id}>{d.title || 'День ' + d.day_number} · {formatDateRange(d.day_date, d.day_date)}</option>)}
        </select></label>
        <label className="field">Время начала<input type="time" {...field('start_time')} /></label>
        <label className="field">Место<select {...field('place_id')}>
          {missingPlace && <option value={values.place_id} disabled>Место удалено</option>}
          <option value="">Без места</option>
          {trip.places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <label className="field">Оценка на всех, ₽<input type="number" min="0" max="9999999999.99" step="0.01" {...field('estimated_cost')} /></label>
        <label className="field field--wide">Заметка<textarea rows={2} {...field('note')} /></label>
        {conflict ? <div className="field--wide form-error" role="alert">
          {current ? <>Другой участник изменил активность. Твой черновик сохранён в форме.
            <button type="button" className="text-action" onClick={() => onClose(current)}>Загрузить новую версию вместо черновика</button></>
            : 'Активность удалена. Скопируй нужные данные и закрой форму.'}
        </div> : (missingPlace || missingDay || error) && <p className="form-error field--wide" role="alert">
          {missingDay ? 'День удалён. Выбери другой.' : missingPlace ? 'Место удалено. Выбери другое или укажи «Без места».' : error}
        </p>}
        <div className="form-actions field--wide">
          <button type="button" className="button button--ghost" disabled={busy} onClick={() => onClose()}>Отмена</button>
          <button className="button button--primary" disabled={Boolean(busy || conflict || missingDay || missingPlace)}>
            {busy ? 'Сохраняем…' : activity ? 'Сохранить изменения' : 'Добавить в план'}
          </button>
        </div>
      </form>
    </section>
  </dialog>
}
