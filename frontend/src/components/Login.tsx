import { useState } from 'react'
import { signIn } from '../lib/auth'

const LAST_EMAIL = 'bibis-last-email'

export const Login = ({ notice }: { notice?: string }) => {
  const [email, setEmail] = useState(() => localStorage.getItem(LAST_EMAIL) ?? '')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(notice ?? '')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setError('')
    const message = await signIn(email.trim(), password)
    if (message) {
      setError(message)
      setPassword('')
      setLoading(false)
      return
    }
    localStorage.setItem(LAST_EMAIL, email.trim())
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="card w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-brand-text">Bibis</h1>
          <p className="text-brand-muted mt-2">Entra con tu correo</p>
        </div>
        <div>
          <label htmlFor="email" className="text-sm font-medium text-brand-muted">Correo</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="field w-full mt-2"
          />
        </div>
        <div>
          <label htmlFor="password" className="text-sm font-medium text-brand-muted">Contraseña</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={60}
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="field w-full mt-2"
          />
        </div>
        {error && <p role="alert" className="text-sm text-red-700 font-medium">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? 'Entrando...' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
