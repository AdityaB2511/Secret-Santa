import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

export function ProtectedRoute({
  adminOnly = false,
  accessGateExempt = false,
}: {
  adminOnly?: boolean
  accessGateExempt?: boolean
}) {
  const { session, role, accessAllowed, profileComplete, loading, signOut } = useAuth()
  const location = useLocation()
  if (loading) {
    return (
      <div className="d-flex justify-content-center py-5">
        <div className="spinner-border text-success" role="status">
          <span className="visually-hidden">Loading</span>
        </div>
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  if (!role) {
    return (
      <section className="container py-5">
        <div className="alert alert-warning" role="alert">
          We could not verify your account access. Sign out and try again.
        </div>
        <button className="btn btn-outline-secondary" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>
    )
  }
  if (accessGateExempt) {
    if (role !== 'participant' || accessAllowed) return <Navigate to="/" replace />
    if (!profileComplete) return <Navigate to="/profile" replace />
    return <Outlet />
  }
  if (adminOnly && role !== 'admin') return <Navigate to="/" replace />
  if (role === 'participant' && !accessAllowed) {
    if (profileComplete) return <Navigate to="/opening-soon" replace />
    if (location.pathname !== '/profile') return <Navigate to="/profile" replace />
    return <Outlet />
  }
  if (
    role === 'participant' &&
    !profileComplete &&
    location.pathname !== '/profile'
  ) {
    return <Navigate to="/profile" replace />
  }
  return <Outlet />
}
