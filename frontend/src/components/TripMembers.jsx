import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export const roles = { owner: 'Владелец', editor: 'Редактор', viewer: 'Наблюдатель' }

export default function TripMembers({ path, members, owner, refresh }) {
  const [role, setRole] = useState('editor')
  const [link, setLink] = useState(null)
  const [invitations, setInvitations] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function loadInvitations() {
    setInvitations(await api(path + '/invitations'))
  }

  useEffect(() => {
    if (owner) loadInvitations().catch((e) => setError(e.message))
  }, [path, owner])

  async function run(action) {
    setError('')
    setBusy(true)
    try { await action() }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  return <section className="trip-panels">
    <article className="trip-panel">
      <h2>Участники поездки</h2>
      {members.filter((member) => !member.left_at).map((member) => <div className="trip-panel-row" key={member.user_id}>
        <strong>{member.display_name}</strong>
        {owner && member.role !== 'owner' ? <>
          <select aria-label={`Роль: ${member.display_name}`} value={member.role} disabled={busy}
            onChange={(event) => {
              const nextRole = event.target.value
              run(async () => {
                await api(path + '/members/' + member.user_id, { method: 'PATCH', body: JSON.stringify({ role: nextRole }) })
                await refresh()
              })
            }}>
            <option value="editor">Редактор</option><option value="viewer">Наблюдатель</option>
          </select>
          <button type="button" className="text-action" disabled={busy} onClick={() => {
            if (window.confirm(`Удалить участника «${member.display_name}» из поездки?`)) run(async () => {
              await api(path + '/members/' + member.user_id, { method: 'DELETE' })
              await refresh()
            })
          }}>Удалить</button>
        </> : <span>{roles[member.role]}</span>}
      </div>)}
    </article>
    {owner && <article className="trip-panel">
      <h2>Приглашения</h2>
      <p>Ссылка действует 7 дней. После входа участник сможет принять приглашение.</p>
      <form className="trip-inline-form" onSubmit={(event) => {
        event.preventDefault()
        run(async () => {
          const invite = await api(path + '/invitations', { method: 'POST', body: JSON.stringify({ role }) })
          setLink({ id: invite.id, url: new URL(invite.invite_path, window.location.origin).href })
          setCopied(false)
          await loadInvitations()
        })
      }}>
        <label className="field">Роль по ссылке<select value={role} onChange={(event) => setRole(event.target.value)}><option value="editor">Редактор</option><option value="viewer">Наблюдатель</option></select></label>
        <button className="button button--light" disabled={busy}>Создать ссылку</button>
      </form>
      {link && <div className="trip-inline-form">
        <label className="field">Ссылка приглашения<input readOnly value={link.url} onFocus={(event) => event.target.select()} /></label>
        <button className="button button--light" onClick={async () => {
          try { await navigator.clipboard.writeText(link.url); setCopied(true) }
          catch { setError('Выдели ссылку и скопируй её вручную.') }
        }}>{copied ? 'Скопировано' : 'Копировать'}</button>
      </div>}
      {invitations.filter((invite) => !invite.revoked_at && Date.parse(invite.expires_at) > Date.now()).map((invite) => <div className="trip-panel-row" key={invite.id}>
        <span>{roles[invite.role]} · до {new Date(invite.expires_at).toLocaleDateString('ru-RU')}</span>
        <button type="button" className="text-action" disabled={busy} onClick={() => run(async () => {
          await api(path + '/invitations/' + invite.id, { method: 'DELETE' })
          setLink((current) => current?.id === invite.id ? null : current)
          await loadInvitations()
        })}>Отозвать</button>
      </div>)}
    </article>}
    {error && <p className="inline-error" role="alert">{error}</p>}
  </section>
}
