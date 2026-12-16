import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { LoadingButton } from '../components/LoadingButton'

type RecipientData = {
  assigned: boolean
  recipient?: {
    name: string
    deliveryAddress: string
    city: string
    state: string
    postalCode: string
    deliveryContactNumber: string
    dietaryRestrictions: string
    allergies: string
  }
  foodPreferences?: {
    everyday_love: string
    bucket_list: string
    childhood_flashback: string
    guilty_pleasure: string
    sweet_surrender: string
    never_ever: string
  }
  spins?: Array<{ spin_number: number; selected_food_text: string; decision: string }>
  completion?: { required_food: string; additional_item: string | null; completed_at: string } | null
}

export function RecipientPage() {
  const [data, setData] = useState<RecipientData | null>(null)
  const [error, setError] = useState('')
  const [spinning, setSpinning] = useState(false)
  const [decisionPending, setDecisionPending] = useState(false)
  const [firstResult, setFirstResult] = useState<{ selectedFoodText: string } | null>(null)
  const [additionalItem, setAdditionalItem] = useState('')
  const [additionalCost, setAdditionalCost] = useState('')

  async function load() {
    setError('')
    if (!supabase) return
    const { data: result, error: invokeError } = await supabase.functions.invoke('get-recipient', {
      method: 'GET',
    })
    if (invokeError) setError(invokeError.message)
    else setData(result)
  }

  useEffect(() => { void load() }, [])

  async function spinFirst() {
    if (!supabase) return
    setSpinning(true)
    setError('')
    try {
      const { data: result, error: invokeError } = await supabase.functions.invoke('spin-wheel', {
        body: { action: 'spin_first' },
      })
      if (invokeError) setError(invokeError.message)
      else setFirstResult({ selectedFoodText: result.selectedFoodText })
    } catch {
      setError('The wheel could not connect. Please try again.')
    } finally {
      setSpinning(false)
    }
  }

  async function decideFirst(decision: 'accepted' | 'rejected') {
    if (!supabase) return
    setError('')
    setDecisionPending(true)
    try {
      const { error: invokeError } = await supabase.functions.invoke('spin-wheel', {
        body: { action: 'decide_first', decision },
      })
      if (invokeError) setError(invokeError.message)
      else await load()
    } catch {
      setError('Could not save your choice. Please try again.')
    } finally {
      setDecisionPending(false)
    }
  }

  async function spinSecond() {
    if (!supabase) return
    if (!additionalItem.trim()) {
      setError('Enter the additional item for the rejection penalty.')
      return
    }
    setSpinning(true)
    setError('')
    try {
      const { error: invokeError } = await supabase.functions.invoke('spin-wheel', {
        body: {
          action: 'spin_second',
          additionalItem: additionalItem,
          additionalItemCost: additionalCost ? Number(additionalCost) : undefined,
        },
      })
      if (invokeError) setError(invokeError.message)
      else await load()
    } catch {
      setError('Could not save your final pick. Please try again.')
    } finally {
      setSpinning(false)
    }
  }

  if (!data) {
    return (
      <div className="d-flex justify-content-center py-5">
        <div className="spinner-border text-success" />
      </div>
    )
  }

  if (!data.assigned) {
    return (
      <section className="container py-5 text-center">
        <div className="auth-icon mx-auto mb-3"><i className="bi bi-gift" /></div>
        <h1 className="h3">Assignment not ready</h1>
        <p className="text-secondary">Your recipient will appear after the admin completes the draw.</p>
      </section>
    )
  }

  const recipient = data.recipient!
  const firstSpin = data.spins?.find((spin) => spin.spin_number === 1)
  const secondSpin = data.spins?.find((spin) => spin.spin_number === 2)
  const resultForDecision = firstResult?.selectedFoodText ?? (firstSpin?.decision === 'pending' ? firstSpin.selected_food_text : null)
  const rejected = firstSpin?.decision === 'rejected'

  return (
    <section className="container py-4 py-md-5">
      {error && <div className="alert alert-danger">{error}</div>}
      {data.completion ? (
        <div className="card border-0 shadow-sm rounded-4 text-center">
          <div className="card-body p-4 p-md-5">
            <div className="auth-icon mx-auto mb-3"><i className="bi bi-check-lg" /></div>
            <h1 className="h3">Your Secret Santa choices are final</h1>
            <p className="text-secondary">Required surprise item</p>
            <h2 className="h4 text-success">{data.completion.required_food}</h2>
            {data.completion.additional_item && (
              <>
                <p className="text-secondary mt-4 mb-1">Penalty item</p>
                <h3 className="h5">{data.completion.additional_item}</h3>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="hero-panel rounded-4 p-4 p-md-5 mb-4">
            <span className="eyebrow">Your assigned recipient</span>
            <h1 className="display-6">{recipient.name}</h1>
            <p className="mb-0">Plan a thoughtful surprise within the common budget.</p>
          </div>

          <div className="row g-4">
            <div className="col-12 col-lg-7">
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-4">
                  <h2 className="h5">Their food story</h2>
                  {data.foodPreferences && (
                    <dl className="mt-3 mb-0">
                      <dt>Everyday Love</dt><dd>{data.foodPreferences.everyday_love}</dd>
                      <dt>Bucket List</dt><dd>{data.foodPreferences.bucket_list}</dd>
                      <dt>Childhood Flashback</dt><dd>{data.foodPreferences.childhood_flashback}</dd>
                      <dt>Guilty Pleasure</dt><dd>{data.foodPreferences.guilty_pleasure}</dd>
                      <dt>Sweet Surrender</dt><dd>{data.foodPreferences.sweet_surrender}</dd>
                      <dt>Never Ever</dt><dd>{data.foodPreferences.never_ever}</dd>
                      <dt>Dietary restrictions</dt><dd>{recipient.dietaryRestrictions || 'None stated'}</dd>
                      <dt>Allergies</dt><dd>{recipient.allergies || 'None stated'}</dd>
                    </dl>
                  )}
                </div>
              </div>
            </div>
            <div className="col-12 col-lg-5">
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-4">
                  <h2 className="h5">Delivery details</h2>
                  <address className="mt-3 mb-0">
                    {recipient.deliveryAddress}<br />
                    {recipient.city}, {recipient.state} {recipient.postalCode}<br />
                    {recipient.deliveryContactNumber}
                  </address>
                </div>
              </div>
            </div>
          </div>

          <div className="card border-0 shadow-sm rounded-4 mt-4">
            <div className="card-body p-4 text-center">
              <h2 className="h4">Food wheel</h2>
              <p className="text-secondary">
                Rejecting the first spin requires exactly one compulsory second spin and one additional item.
              </p>
              {!firstSpin && (
                <LoadingButton
                  className="btn btn-primary btn-lg"
                  type="button"
                  busy={spinning}
                  busyLabel="The wheel is choosing..."
                  onClick={spinFirst}
                >
                  <i className="bi bi-arrow-repeat me-2" aria-hidden="true" />
                  Spin the wheel
                </LoadingButton>
              )}
              {resultForDecision && (
                <div className="mt-3">
                  <span className="text-secondary d-block">Selected food</span>
                  <strong className="display-6">{resultForDecision}</strong>
                  <div className="d-flex justify-content-center gap-2 mt-3">
                    <LoadingButton
                      className="btn btn-success"
                      type="button"
                      busy={decisionPending}
                      busyLabel="Saving choice..."
                      onClick={() => decideFirst('accepted')}
                    >
                      Accept
                    </LoadingButton>
                    <LoadingButton
                      className="btn btn-outline-danger"
                      type="button"
                      busy={decisionPending}
                      busyLabel="Saving choice..."
                      onClick={() => decideFirst('rejected')}
                    >
                      Reject
                    </LoadingButton>
                  </div>
                </div>
              )}
              {rejected && !secondSpin && (
                <div className="mt-4 mx-auto" style={{ maxWidth: '32rem' }}>
                  <label className="form-label fw-bold">Additional item</label>
                  <input className="form-control mb-2" value={additionalItem} onChange={(e) => setAdditionalItem(e.target.value)} placeholder="Safe item of your choice" />
                  <label className="form-label">Additional item cost</label>
                  <input className="form-control mb-3" type="number" min="0" step="0.01" value={additionalCost} onChange={(e) => setAdditionalCost(e.target.value)} />
                  <LoadingButton
                    className="btn btn-primary"
                    type="button"
                    busy={spinning}
                    busyLabel="Wrapping up your final pick..."
                    onClick={spinSecond}
                  >
                    <i className="bi bi-arrow-repeat me-2" aria-hidden="true" />
                    Spin compulsory second time
                  </LoadingButton>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
