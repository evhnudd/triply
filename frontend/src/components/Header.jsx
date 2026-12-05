import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Compass, LogOut, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

export default function Header({ overlay = false }) {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  function exit() { logout(); setOpen(false); navigate('/') }

  return (
    <header className={`site-header ${overlay ? 'site-header--overlay' : ''}`}>
      <div className="site-header__inner">
        <Link to="/" className="brand" aria-label="Triply — главная"><span className="brand__mark"><Compass size={18} /></span><span>triply<span className="brand__dot">.</span></span></Link>
        <button className="icon-button mobile-menu" onClick={() => setOpen(!open)} aria-label="Открыть меню">{open ? <X /> : <Menu />}</button>
        <nav className={`site-nav ${open ? 'site-nav--open' : ''}`}>
          {user ? <>
            <NavLink to="/" onClick={() => setOpen(false)}>Мои поездки</NavLink>
            <span className="site-nav__user">{user.display_name}</span>
            <button className="nav-logout" onClick={exit}><LogOut size={15} /> Выйти</button>
          </> : <>
            <NavLink to="/login" onClick={() => setOpen(false)}>Войти</NavLink>
            <Link className="nav-cta" to="/register" onClick={() => setOpen(false)}>Начать путешествие <span>↗</span></Link>
          </>}
        </nav>
      </div>
    </header>
  )
}
