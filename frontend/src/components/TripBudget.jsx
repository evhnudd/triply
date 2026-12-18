import { useState } from 'react'
import { writeTrip } from '../lib/api'

const categories = { transport: 'Транспорт', accommodation: 'Жильё', food: 'Еда', activities: 'Активности', shopping: 'Покупки', other: 'Другое' }
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
const money = (value) => value == null ? '—' : rubles.format(value)
const magnitude = value => money(String(value).replace(/^-/, ''))
const emptyExpense = { title: '', category: 'food', amount: '', paid_by: '', split_between: [], activity_id: '', split_mode: 'equal', values: {} }

const cents = value => Math.round(Number(value || 0) * 100)

function ShareFields({ expense, active, apply }) {
  const { split_between: ids, split_mode: mode, values } = expense
  const percent = mode === 'percent'
  const assigned = ids.reduce((sum, id) => sum + cents(values[id]), 0)
  const difference = (percent ? 10000 : cents(expense.amount)) - assigned
  const format = value => percent ? (value / 100).toLocaleString('ru-RU') + ' %' : money(value / 100)
  return <fieldset className="share-fields">
    <legend>Как разделить расход</legend>
    <div className="split-modes">{Object.entries({ equal: 'Поровну', amount: 'В рублях', percent: 'В процентах' }).map(([id, label]) =>
      <button type="button" key={id} aria-pressed={mode === id} onClick={() => {
        if (mode === id) return
        apply('split_mode', id)
        apply('values', {})
      }}>{label}</button>)}</div>
    {active.map(({ user_id: id, display_name: name }) => <div key={id} className="share-row">
      <label className="budget-check"><input type="checkbox" checked={ids.includes(id)}
        onChange={event => apply('split_between', event.target.checked ? [...ids, id] : ids.filter(uid => uid !== id))} />{name}</label>
      {mode !== 'equal' && ids.includes(id) && <label className="field">
        <input aria-label={'Доля ' + name + (percent ? ' в процентах' : ' в рублях')} type="number" step="0.01"
          required min="0" max={percent ? 100 : expense.amount || undefined} placeholder={percent ? '%' : '₽'}
          value={values[id] ?? ''} onChange={event => apply('values', { ...values, [id]: event.target.value })} />
      </label>}
    </div>)}
    {mode === 'equal' ? <small>Лишние копейки получат первые выбранные участники.</small>
      : <small role="status">Распределено {format(assigned)} · {difference === 0 ? 'Сумма сходится' :
        (difference < 0 ? 'Лишнее ' : 'Осталось ') + format(Math.abs(difference))}</small>}
  </fieldset>
}

function editExpense(item, active, version) {
  const shares = [...item.shares].sort((a, b) => cents(b.amount) - cents(a.amount))
  const equal = cents(shares[0].amount) - cents(shares.at(-1).amount) <= 1
  const available = id => active.some(member => member.user_id === id)
  return {
    version, id: item.id, title: item.title, amount: item.amount, category: item.category,
    paid_by: available(item.paid_by) ? item.paid_by : '', activity_id: item.activity_id ?? '',
    split_between: shares.map(share => share.user_id).filter(available),
    split_mode: equal ? 'equal' : 'amount',
    values: Object.fromEntries(shares.map(share => [share.user_id, share.amount])),
  }
}

export default function TripBudget({ path, members, activities, budget, editable, refresh }) {
  const [plan, setPlan] = useState(null)
  const [planVersion, setPlanVersion] = useState(null)
  const [expense, setExpense] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = members.filter((member) => !member.left_at)
  const name = (id) => members.find((member) => member.user_id === id)?.display_name || `Участник №${id}`
  const apply = (key, value) => setExpense((current) => ({ ...current, [key]: value }))

  async function run(action) {
    if (busy) return
    setError('')
    setBusy(true)
    try { await action(); await refresh() }
    catch (e) {
      setError(e.message)
      if (e.status === 409) await refresh()
    }
    finally { setBusy(false) }
  }

  if (!budget) return <p className="trip-panel">Загружаем бюджет…</p>
  const { summary, expenses } = budget
  const version = summary.budget_version
  const write = (suffix, method, data, expected = version) => writeTrip(path + suffix, method, data, expected, 'Budget')
  const transferLabel = item => name(item.from_user_id) + ' → ' + name(item.to_user_id)
  function saveExpense(event) {
    event.preventDefault()
    const { id, version: original, values, split_mode: mode, split_between: ids, ...data } = expense
    if (!data.title.trim()) return setError('Укажи название расхода.')
    if (data.activity_id && !activities.some(a => a.id === Number(data.activity_id))) {
      return setError('Активность удалена. Выбери другую или укажи «Без активности».')
    }
    if (!ids.length) return setError('Выбери хотя бы одного участника.')
    if (ids.some(id => !active.some(m => m.user_id === id))) return setError('Состав группы изменился. Открой расход заново.')
    if (mode !== 'equal') {
      const expected = mode === 'percent' ? 10000 : cents(data.amount)
      if (ids.reduce((sum, uid) => sum + cents(values[uid]), 0) !== expected) {
        return setError(mode === 'percent' ? 'Доли должны составлять 100 %.' : 'Сумма долей должна совпадать с расходом.')
      }
      data.split_values = Object.fromEntries(ids.map(uid => [uid, values[uid]]))
    }
    run(async () => {
      await write('/expenses' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', {
        ...data, title: data.title.trim(), paid_by: Number(data.paid_by), activity_id: Number(data.activity_id) || null,
        split_mode: mode, split_between: ids,
      }, id ? original : version)
      setExpense(null)
    })
  }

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
        <span>По оценкам активностей осталось оплатить {money(summary.unpaid_estimate)}. Частичные оплаты уже учтены.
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
      {editable && <button className="text-action" onClick={() => { setPlanVersion(version); setPlan(Object.fromEntries(summary.categories.map(row => [row.category, row.planned]))); setError('') }}>Изменить план</button>}
      {editable && plan && <form className="budget-form" onSubmit={(event) => {
        event.preventDefault()
        run(async () => {
          await write('/plan', 'PUT', { amounts: Object.fromEntries(Object.entries(plan).filter(([, value]) => value !== '')) }, planVersion)
          setPlan(null)
        })
      }}>
        {Object.entries(categories).map(([key, label]) => <label className="field" key={key}>{label}<input type="number" step="0.01" min="0" max="9999999999.99" value={plan[key]} onChange={(event) => setPlan({ ...plan, [key]: event.target.value })} /></label>)}
        {version !== planVersion && <p role="alert">Бюджет изменился. Открой план заново, чтобы увидеть актуальные суммы.</p>}
        <div className="trip-inline-form"><button className="button button--light" disabled={busy || version !== planVersion}>Сохранить план</button><button type="button" className="text-action" onClick={() => setPlan(null)}>Отмена</button></div>
      </form>}
    </article>
    <article className="trip-panel">
      <h2>Расходы</h2>
      {editable && !expense && <button className="button button--light" onClick={() => { setError(''); setExpense({ ...emptyExpense, version, paid_by: active[0]?.user_id || '' }) }}>Добавить расход</button>}
      {editable && expense && <form className="budget-form" onSubmit={saveExpense}>
        <label className="field">Название расхода<input required maxLength={200} value={expense.title} onChange={(e) => apply('title', e.target.value)} /></label>
        <label className="field">Сумма, ₽<input type="number" step="0.01" min="0.01" max="9999999999.99" required value={expense.amount} onChange={(e) => apply('amount', e.target.value)} /></label>
        <label className="field">Категория<select value={expense.category} onChange={(e) => apply('category', e.target.value)}>{Object.entries(categories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="field">Кто оплатил<select required value={expense.paid_by} onChange={(e) => apply('paid_by', e.target.value)}><option value="">Выбери участника</option>{active.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}</select></label>
        <label className="field">Связать с активностью<select value={expense.activity_id} onChange={(e) => apply('activity_id', e.target.value)}><option value="">Без активности</option>
          {expense.activity_id && !activities.some(a => a.id === Number(expense.activity_id)) && <option value={expense.activity_id} disabled>Активность удалена</option>}{activities.map((activity) => <option value={activity.id} key={activity.id}>{activity.title}</option>)}</select></label>
        <ShareFields expense={expense} active={active} apply={apply} />
        {expense.id && expense.version !== version && <p role="alert">Бюджет изменился. Открой расход заново, чтобы сверить доли.</p>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="trip-inline-form"><button className="button button--light" disabled={busy || (expense.id && expense.version !== version)}>Сохранить расход</button><button type="button" className="text-action" onClick={() => { setExpense(null); setError('') }}>Отмена</button></div>
      </form>}
      {!expenses.length && <p>Расходов пока нет.</p>}
      {expenses.map((item) => <div className="trip-panel-row" key={item.id}>
        <div><strong>{item.title}</strong><p>{categories[item.category]} · {name(item.paid_by)} · доли {item.shares.map((share) => `${name(share.user_id)} — ${money(share.amount)}`).join(', ')}</p></div>
        <strong>{money(item.amount)}</strong>
        {editable && <><button className="text-action" disabled={busy} onClick={() => {
          setError('')
          setExpense(editExpense(item, active, version))
        }}>Изменить</button><button className="text-action" disabled={busy} onClick={() => {
          if (window.confirm(`Удалить расход «${item.title}»?`)) run(() => write('/expenses/' + item.id, 'DELETE'))
        }}>Удалить</button></>}
      </div>)}
    </article>
    <article className="trip-panel"><h2>Баланс участников</h2>
      <p>Плюс означает, что участнику должны вернуть деньги. Минус показывает его долг.</p>
      {summary.balances.map(item => <div key={item.user_id} className="trip-panel-row">
        <span>{name(item.user_id)}</span><strong>{Number(item.amount) > 0 ? '+' : ''}{money(item.amount)}</strong>
      </div>)}
      <h3>Кто кому должен</h3>
      {summary.transfers.length ? summary.transfers.map(transfer => <div className="trip-panel-row" key={transfer.from_user_id + '-' + transfer.to_user_id}>
        <span>{transferLabel(transfer)}</span><strong>{money(transfer.amount)}</strong>
        {editable && <button className="text-action" disabled={busy} onClick={() => {
          if (window.confirm('Подтвердить уже выполненный перевод ' + transferLabel(transfer) + ' на ' + money(transfer.amount) + '? Деньги не будут списаны.')) {
            run(() => write('/settlements', 'POST', transfer))
          }
        }}>Отметить выполненным</button>}
      </div>) : <p>Долгов нет.</p>}
      {summary.settlements.length > 0 && <><h3>Выполненные переводы</h3>
        {summary.settlements.map(item => <div className="trip-panel-row" key={item.id}>
          <div>{transferLabel(item)}<p>{new Date(item.created_at).toLocaleString('ru-RU')}</p></div>
          <strong>{money(item.amount)}</strong>
          {editable && <button className="text-action" disabled={busy} onClick={() => {
            if (window.confirm('Отменить отметку о переводе и пересчитать долги?')) run(() => write('/settlements/' + item.id, 'DELETE'))
          }}>Отменить отметку</button>}
        </div>)}
      </>}
    </article>
    {error && !expense && <p className="inline-error" role="alert">{error}</p>}
  </section>
}
