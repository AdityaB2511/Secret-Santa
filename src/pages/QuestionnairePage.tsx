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
  const userId = user?.id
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
    if (!supabase || !userId) return
    Promise.all([
      supabase.from('food_preferences').select('*').eq('user_id', userId).maybeSingle(),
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
  }, [userId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!supabase || !userId) return

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const { error: saveError } = await supabase.from('food_preferences').upsert({
        user_id: userId,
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
              <h1 className="h3 mb-3">Six flavors of you</h1>
              <div className="questionnaire-info mb-4" role="note">
                <div className="d-flex gap-3">
                  <i className="bi bi-shuffle questionnaire-info-icon" aria-hidden="true" />
                  <div>
                    <h2 className="h6 mb-1">How the draw works</h2>
                    <p className="mb-0">
                      Follow these steps to choose a food wish and find out who you’re buying a gift for.
                    </p>
                  </div>
                </div>
                <ol className="questionnaire-flow mb-0 mt-3 ps-3">
                  <li>
                    Answer all six food questions and save your answers. You can save now and finish
                    later, but answer all six before the draw. You can change them until the draw is complete.
                  </li>
                  <li>
                    After the organizer finishes the draw, open <strong>My Secret Santa</strong> and
                    choose <strong>Reveal first food pick</strong>. Your recipient stays secret for now.
                  </li>
                  <li>
                    Look at <strong>Food Choice 1</strong>. If you like it, choose{' '}
                    <strong>Accept and lock</strong>. Your recipient will be revealed, and you’re done.
                  </li>
                  <li>
                    If you don’t want Food Choice 1, choose <strong>Reject and guess</strong>.
                    Pick one participant you think you’ll be giving your gift to. If you’re right,
                    you avoid the dessert penalty for your guess. If you’re wrong, you get that
                    penalty. Then Food Choice 2 appears.
                  </li>
                  <li>
                    Look at Food Choice 2. Choose <strong>Accept and lock</strong> to finish and
                    see your recipient. Or reject Food Choice 2 to reveal your last food choice.
                  </li>
                  <li>
                    Food Choice 3 is the last choice, and you must keep it. Lock it to see your
                    recipient. You’ll also need to add one dessert and one drink or side dish. You
                    only need one dessert, even if you got a dessert penalty for a wrong guess.
                  </li>
                </ol>
                <p className="small text-secondary mb-0 mt-2">
                  After the draw is complete, you can’t change your food answers.
                </p>
                <p className="questionnaire-secret-tip mb-0 mt-3">
                  <i className="bi bi-incognito me-2" aria-hidden="true" />
                  Mum&apos;s the word: don&apos;t discuss your answers with anyone. Keeping the
                  mystery alive could save you the biggest slice of dessert!
                </p>
              </div>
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
