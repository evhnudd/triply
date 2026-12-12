import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const [sessionError, setSessionError] = useState('')
  const [sessionAttempt, setSessionAttempt] = useState(0)

  function retrySession() {
    setSessionError('')
    setLoading(true)
    setSessionAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    const expire = () => { setUser(null); setSessionError('') }
    window.addEventListener('triply:session-expired', expire)
    return () => window.removeEventListener('triply:session-expired', expire)
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('triply_token')
    if (!token) {
      setLoading(false)
      return
    }
    const controller = new AbortController()
    api('/me', { signal: controller.signal })
      .then((currentUser) => {
        if (!controller.signal.aborted && localStorage.getItem('triply_token') === token) setUser(currentUser)
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.status !== 401 && localStorage.getItem('triply_token') === token) {
          setSessionError(error.message)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [sessionAttempt])

  async function login(email, password) {
    const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
    localStorage.setItem('triply_token', result.access_token)
    setSessionError('')
    setUser(result.user)
    return result.user
  }

  async function register(display_name, email, password) {
    const result = await api('/auth/register', { method: 'POST', body: JSON.stringify({ display_name, email, password }) })
    localStorage.setItem('triply_token', result.access_token)
    setSessionError('')
    setUser(result.user)
    return result.user
  }

  function logout() {
    localStorage.removeItem('triply_token')
    setUser(null)
    setSessionError('')
  }

  const value = useMemo(() => ({ user, loading, sessionError, retrySession, login, register, logout, setUser }), [user, loading, sessionError])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
