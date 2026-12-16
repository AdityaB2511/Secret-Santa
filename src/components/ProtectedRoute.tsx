import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

export function ProtectedRoute({ adminOnly = false }: { adminOnly?: boolean }) {
  const { session, role, accessAllowed, profileComplete, loading } = useAuth()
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
  if (!accessAllowed) return <Navigate to="/login" replace />
  if (adminOnly && role !== 'admin') return <Navigate to="/" replace />
  if (
    role === 'participant' &&
    !profileComplete &&
    location.pathname !== '/profile'
  ) {
    return <Navigate to="/profile" replace />
  }
  return <Outlet />
}
