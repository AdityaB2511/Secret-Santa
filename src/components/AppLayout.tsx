import { NavLink, Outlet } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import { useAuth } from '../lib/AuthContext'

export function AppLayout() {
  const { session, role, signOut } = useAuth()
  return (
    <div className="app-shell">
      <nav className="navbar navbar-expand-md navbar-dark">
        <div className="container-fluid px-3 px-lg-4">
          <NavLink className="navbar-brand d-flex align-items-center gap-2" to="/">
            <span className="brand-mark" aria-hidden="true">
              <i className="bi bi-gift-fill" />
            </span>
            <span>Secret Santa</span>
          </NavLink>
          <button
            className="navbar-toggler border-0"
            type="button"
            data-bs-toggle="collapse"
            data-bs-target="#mainNavigation"
            aria-controls="mainNavigation"
            aria-expanded="false"
            aria-label="Toggle navigation"
          >
            <i className="bi bi-list fs-3" />
          </button>
          <div className="collapse navbar-collapse" id="mainNavigation">
            <div className="navbar-nav ms-auto align-items-md-center gap-md-2 py-2 py-md-0">
              {session ? (
                <>
                  <NavLink className="nav-link" to="/">Dashboard</NavLink>
                  <NavLink className="nav-link" to="/profile">Profile</NavLink>
                  {role === 'admin' && (
                    <NavLink className="nav-link" to="/admin">Admin</NavLink>
                  )}
                  <button className="btn btn-outline-light btn-sm ms-md-2" onClick={() => void signOut()}>
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <NavLink className="nav-link" to="/login">Sign in</NavLink>
                  <NavLink className="btn btn-sm btn-outline-light ms-md-2" to="/signup">
                    Sign up
                  </NavLink>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>
      <main className="flex-grow-1">
        <Outlet />
      </main>
    </div>
  )
}
