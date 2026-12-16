import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { normalizeIndianMobile } from '../utils/mobile'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

type SignupStep = 'idle' | 'creating' | 'signing-in'

export function SignupPage() {
  const [fullName, setFullName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [signupStep, setSignupStep] = useState<SignupStep>('idle')
  const navigate = useNavigate()
  const { session } = useAuth()

  if (session) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!/^[6-9]\d{9}$/.test(mobileNumber)) {
      setError('Enter your 10-digit Indian mobile number without +91.')
      return
    }

    const normalizedMobile = normalizeIndianMobile(mobileNumber)
    if (!normalizedMobile) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }
    if (password.length < 10) {
      setError('Choose a password with at least 10 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }
    if (!supabase) {
      setError('Supabase is not configured. Add the public environment variables.')
      return
    }

    setSubmitting(true)
    setSignupStep('creating')
    try {
      const { data: signupData, error: signupError } = await supabase.functions.invoke('public-signup', {
        body: { fullName, mobileNumber: normalizedMobile, password },
      })

      if (signupError) {
        setError(signupError.message)
        return
      }

      if (signupData?.participantLoginEnabled !== true) {
        setMessage(
          'Your participant account was created. Participant sign-in is currently disabled; your admin will let you know when access opens.',
        )
        setPassword('')
        setConfirmPassword('')
        return
      }

      setSignupStep('signing-in')
      const email = `${normalizedMobile.replace('+', '')}@secret-santa.local`
      const { error: signinError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signinError) {
        setError('Your account was created, but automatic sign-in failed. Please sign in.')
        return
      }
      navigate('/', { replace: true })
    } catch {
      setError('We could not reach Secret Santa. Check your connection and try again.')
    } finally {
      setSubmitting(false)
      setSignupStep('idle')
    }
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
                    <i className="bi bi-person-plus-fill" />
                  </div>
                  <h1 className="h3 mb-2">Join Secret Santa</h1>
                  <p className="text-secondary mb-0">
                    Create a participant account for the exchange
                  </p>
                </div>

                {error && <div className="alert alert-danger" role="alert">{error}</div>}
                {message && <div className="alert alert-success" role="status">{message}</div>}

                <form onSubmit={handleSubmit}>
                  <div className="mb-3">
                    <label className="form-label" htmlFor="signupFullName">Full name</label>
                    <input
                      id="signupFullName"
                      className="form-control form-control-lg"
                      autoComplete="name"
                      maxLength={120}
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label" htmlFor="signupMobileNumber">Mobile number</label>
                    <input
                      id="signupMobileNumber"
                      className="form-control form-control-lg"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder="9876543210"
                      pattern="[6-9][0-9]{9}"
                      minLength={10}
                      maxLength={10}
                      value={mobileNumber}
                      onChange={(event) => setMobileNumber(event.target.value.replace(/\D/g, '').slice(0, 10))}
                      required
                    />
                    <div className="form-text">Enter 10 digits only. We’ll add +91 for you.</div>
                  </div>
                  <div className="mb-3">
                    <label className="form-label" htmlFor="signupPassword">Password</label>
                    <input
                      id="signupPassword"
                      className="form-control form-control-lg"
                      type="password"
                      autoComplete="new-password"
                      minLength={10}
                      maxLength={128}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                    <div className="form-text">Use at least 10 characters.</div>
                  </div>
                  <div className="mb-4">
                    <label className="form-label" htmlFor="confirmPassword">Confirm password</label>
                    <input
                      id="confirmPassword"
                      className="form-control form-control-lg"
                      type="password"
                      autoComplete="new-password"
                      minLength={10}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      required
                    />
                  </div>
                  <button className="btn btn-primary btn-lg w-100" disabled={submitting}>
                    {submitting ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
                        {signupStep === 'signing-in' ? 'Delivering your welcome...' : 'Wrapping your account...'}
                      </>
                    ) : 'Create account'}
                  </button>
                </form>

                {submitting && (
                  <div className="santa-loader mt-4" role="status" aria-live="polite">
                    <div className="santa-loader-art" aria-hidden="true">
                      <i className="bi bi-snow2 loader-snow loader-snow-one" />
                      <i className="bi bi-gift-fill loader-gift" />
                      <i className="bi bi-snow loader-snow loader-snow-two" />
                    </div>
                    <p className="mb-2 fw-semibold">
                      {signupStep === 'signing-in'
                        ? 'Your sleigh is on its way...'
                        : 'The elves are wrapping things up...'}
                    </p>
                    <div className="santa-progress" aria-hidden="true">
                      <span className={signupStep === 'creating' || signupStep === 'signing-in' ? 'is-complete' : ''} />
                      <span className={signupStep === 'signing-in' ? 'is-complete' : ''} />
                      <span className={signupStep === 'signing-in' ? 'is-current' : ''} />
                    </div>
                  </div>
                )}

                <p className="text-center text-secondary mt-4 mb-0">
                  Already registered? <Link to="/login">Sign in</Link>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
