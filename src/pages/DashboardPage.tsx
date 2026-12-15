import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

export function DashboardPage() {
  const { user } = useAuth()
  const [profileComplete, setProfileComplete] = useState(false)
  const [preferencesSubmitted, setPreferencesSubmitted] = useState(false)
  const [drawComplete, setDrawComplete] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return
    Promise.all([
      supabase.from('profiles').select('full_name').eq('id', user.id).single(),
      supabase.from('participant_details').select('delivery_address,postal_code,delivery_contact_number').eq('user_id', user.id).maybeSingle(),
      supabase.from('food_preferences').select('submitted_at').eq('user_id', user.id).maybeSingle(),
      supabase.from('game_settings').select('draw_status,game_status').eq('id', 1).single(),
    ]).then(([profile, details, preferences, settings]) => {
      setProfileComplete(Boolean(profile.data?.full_name && details.data?.delivery_address && details.data?.postal_code && details.data?.delivery_contact_number))
      setPreferencesSubmitted(Boolean(preferences.data?.submitted_at))
      setDrawComplete(settings.data?.draw_status === 'completed')
    })
  }, [user])

  return (
    <section className="dashboard-page">
      <div className="container py-4 py-md-5">
        <div className="hero-panel rounded-4 p-4 p-md-5 mb-4">
          <div className="row align-items-center g-4">
            <div className="col-md-8">
              <span className="eyebrow">The gift exchange is almost here</span>
              <h1 className="display-6 mb-3">Welcome to Secret Santa</h1>
              <p className="lead mb-0">
                Complete your profile and food personality before the draw begins.
              </p>
            </div>
            <div className="col-md-4 text-md-end">
              <div className="hero-gift" aria-hidden="true">
                <i className="bi bi-gift-fill" />
              </div>
            </div>
          </div>
        </div>

        <div className="row g-3 g-md-4">
          {[
            ['Profile', profileComplete ? 'Completed' : 'Action needed', 'bi-person-fill', '/profile'],
            ['Food personality', preferencesSubmitted ? 'Submitted' : 'Not submitted', 'bi-heart-fill', '/questionnaire'],
            ['Draw', drawComplete ? 'Completed' : 'Waiting', 'bi-shuffle', '/recipient'],
            ['My Secret Santa', drawComplete ? 'Available' : 'Locked', 'bi-stars', '/recipient'],
          ].map(([title, status, icon, link]) => (
            <div className="col-12 col-sm-6 col-lg-3" key={title}>
              <Link className="card status-card h-100 text-decoration-none" to={link}>
                <div className="card-body">
                  <div className="status-icon mb-3">
                    <i className={`bi ${icon}`} />
                  </div>
                  <h2 className="h5">{title}</h2>
                  <p className="text-secondary mb-0">{status}</p>
                </div>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
