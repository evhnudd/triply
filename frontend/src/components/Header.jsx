import { Link, NavLink, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, Moon, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'

export function Brand() {
  return <Link to="/" className="coast-logo" aria-label="Triply — главная">
    <span aria-hidden="true" />triply.
  </Link>
}

export function ThemeToggle() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  function toggle() {
    const theme = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme
    setDark(!dark)
    try { localStorage.setItem('triply_theme', theme) } catch { /* Private browsing */ }
  }
  const label = dark ? 'Включить светлую тему' : 'Включить тёмную тему'
  return <button type="button" className="theme-toggle" onClick={toggle} title={label} aria-label={label}>
    {dark ? <Sun /> : <Moon />}
  </button>
}

function Account({ name, logout }) {
  const [open, setOpen] = useState(false)
  const menu = useRef(null)
  const trigger = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const dismiss = e => { if (!menu.current.contains(e.target)) setOpen(false) }
    const escape = e => {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return <div ref={menu} className="account">
    <button ref={trigger} className="account-button" onClick={() => setOpen(!open)}
      aria-expanded={open} aria-label={`Меню профиля, ${name}`}>
      <span className="account-initial">{name.charAt(0).toUpperCase()}</span>
      <span className="account-name">{name}</span><ChevronDown size={20} />
    </button>
    {open && <div className="account-menu">
      <button onClick={() => { logout(); navigate('/') }}><LogOut size={18} /> Выйти</button>
    </div>}
  </div>
}

export default function Header() {
  const { user, logout } = useAuth()
  return <header className="coast-header">
    <Brand />
    {user && <nav aria-label="Основная навигация">
      <NavLink to="/" end>Мои поездки</NavLink>
      <NavLink to="/recommendations">Подбор поездки</NavLink>
    </nav>}
    <div className="coast-tools">
      <ThemeToggle />
      {user ? <Account name={user.display_name} logout={logout} /> : <Link to="/login" className="button button--primary">Войти</Link>}
    </div>
  </header>
}
