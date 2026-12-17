import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

export function DashboardPage() {
  const { user, role, profileComplete } = useAuth()
  const [preferencesSubmitted, setPreferencesSubmitted] = useState(false)
  const [drawComplete, setDrawComplete] = useState(false)
  const [drawScheduledAt, setDrawScheduledAt] = useState<string | null>(null)
  const [drawInProgress, setDrawInProgress] = useState(false)
  const [drawSettingsError, setDrawSettingsError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!supabase || !user) return
    const client = supabase
    const userId = user.id
    client
        .from('food_preferences')
        .select('submitted_at,everyday_love,bucket_list,childhood_flashback,guilty_pleasure,sweet_surrender,never_ever')
        .eq('user_id', userId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) {
            console.error('Could not load food preference status', error)
            return
          }
          setPreferencesSubmitted(Boolean(
            data?.submitted_at &&
              data.everyday_love?.trim() &&
              data.bucket_list?.trim() &&
              data.childhood_flashback?.trim() &&
              data.guilty_pleasure?.trim() &&
              data.sweet_surrender?.trim() &&
              data.never_ever?.trim(),
          ))
        })
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    let active = true
    const client = supabase

    async function loadDrawSettings() {
      const { data, error } = await client
        .from('game_settings')
        .select('draw_status,draw_scheduled_at,draw_is_in_progress')
        .eq('id', 1)
        .single()
      if (!active) return
      if (error) {
        console.error('Could not load draw settings', error)
        setDrawSettingsError('Draw status is temporarily unavailable.')
        return
      }
      setDrawSettingsError('')
      setDrawComplete(data.draw_status === 'completed')
      setDrawScheduledAt(data.draw_scheduled_at)
      setDrawInProgress(data.draw_is_in_progress)
    }

    void loadDrawSettings()
    const poll = window.setInterval(() => void loadDrawSettings(), 2000)
    return () => {
      active = false
      window.clearInterval(poll)
    }
  }, [user])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  const scheduledTime = drawScheduledAt ? new Date(drawScheduledAt).getTime() : null
  const secondsRemaining = scheduledTime === null || Number.isNaN(scheduledTime)
    ? null
    : Math.max(0, Math.floor((scheduledTime - now) / 1000))
  const countdownUnits = secondsRemaining === null ? [] : [
    { label: 'Days', value: Math.floor(secondsRemaining / 86_400) },
    { label: 'Hours', value: Math.floor((secondsRemaining % 86_400) / 3_600) },
    { label: 'Minutes', value: Math.floor((secondsRemaining % 3_600) / 60) },
    { label: 'Seconds', value: secondsRemaining % 60 },
  ]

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

        {drawSettingsError && (
          <div className="alert alert-warning" role="status">{drawSettingsError}</div>
        )}
        {!drawComplete && drawInProgress && (
          <div className="draw-live-panel rounded-4 p-4 p-md-5 mb-4 text-center" role="status" aria-live="polite">
            <span className="eyebrow">The draw is underway</span>
            <h2 className="h3 mt-2">Shuffling everyone’s names...</h2>
            <div className="shuffle-cards mx-auto my-4" aria-hidden="true">
              <div className="shuffle-card shuffle-card-back"><i className="bi bi-gift-fill" /></div>
              <div className="shuffle-card shuffle-card-middle"><i className="bi bi-stars" /></div>
              <div className="shuffle-card shuffle-card-front"><i className="bi bi-snow" /></div>
            </div>
            <p className="mb-0">Hang tight — your Secret Santa assignment is being prepared.</p>
          </div>
        )}
        {!drawComplete && !drawInProgress && (
          <div className="card draw-countdown-panel border-0 shadow-sm rounded-4 mb-4">
            <div className="card-body p-4 p-md-5 text-center">
              <span className="eyebrow">The big reveal is getting closer</span>
              <h2 className="h3 mt-2 mb-3">Secret Santa draw</h2>
              {secondsRemaining === null ? (
                <p className="text-secondary mb-0">The admin hasn’t scheduled the draw yet. Check back soon!</p>
              ) : (
                <>
                  <div className="opening-countdown draw-countdown mx-auto mb-3">
                    {countdownUnits.map(({ label, value }) => (
                      <div className="opening-time-unit" key={label}>
                        <strong>{String(value).padStart(2, '0')}</strong>
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-secondary mb-0">
                    {secondsRemaining === 0
                      ? 'The countdown is over! The admin will start the draw shortly.'
                      : `Scheduled for ${new Date(drawScheduledAt!).toLocaleString()}. The admin will start the draw when the countdown ends.`}
                  </p>
                </>
              )}
            </div>
          </div>
        )}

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
