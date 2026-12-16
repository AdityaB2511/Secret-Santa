import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { LoadingButton } from '../components/LoadingButton'

const questions = [
  {
    field: 'everydayLove',
    title: 'Everyday Love',
    tagline: 'Your ride-or-die comfort bite.',
    description: 'What could you happily eat on repeat?',
  },
  {
    field: 'bucketList',
    title: 'Bucket List',
    tagline: 'A new flavor for your foodie passport.',
    description: 'What food have you always wanted to try?',
  },
  {
    field: 'childhoodFlashback',
    title: 'Childhood Flashback',
    tagline: 'One bite, and you’re back at the family table.',
    description: 'What food brings back a favorite childhood memory?',
  },
  {
    field: 'guiltyPleasure',
    title: 'Guilty Pleasure',
    tagline: 'Your delicious little secret—no judgment.',
    description: 'What treat do you love even when you know you shouldn’t?',
  },
  {
    field: 'sweetSurrender',
    title: 'Sweet Surrender',
    tagline: 'The dessert that always wins you over.',
    description: 'What sweet treat is impossible for you to resist?',
  },
  {
    field: 'neverEver',
    title: 'Never Ever',
    tagline: 'The one food that gets a hard pass.',
    description: 'What food do you absolutely never want?',
  },
] as const

export function QuestionnairePage() {
  const { user } = useAuth()
  const [answers, setAnswers] = useState({
    everydayLove: '',
    bucketList: '',
    childhoodFlashback: '',
    guiltyPleasure: '',
    sweetSurrender: '',
    neverEver: '',
  })
  const [locked, setLocked] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return
    Promise.all([
      supabase.from('food_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('game_settings').select('draw_status').eq('id', 1).single(),
    ]).then(([preferences, settings]) => {
      const data = preferences.data
      setAnswers({
        everydayLove: data?.everyday_love ?? '',
        bucketList: data?.bucket_list ?? '',
        childhoodFlashback: data?.childhood_flashback ?? '',
        guiltyPleasure: data?.guilty_pleasure ?? '',
        sweetSurrender: data?.sweet_surrender ?? '',
        neverEver: data?.never_ever ?? '',
      })
      setLocked(settings.data?.draw_status === 'completed')
    })
  }, [user])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!supabase || !user) return
    if (Object.values(answers).some((answer) => !answer.trim())) {
      setError('Answer all six questions.')
      return
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const { error: saveError } = await supabase.from('food_preferences').upsert({
        user_id: user.id,
        everyday_love: answers.everydayLove.trim(),
        bucket_list: answers.bucketList.trim(),
        childhood_flashback: answers.childhoodFlashback.trim(),
        guilty_pleasure: answers.guiltyPleasure.trim(),
        sweet_surrender: answers.sweetSurrender.trim(),
        never_ever: answers.neverEver.trim(),
        submitted_at: now,
        updated_at: now,
      })
      if (saveError) {
        setError(saveError.message)
        return
      }
      setMessage('Your food personality has been saved.')
    } catch {
      setError('Could not save your answers. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="container py-4 py-md-5">
      <div className="row justify-content-center">
        <div className="col-12 col-lg-8">
          <div className="card border-0 shadow-sm rounded-4">
            <div className="card-body p-4 p-md-5">
              <span className="eyebrow text-success">Food personality</span>
              <h1 className="h3 mb-4">Six flavors of you</h1>
              {locked && (
                <div className="alert alert-warning">Answers are locked after the draw.</div>
              )}
              {error && <div className="alert alert-danger">{error}</div>}
              {message && <div className="alert alert-success">{message}</div>}
              <form onSubmit={submit}>
                {questions.map(({ field, title, tagline, description }, index) => (
                  <div className="mb-4" key={field}>
                    <label className="form-label fw-bold" htmlFor={`food-${field}`}>
                      <span className="question-number">{String(index + 1).padStart(2, '0')}</span>
                      {title}
                    </label>
                    <p className="question-tagline mb-1">{tagline}</p>
                    <div className="form-text mb-2">{description}</div>
                    <input
                      id={`food-${field}`}
                      className="form-control"
                      value={answers[field]}
                      disabled={locked}
                      onChange={(event) => setAnswers((current) => ({ ...current, [field]: event.target.value }))}
                      required
                    />
                  </div>
                ))}
                <LoadingButton
                  className="btn btn-primary"
                  type="submit"
                  busy={saving}
                  busyLabel="Saving your answers..."
                  disabled={locked}
                >
                  Save answers
                </LoadingButton>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
