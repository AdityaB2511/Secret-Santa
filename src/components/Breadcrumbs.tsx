import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

const pageNames: Record<string, string> = {
  '/': 'Dashboard',
  '/profile': 'Profile',
  '/questionnaire': 'Food personality',
  '/recipient': 'My Secret Santa',
  '/admin': 'Admin dashboard',
  '/opening-soon': 'Opening soon',
  '/login': 'Sign in',
  '/signup': 'Create account',
}

export function Breadcrumbs() {
  const { pathname } = useLocation()
  const { session, accessAllowed } = useAuth()
  const currentPage = pageNames[pathname]

  if (!currentPage) return null

  const showDashboardLink = Boolean(
    session && accessAllowed && pathname !== '/' && pathname !== '/opening-soon',
  )

  return (
    <nav className="breadcrumb-shell" aria-label="Breadcrumb">
      <div className="container">
        <ol className="breadcrumb mb-0">
          {showDashboardLink && (
            <li className="breadcrumb-item">
              <Link to="/">Dashboard</Link>
            </li>
          )}
          <li className="breadcrumb-item active" aria-current="page">
            {currentPage}
          </li>
        </ol>
      </div>
    </nav>
  )
}
