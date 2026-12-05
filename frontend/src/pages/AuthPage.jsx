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
  const [busy, setBusy] = useState(false)
  if (user) return <Navigate to={location.state?.from?.pathname || "/"} replace />
  const update = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  async function submit(event) {
    event.preventDefault(); setError('')
    if (isRegister && form.password !== form.confirm) return setError('Пароли не совпадают.')
    if (form.password.length < 8) return setError('Пароль должен содержать не менее 8 символов.')
    setBusy(true)
    try {
      if (isRegister) await register(form.display_name.trim(), form.email.trim(), form.password)
      else await login(form.email.trim(), form.password)
      navigate(location.state?.from?.pathname || '/', { replace: true })
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  return <main className="auth-screen">
    <div className="auth-visual" />
    <div className="auth-top"><Link to="/" className="brand brand--light"><span>triply<span className="brand__dot">.</span></span></Link><Link to="/" className="back-link"><ArrowLeft size={15} /> На главную</Link></div>
    <section className="auth-panel">
      <p className="eyebrow">{isRegister ? 'A WORLD OF YOUR OWN' : 'WELCOME BACK'}</p>
      <h1>{isRegister ? <>Начни свою<br /><em>историю.</em></> : <>С возвращением<br /><em>в мир.</em></>}</h1>
      <p className="auth-description">{isRegister ? 'Создай аккаунт, чтобы собирать места, планировать маршруты и хранить свои путешествия.' : 'Войди в Triply и продолжи планировать путешествия.'}</p>
      <form className="auth-form" onSubmit={submit}>
        {isRegister && <label className="field field--dark">Имя<input required maxLength="100" autoComplete="name" value={form.display_name} onChange={(e) => update('display_name', e.target.value)} placeholder="Как к тебе обращаться" /></label>}
        <label className="field field--dark">Электронная почта<input type="email" required autoComplete="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="name@example.com" /></label>
        <label className="field field--dark">Пароль<div className="password-wrap"><input type={showPassword ? 'text' : 'password'} required minLength="8" autoComplete={isRegister ? 'new-password' : 'current-password'} value={form.password} onChange={(e) => update('password', e.target.value)} placeholder="Не менее 8 символов" /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label="Показать пароль">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        {isRegister && <label className="field field--dark">Повтори пароль<input type="password" required minLength="8" autoComplete="new-password" value={form.confirm} onChange={(e) => update('confirm', e.target.value)} placeholder="Ещё раз пароль" /></label>}
        {error && <p className="form-error">{error}</p>}
        <button className="button button--light auth-submit" disabled={busy}>{busy ? 'Подождите…' : isRegister ? 'Создать аккаунт' : 'Войти в аккаунт'} <ArrowUpRight size={17} /></button>
      </form>
      <p className="auth-switch">{isRegister ? 'Уже есть аккаунт?' : 'Впервые в Triply?'} <Link state={location.state} to={isRegister ? '/login' : '/register'}>{isRegister ? 'Войти' : 'Создать аккаунт'}</Link></p>
    </section>
    <div className="auth-bottom"><span>TRAVEL IS NOT A PLACE. IT'S A FEELING.</span><span>© TRIPLY 2026</span></div>
  </main>
}
