import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import 'bootstrap-icons/font/bootstrap-icons.css'
import { useAuth } from '../lib/AuthContext'
import { Breadcrumbs } from './Breadcrumbs'

export function AppLayout() {
  const { session, role, profileName, accessAllowed, refreshAccess, signOut } = useAuth()
  const participantWaiting = role === 'participant' && !accessAllowed

  useEffect(() => {
    if (!session || role !== 'participant') return
    const interval = window.setInterval(() => {
      void refreshAccess({ background: true })
    }, 30_000)
    return () => window.clearInterval(interval)
  }, [session, role, refreshAccess])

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
                  {!participantWaiting && (
                    <>
                      <NavLink className="nav-link" to="/">Dashboard</NavLink>
                      <NavLink className="nav-link" to="/profile">Profile</NavLink>
                      {role === 'admin' && (
                        <NavLink className="nav-link" to="/admin">Admin</NavLink>
                      )}
                    </>
                  )}
                  <div className="navbar-user" aria-label="Signed-in account">
                    <span className="navbar-user-avatar" aria-hidden="true">
                      {(profileName ?? 'S').charAt(0).toUpperCase()}
                    </span>
                    <span className="navbar-user-copy">
                      <strong>{profileName ?? 'My account'}</strong>
                      <small>{role === 'admin' ? 'Administrator' : 'Participant'}</small>
                    </span>
                  </div>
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
      <Breadcrumbs />
      <main className="app-main flex-grow-1">
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="container d-flex flex-column flex-sm-row justify-content-between align-items-center gap-2">
          <span>
            <i className="bi bi-gift me-2" aria-hidden="true" />
            Developed and maintained by <strong>Aditya Barve</strong>
          </span>
          <a href="mailto:aditya.barve25@gmail.com">
            Collaborate: aditya.barve25@gmail.com
            <i className="bi bi-arrow-up-right ms-1" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  )
}
