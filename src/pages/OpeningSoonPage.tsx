import { useEffect, useState } from 'react'
import { useAuth } from '../lib/AuthContext'

const workflow = [
  {
    icon: 'bi-person-check-fill',
    title: 'Get your profile and food wishes ready',
    description: 'Add your delivery details and answer six playful food prompts for your Secret Santa.',
  },
  {
    icon: 'bi-shuffle',
    title: 'Wait for the secret draw',
    description: 'Once everyone is ready, the admin assigns recipients. Your recipient stays hidden during the food-choice game.',
  },
  {
    icon: 'bi-card-text',
    title: 'Reveal your first food choice',
    description: 'Like it? Accept it to see who you are buying for. Reject it and guess one name. Guess right and you skip dessert; guess wrong and you owe one.',
  },
  {
    icon: 'bi-cake2-fill',
    title: 'Choose another food option',
    description: 'After rejecting the first choice and guessing, you will see a second choice. Accept it to finish; if your guess was wrong, add your dessert. Reject it and you must take a third choice, plus one dessert and a drink or side. A dessert you already owe counts—you do not owe two.',
  },
  {
    icon: 'bi-gift-fill',
    title: 'Lock your choice and see your recipient',
    description: 'Once you accept a choice, your plan is locked and you can see your recipient and delivery details. Your choices stay saved when you come back.',
  },
]

export function OpeningSoonPage() {
  const {
    participantAccessOpensAt,
    accessScheduleError,
    refreshAccess,
  } = useAuth()
  const [now, setNow] = useState(() => Date.now())
  const [retrying, setRetrying] = useState(false)
  const openingTime = participantAccessOpensAt
    ? Date.parse(participantAccessOpensAt)
    : Number.NaN
  const isScheduled = Number.isFinite(openingTime)
  const millisecondsLeft = isScheduled ? Math.max(0, openingTime - now) : 0
  const countdown = {
    days: Math.floor(millisecondsLeft / 86_400_000),
    hours: Math.floor((millisecondsLeft / 3_600_000) % 24),
    minutes: Math.floor((millisecondsLeft / 60_000) % 60),
    seconds: Math.floor((millisecondsLeft / 1_000) % 60),
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!isScheduled) return

    let interval: number | undefined
    let timeout: number | undefined
    const startChecking = () => {
      void refreshAccess({ background: true })
      interval = window.setInterval(() => {
        void refreshAccess({ background: true })
      }, 4000)
    }
    const waitUntilOpening = () => {
      const delay = openingTime - Date.now()
      if (delay <= 0) {
        startChecking()
      } else {
        timeout = window.setTimeout(waitUntilOpening, Math.min(delay, 60_000))
      }
    }
    waitUntilOpening()

    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout)
      if (interval !== undefined) window.clearInterval(interval)
    }
  }, [isScheduled, openingTime, refreshAccess])

  async function retryAccessCheck() {
    setRetrying(true)
    try {
      await refreshAccess({ background: true })
    } finally {
      setRetrying(false)
    }
  }

  return (
    <section className="opening-page container py-4 py-md-5">
      <div className="opening-hero rounded-4 p-4 p-md-5 mb-4 text-center">
        <div className="opening-gift mx-auto mb-3" aria-hidden="true">
          <i className="bi bi-gift-fill" />
          <i className="bi bi-snow2 opening-snow opening-snow-one" />
          <i className="bi bi-snow opening-snow opening-snow-two" />
        </div>
        <span className="eyebrow">The workshop is getting ready</span>
        <h1 className="display-6 mb-3">A little holiday magic is on its way</h1>
        <p className="lead mb-0">
          The Secret Santa doors will open soon. Here’s the plan while you wait.
        </p>
      </div>

      <div className="row g-4">
        <div className="col-12 col-lg-5">
          <div className="card opening-countdown-card border-0 shadow-sm rounded-4 h-100">
            <div className="card-body p-4 p-md-5 text-center">
              <span className="eyebrow">The countdown is on</span>
              <h2 className="h4 mb-4">Your Secret Santa app opens</h2>
              {isScheduled ? (
                <>
                  <div
                    className="opening-countdown mb-4"
                    role="timer"
                    aria-label={`${countdown.days} days, ${countdown.hours} hours, ${countdown.minutes} minutes, and ${countdown.seconds} seconds remaining`}
                  >
                    {Object.entries(countdown).map(([unit, value]) => (
                      <div className="opening-time-unit" key={unit}>
                        <strong>{String(value).padStart(2, '0')}</strong>
                        <span>{unit}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mb-0 text-secondary">
                    Opens at <strong>{new Date(openingTime).toLocaleString()}</strong>
                    <span className="d-block small mt-1">Shown in your device’s local time</span>
                  </p>
                  {millisecondsLeft === 0 && (
                    <p className="text-success fw-semibold mt-3 mb-0" role="status">
                      The doors are opening now. Getting your access ready…
                    </p>
                  )}
                </>
              ) : (
                <div className="opening-unscheduled rounded-4 p-4">
                  <i className="bi bi-hourglass-split fs-2" aria-hidden="true" />
                  <p className="fw-semibold mt-2 mb-1">Opening time to be announced</p>
                  <p className="text-secondary mb-0">
                    Your countdown will appear here as soon as the admin schedules the opening.
                  </p>
                </div>
              )}
              {accessScheduleError && (
                <div className="alert alert-warning mt-4 mb-0 text-start" role="alert">
                  {accessScheduleError}
                  <button
                    className="btn btn-sm btn-outline-secondary d-block mt-2"
                    type="button"
                    disabled={retrying}
                    onClick={() => void retryAccessCheck()}
                  >
                    {retrying ? 'Checking…' : 'Retry access check'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-7">
          <div className="card opening-workflow-card border-0 shadow-sm rounded-4 h-100">
            <div className="card-body p-4 p-md-5">
              <span className="eyebrow">Your festive game plan</span>
              <h2 className="h4 mb-4">Five steps to the big reveal</h2>
              <ol className="opening-workflow list-unstyled mb-0">
                {workflow.map((step, index) => (
                  <li className="opening-workflow-step" key={step.title}>
                    <span className="opening-step-number">{index + 1}</span>
                    <span className="opening-step-icon" aria-hidden="true">
                      <i className={`bi ${step.icon}`} />
                    </span>
                    <div>
                      <h3 className="h6 mb-1">{step.title}</h3>
                      <p className="text-secondary mb-0">{step.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
