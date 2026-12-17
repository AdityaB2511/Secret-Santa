import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

export function DashboardPage() {
  const { user, role, profileComplete } = useAuth()
  const [preferencesSubmitted, setPreferencesSubmitted] = useState(false)
  const [drawComplete, setDrawComplete] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return
    Promise.all([
      supabase
        .from('food_preferences')
        .select('submitted_at,everyday_love,bucket_list,childhood_flashback,guilty_pleasure,sweet_surrender,never_ever')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase.from('game_settings').select('draw_status,game_status').eq('id', 1).single(),
    ]).then(([preferences, settings]) => {
      const answers = preferences.data
      setPreferencesSubmitted(Boolean(
        answers?.submitted_at &&
          answers.everyday_love?.trim() &&
          answers.bucket_list?.trim() &&
          answers.childhood_flashback?.trim() &&
          answers.guilty_pleasure?.trim() &&
          answers.sweet_surrender?.trim() &&
          answers.never_ever?.trim(),
      ))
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
            {
              title: 'Profile',
              status: profileComplete ? 'Completed' : 'Action needed',
              icon: 'bi-person-fill',
              description: 'Manage your delivery and contact details.',
              link: '/profile',
              available: true,
              action: 'View profile',
            },
            {
              title: 'Food personality',
              status: preferencesSubmitted ? 'Submitted' : 'Not submitted',
              icon: 'bi-heart-fill',
              description: 'Share four food answers for your Secret Santa.',
              link: '/questionnaire',
              available: true,
              action: preferencesSubmitted ? 'Edit answers' : 'Answer questions',
            },
            {
              title: 'Draw',
              status: drawComplete ? 'Completed' : 'Waiting',
              icon: 'bi-shuffle',
              description: role === 'admin'
                ? 'Review readiness and start the group draw.'
                : 'The admin starts the draw when everyone is ready.',
              link: role === 'admin' ? '/admin' : undefined,
              available: role === 'admin',
              action: role === 'admin' ? 'Open admin controls' : 'Waiting for admin',
            },
            {
              title: 'My Secret Santa',
              status: drawComplete ? 'Available' : 'Locked',
              icon: 'bi-stars',
              description: drawComplete
                ? 'Reveal a food wish, make your choice, and unlock your recipient.'
                : 'Your private assignment appears after the draw.',
              link: '/recipient',
              available: drawComplete,
              action: drawComplete ? 'Reveal recipient' : 'Locked until draw',
            },
          ].map(({ title, status, icon, description, link, available, action }) => (
            <div className="col-12 col-sm-6 col-lg-3" key={title}>
              <div className={`card status-card h-100 ${available ? '' : 'status-card-locked'}`}>
                <div className="card-body">
                  <div className="status-icon mb-3">
                    <i className={`bi ${icon}`} />
                  </div>
                  <div className="d-flex justify-content-between align-items-start gap-2">
                    <h2 className="h5">{title}</h2>
                    <span className={`status-pill ${status === 'Completed' || status === 'Submitted' || status === 'Available' ? 'is-ready' : ''}`}>
                      {status}
                    </span>
                  </div>
                  <p className="text-secondary small mb-3">{description}</p>
                  {available && link ? (
                    <Link className="status-action" to={link}>
                      {action}<i className="bi bi-arrow-right ms-2" aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="status-action is-muted">{action}</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
