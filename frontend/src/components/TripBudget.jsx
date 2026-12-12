import { useState } from 'react'
import { api } from '../lib/api'

const categories = { transport: 'Транспорт', accommodation: 'Жильё', food: 'Еда', activities: 'Активности', shopping: 'Покупки', other: 'Другое' }
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
const money = (value) => value == null ? '—' : rubles.format(value)
const magnitude = value => money(String(value).replace(/^-/, ''))
const emptyExpense = { title: '', category: 'food', amount: '', paid_by: '', split_between: [], activity_id: '' }

export default function TripBudget({ path, members, activities, budget, editable, refresh }) {
  const [plan, setPlan] = useState(null)
  const [expense, setExpense] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = members.filter((member) => !member.left_at)
  const name = (id) => members.find((member) => member.user_id === id)?.display_name || `Участник №${id}`
  const apply = (key, value) => setExpense((current) => ({ ...current, [key]: value }))

  async function run(action) {
    setError('')
    setBusy(true)
    try { await action(); await refresh() }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  if (!budget) return <p className="trip-panel">Загружаем бюджет…</p>
  const { summary, expenses } = budget
  const peak = Math.max(1, ...summary.categories.flatMap(row => [Number(row.planned), Number(row.actual)]))
  const progress = Number(summary.planned) > 0 ? 100 * Number(summary.actual) / Number(summary.planned) : null
  return <section className="trip-panels">
    <article className="trip-panel">
      <h2>Общий бюджет</h2>
      <dl className="budget-totals">
        <div><dt>Лимит</dt><dd>{summary.budget_limit == null ? 'Не задан' : money(summary.budget_limit)}</dd></div>
        <div><dt>План</dt><dd>{money(summary.planned)}</dd></div>
        <div><dt>Потрачено</dt><dd>{money(summary.actual)}</dd></div>
        {summary.limit_remaining != null && <div>
          <dt>{Number(summary.limit_remaining) < 0 ? 'Сверх лимита' : 'Осталось от лимита'}</dt>
          <dd className={Number(summary.limit_remaining) < 0 ? 'over-budget' : ''}>{magnitude(summary.limit_remaining)}</dd>
        </div>}
      </dl>
      {Number(summary.unpaid_estimate) > 0 && <p className="budget-forecast">
        <strong>С учётом будущих оплат ≈ {money(summary.forecast)}</strong>
        <span>К расходам добавили {money(summary.unpaid_estimate)} за активности без записанной оплаты.
          {summary.remaining != null && (Number(summary.remaining) < 0
            ? ' Лимит будет превышен на ' + magnitude(summary.remaining) + '.'
            : ' После оплаты останется ' + money(summary.remaining) + '.')}</span>
      </p>}
      {progress !== null && <div className="budget-progress">
        <strong>Потрачено {progress.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}% от плана</strong>
        <progress value={Math.min(progress, 100)} max="100" aria-label="Доля потраченного от плана" />
        {summary.plan_remaining != null && (Number(summary.plan_remaining) < 0
          ? <span>Сверх плана — {magnitude(summary.plan_remaining)}</span>
          : <div>Осталось от плана — <b>{money(summary.plan_remaining)}</b></div>)}
      </div>}
      <h3>По категориям</h3>
      <div className="budget-table"><table><thead><tr><th>Категория</th><th><span className="chart-key" />План</th><th><span className="chart-key actual" />Факт</th></tr></thead><tbody>
        {summary.categories.map((row) => <tr key={row.category}><th scope="row">{categories[row.category]}</th>{['planned','actual'].map(key =>
          <td key={key}>{money(row[key])}<div className="budget-bar" aria-hidden="true"><i className={key} style={{width: (Number(row[key]) / peak * 100) + '%'}} /></div></td>)}
        </tr>)}
      </tbody></table></div>
      {editable && <button className="text-action" onClick={() => setPlan(Object.fromEntries(summary.categories.map((row) => [row.category, row.planned])))}>Изменить план</button>}
      {editable && plan && <form className="budget-form" onSubmit={(event) => {
        event.preventDefault()
        run(async () => {
          await api(path + '/plan', { method: 'PUT', body: JSON.stringify({ amounts: Object.fromEntries(Object.entries(plan).filter(([, value]) => value !== '')) }) })
          setPlan(null)
        })
      }}>
        {Object.entries(categories).map(([key, label]) => <label className="field" key={key}>{label}<input type="number" step="0.01" min="0" max="9999999999.99" value={plan[key]} onChange={(event) => setPlan({ ...plan, [key]: event.target.value })} /></label>)}
        <div className="trip-inline-form"><button className="button button--light" disabled={busy}>Сохранить план</button><button type="button" className="text-action" onClick={() => setPlan(null)}>Отмена</button></div>
      </form>}
    </article>
    <article className="trip-panel">
      <h2>Расходы</h2>
      {editable && !expense && <button className="button button--light" onClick={() => setExpense({ ...emptyExpense, paid_by: active[0]?.user_id || '' })}>Добавить расход</button>}
      {editable && expense && <form className="budget-form" onSubmit={(event) => {
        event.preventDefault()
        if (!expense.split_between.length) { setError('Выбери хотя бы одного участника.'); return }
        const { id, ...data } = expense
        run(async () => {
          await api(path + '/expenses' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST',
            body: JSON.stringify({ ...data, title: data.title.trim(), paid_by: Number(data.paid_by), activity_id: Number(data.activity_id) || null }) })
          setExpense(null)
        })
      }}>
        <label className="field">Название расхода<input required maxLength={200} value={expense.title} onChange={(e) => apply('title', e.target.value)} /></label>
        <label className="field">Сумма, ₽<input type="number" step="0.01" min="0.01" max="9999999999.99" required value={expense.amount} onChange={(e) => apply('amount', e.target.value)} /></label>
        <label className="field">Категория<select value={expense.category} onChange={(e) => apply('category', e.target.value)}>{Object.entries(categories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="field">Кто оплатил<select required value={expense.paid_by} onChange={(e) => apply('paid_by', e.target.value)}><option value="">Выбери участника</option>{active.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}</select></label>
        <label className="field">Связать с активностью<select value={expense.activity_id} onChange={(e) => apply('activity_id', e.target.value)}><option value="">Без активности</option>{activities.map((activity) => <option value={activity.id} key={activity.id}>{activity.title}</option>)}</select></label>
        <fieldset><legend>Разделить поровну между</legend>{active.map((member) => <label className="budget-check" key={member.user_id}><input type="checkbox" checked={expense.split_between.includes(member.user_id)} onChange={(event) => apply('split_between', event.target.checked ? [...expense.split_between, member.user_id] : expense.split_between.filter((id) => id !== member.user_id))} />{member.display_name}</label>)}<small>Остаток в копейках получают первые выбранные участники.</small></fieldset>
        <div className="trip-inline-form"><button className="button button--light" disabled={busy}>Сохранить расход</button><button type="button" className="text-action" onClick={() => setExpense(null)}>Отмена</button></div>
      </form>}
      {!expenses.length && <p>Расходов пока нет.</p>}
      {expenses.map((item) => <div className="trip-panel-row" key={item.id}>
        <div><strong>{item.title}</strong><p>{categories[item.category]} · {name(item.paid_by)} · доли {item.shares.map((share) => `${name(share.user_id)} — ${money(share.amount)}`).join(', ')}</p></div>
        <strong>{money(item.amount)}</strong>
        {editable && <><button className="text-action" disabled={busy} onClick={() => setExpense({
          id: item.id, title: item.title, amount: item.amount, category: item.category,
          paid_by: active.some((member) => member.user_id === item.paid_by) ? item.paid_by : '',
          split_between: [...item.shares].sort((a, b) => Number(b.amount) - Number(a.amount)).map((share) => share.user_id).filter((id) => active.some((member) => member.user_id === id)),
          activity_id: item.activity_id ?? '',
        })}>Изменить</button><button className="text-action" disabled={busy} onClick={() => {
          if (window.confirm(`Удалить расход «${item.title}»?`)) run(() => api(path + '/expenses/' + item.id, { method: 'DELETE' }))
        }}>Удалить</button></>}
      </div>)}
    </article>
    <article className="trip-panel"><h2>Баланс участников</h2>
      <p>Плюс означает, что участнику должны вернуть деньги. Минус показывает его долг.</p>
      {summary.balances.map(item => <div key={item.user_id} className="trip-panel-row">
        <span>{name(item.user_id)}</span><strong>{Number(item.amount) > 0 ? '+' : ''}{money(item.amount)}</strong>
      </div>)}
      <h3>Кто кому должен</h3>
      {summary.transfers.length ? summary.transfers.map((transfer) => <p key={`${transfer.from_user_id}-${transfer.to_user_id}`}>{name(transfer.from_user_id)} → {name(transfer.to_user_id)} <strong>{money(transfer.amount)}</strong></p>) : <p>Долгов нет.</p>}
    </article>
    {error && <p className="inline-error" role="alert">{error}</p>}
  </section>
}
