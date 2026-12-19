import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authApi } from '../services/authApi.js'
import { clearAccessToken, restoreAccessToken, saveAccessToken } from '../services/authTokenStore.js'

const AuthContext = createContext(null)
const USER_CACHE_KEY = 'mymate_authenticated_user'

function readCachedUser() {
  try { return JSON.parse(localStorage.getItem(USER_CACHE_KEY) || 'null') } catch { return null }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    restoreAccessToken().then(async (token) => {
      if (!active) return
      if (!token) { setStatus('guest'); return }
      try {
        const profile = await authApi.me()
        if (!active) return
        setUser(profile); localStorage.setItem(USER_CACHE_KEY, JSON.stringify(profile)); setStatus('authenticated')
      } catch (restoreError) {
        if (!active) return
        const cached = readCachedUser()
        if (restoreError.offline && cached) { setUser(cached); setStatus('offline-authenticated'); setError('The server is offline. Cached data is available in read-only mode.') }
        else { await clearAccessToken(); localStorage.removeItem(USER_CACHE_KEY); setStatus('guest') }
      }
    })
    return () => { active = false }
  }, [])

  const completeAuthentication = useCallback(async (request) => {
    setStatus('authenticating'); setError('')
    try {
      const result = await request()
      await saveAccessToken(result.token)
      setUser(result.user)
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(result.user))
      setStatus('authenticated')
      return result.user
    } catch (requestError) {
      setStatus('guest'); setError(requestError.message); throw requestError
    }
  }, [])

  const register = useCallback((details) => completeAuthentication(() => authApi.register(details)), [completeAuthentication])
  const login = useCallback((details) => completeAuthentication(() => authApi.login(details)), [completeAuthentication])
  const logout = useCallback(async () => {
    try { await authApi.logout() } catch { /* Local logout remains available while offline. */ }
    await clearAccessToken()
    localStorage.removeItem(USER_CACHE_KEY)
    globalThis.window?.dispatchEvent(new Event('mymate:logout'))
    setUser(null); setError(''); setStatus('guest')
  }, [])

  const value = useMemo(() => ({ user, status, error, register, login, logout, isAuthenticated: Boolean(user) }), [user, status, error, register, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
