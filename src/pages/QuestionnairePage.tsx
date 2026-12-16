import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { LoadingButton } from '../components/LoadingButton'

const questions = [
  ['everydayLove', 'Everyday Love', 'One food I can eat every day.'],
  ['bucketList', 'Bucket List', 'One food I have always wanted to try.'],
  ['personalityFood', 'My Personality', 'One food that describes my personality.'],
  ['neverEver', 'Never Ever', 'One food I absolutely hate.'],
] as const

export function QuestionnairePage() {
  const { user } = useAuth()
  const [answers, setAnswers] = useState({ everydayLove: '', bucketList: '', personalityFood: '', neverEver: '' })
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
        personalityFood: data?.personality_food ?? '',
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
      setError('Answer all four questions.')
      return
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const { error: saveError } = await supabase.from('food_preferences').upsert({
        user_id: user.id,
        everyday_love: answers.everydayLove.trim(),
        bucket_list: answers.bucketList.trim(),
        personality_food: answers.personalityFood.trim(),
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
              <h1 className="h3 mb-4">Four questions for your Secret Santa</h1>
              {locked && (
                <div className="alert alert-warning">Answers are locked after the draw.</div>
              )}
              {error && <div className="alert alert-danger">{error}</div>}
              {message && <div className="alert alert-success">{message}</div>}
              <form onSubmit={submit}>
                {questions.map(([field, title, description]) => (
                  <div className="mb-4" key={field}>
                    <label className="form-label fw-bold">{title}</label>
                    <div className="form-text mb-2">{description}</div>
                    <input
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
