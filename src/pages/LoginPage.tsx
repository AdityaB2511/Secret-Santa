import { useState, type FormEvent } from 'react'
import { normalizeIndianMobile } from '../utils/mobile'
import { supabase } from '../lib/supabase'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

export function LoginPage() {
  const [mobileNumber, setMobileNumber] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()
  const { session } = useAuth()

  if (session) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    const normalizedMobile = normalizeIndianMobile(mobileNumber)
    if (!normalizedMobile) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    setSubmitting(true)
    if (!supabase) {
      setError('Supabase is not configured. Add the public environment variables.')
      setSubmitting(false)
      return
    }

    const email = `${normalizedMobile.replace('+', '')}@secret-santa.local`
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    setSubmitting(false)
    if (signInError) {
      setError('Sign-in failed. Check your mobile number and password.')
      return
    }
    navigate('/')
  }

  return (
    <section className="auth-page">
      <div className="container">
        <div className="row justify-content-center">
          <div className="col-12 col-sm-10 col-md-7 col-lg-5 col-xl-4">
            <div className="card auth-card border-0">
              <div className="card-body p-4 p-md-5">
                <div className="text-center mb-4">
                  <div className="auth-icon mx-auto mb-3">
                    <i className="bi bi-gift-fill" />
                  </div>
                  <h1 className="h3 mb-2">Welcome back</h1>
                  <p className="text-secondary mb-0">Sign in with your private details</p>
                </div>

                {error && (
                  <div className="alert alert-danger" role="alert">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit}>
                  <div className="mb-3">
                    <label className="form-label" htmlFor="mobileNumber">
                      Mobile number
                    </label>
                    <input
                      id="mobileNumber"
                      className="form-control form-control-lg"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="+91 98765 43210"
                      value={mobileNumber}
                      onChange={(event) => setMobileNumber(event.target.value)}
                      required
                    />
                  </div>
                  <div className="mb-4">
                    <label className="form-label" htmlFor="password">
                      Password
                    </label>
                    <input
                      id="password"
                      className="form-control form-control-lg"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                  </div>
                  <button className="btn btn-primary btn-lg w-100" disabled={submitting}>
                    {submitting ? 'Signing in...' : 'Sign in'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
