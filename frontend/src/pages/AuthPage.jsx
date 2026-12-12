import { Brand, ThemeToggle } from '../components/Header'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function AuthPage({ mode = 'login' }) {
  const isRegister = mode === 'register'
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ display_name: '', email: '', password: '', confirm: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const destination = location.state?.from || '/'
  if (user) return <Navigate to={destination} replace />
  function update(key, value) {
    setForm((old) => ({ ...old, [key]: value }))
    setFieldErrors((old) => ({ ...old, [key]: undefined }))
    setError('')
  }

  const fieldState = (key) => ({ 'aria-invalid': Boolean(fieldErrors[key]), 'aria-describedby': fieldErrors[key] ? `auth-${key}-error` : undefined })
  const fieldMessage = (key) => fieldErrors[key] && <small id={`auth-${key}-error`} className="field-error" role="alert">{fieldErrors[key]}</small>
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setFieldErrors({})
    if (isRegister && form.password !== form.confirm) {
      setFieldErrors({ confirm: 'Пароли не совпадают.' })
      return
    }
    setBusy(true)
    try {
      if (isRegister) await register(form.display_name.trim(), form.email.trim(), form.password)
      else await login(form.email.trim(), form.password)
      navigate(destination, { replace: true })
    } catch (e) {
      const messages = {}
      const invalid = new Set(e.details?.map((detail) => detail.loc?.at(-1)))
      if (invalid.has('display_name')) messages.display_name = 'Укажи имя.'
      if (invalid.has('email')) messages.email = 'Проверь адрес электронной почты.'
      if (invalid.has('password')) messages.password = 'Проверь длину пароля.'
      if (e.code === 'email_taken') messages.email = e.message
      setFieldErrors(messages)
      if (!Object.keys(messages).length) setError(e.message)
    }
    finally { setBusy(false) }
  }
  return <main className="auth-screen">
    <div className="coast-header"><Brand /><div className="coast-tools"><ThemeToggle /><Link to="/" className="back-link"><ArrowLeft size={16} /> На главную</Link></div></div>
    <section className="auth-panel">
      <h1>{isRegister ? 'Создать аккаунт' : 'Войти в Triply'}</h1>
      <form className="auth-form" onSubmit={submit}>
        {isRegister && <label className="field field--dark">Имя<input required maxLength="100" autoComplete="name" {...fieldState('display_name')} value={form.display_name} onChange={(e) => update('display_name', e.target.value)} placeholder="Как к тебе обращаться" />{fieldMessage('display_name')}</label>}
        <label className="field field--dark">Электронная почта<input type="email" required autoComplete="email" {...fieldState('email')} value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="name@example.com" />{fieldMessage('email')}</label>
        <div className="field field--dark"><label htmlFor="auth-password">Пароль</label><div className="password-wrap"><input id="auth-password" type={showPassword ? 'text' : 'password'} required minLength={isRegister ? 8 : undefined} autoComplete={isRegister ? 'new-password' : 'current-password'} {...fieldState('password')} value={form.password} onChange={(e) => update('password', e.target.value)} placeholder={isRegister ? 'Не менее 8 символов' : undefined} /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>{fieldMessage('password')}</div>
        {isRegister && <label className="field field--dark">Повтори пароль<input type="password" required minLength="8" autoComplete="new-password" {...fieldState('confirm')} value={form.confirm} onChange={(e) => update('confirm', e.target.value)} placeholder="Ещё раз пароль" />{fieldMessage('confirm')}</label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button--light auth-submit" disabled={busy}>{busy ? 'Подождите…' : isRegister ? 'Создать аккаунт' : 'Войти в аккаунт'} <ArrowUpRight size={17} /></button>
      </form>
      <p className="auth-switch">{isRegister ? 'Уже есть аккаунт?' : 'Впервые в Triply?'} <Link state={location.state} to={isRegister ? '/login' : '/register'}>{isRegister ? 'Войти' : 'Создать аккаунт'}</Link></p>
    </section>
  </main>
}
