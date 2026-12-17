import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { LoadingButton } from '../components/LoadingButton'

type FoodType = 'everyday_love' | 'bucket_list' | 'childhood_flashback'

type SpinEvent = {
  spin_number: number
  selected_food_type: FoodType
  selected_food_text: string
  decision: 'pending' | 'accepted' | 'rejected' | 'compulsory'
  guess_correct: boolean | null
}

type GameCompletion = {
  required_food: string
  required_food_type: FoodType
  additional_item: string | null
  dessert_item: string | null
  side_or_beverage: string | null
  guess_correct: boolean | null
  completed_at: string
}

type GuessOption = { id: string; name: string }

type RecipientData = {
  assigned: boolean
  recipient?: {
    name: string
    deliveryAddress: string
    deliveryAddressLink: string | null
    city: string
    state: string
    postalCode: string
    deliveryContactNumber: string
    dietaryRestrictions: string
    allergies: string
  }
  spins: SpinEvent[]
  completion: GameCompletion | null
  guessOptions?: GuessOption[]
  dessertRecommendation?: string | null
}

const foodLabels: Record<FoodType, string> = {
  everyday_love: 'Everyday Love',
  bucket_list: 'Bucket List',
  childhood_flashback: 'Childhood Flashback',
}

const revealDuration = 1500

export function RecipientPage() {
  const [data, setData] = useState<RecipientData | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [error, setError] = useState(
    supabase ? '' : 'Supabase is not configured. Add the public environment variables.',
  )
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [animatingChoice, setAnimatingChoice] = useState<number | null>(null)
  const [revealingRecipient, setRevealingRecipient] = useState(false)
  const [guessRecipientId, setGuessRecipientId] = useState('')
  const [dessert, setDessert] = useState('')
  const [sideOrBeverage, setSideOrBeverage] = useState('')

  async function load() {
    if (!supabase) return

    const { data: result, error: invokeError } = await supabase.functions.invoke<RecipientData>(
      'get-recipient',
      { method: 'GET' },
    )
    if (invokeError) {
      setError(invokeError.message)
    } else {
      setData(result)
      setError('')
    }
    setLoading(false)
  }

  useEffect(() => { void load() }, [])

  const spins = data?.spins ?? []
  const firstSpin = spins.find((spin) => spin.spin_number === 1)
  const secondSpin = spins.find((spin) => spin.spin_number === 2)
  const thirdSpin = spins.find((spin) => spin.spin_number === 3)

  async function runAction(
    action: string,
    params: {
      guessRecipientId?: string
      dessert?: string
      sideOrBeverage?: string
    } = {},
  ) {
    if (!supabase || busyAction) return

    if (action === 'accept_second' && firstSpin?.guess_correct === false && !params.dessert?.trim()) {
      setError('Enter the dessert owed for the incorrect guess.')
      return
    }
    if (action === 'complete_third') {
      if (!params.dessert?.trim()) {
        setError('Enter the dessert you will order.')
        return
      }
      if (!params.sideOrBeverage?.trim()) {
        setError('Enter the beverage or side dish you will order.')
        return
      }
    }

    setBusyAction(action)
    setError('')
    try {
      const { data: result, error: invokeError } = await supabase.functions.invoke<{
        completed?: boolean
        requiresGuess?: boolean
        guessCorrect?: boolean
        spinNumber?: number
        foodType?: FoodType
        foodText?: string
      }>('spin-wheel', {
        body: {
          action,
          guessRecipientId: params.guessRecipientId,
          dessert: params.dessert,
          sideOrBeverage: params.sideOrBeverage,
        },
      })

      if (invokeError) {
        const message = invokeError.message
        await load()
        setError(message)
        return
      }
      if (!result) {
        setError('The game returned an empty response. Your saved progress has been reloaded.')
        await load()
        return
      }

      if (result.completed) {
        setRevealingRecipient(true)
        await new Promise<void>((resolve) => window.setTimeout(resolve, revealDuration))
        setRevealingRecipient(false)
        await load()
        return
      }

      if (result.spinNumber && result.foodText) {
        setAnimatingChoice(result.spinNumber)
        await new Promise<void>((resolve) => window.setTimeout(resolve, revealDuration))
        setAnimatingChoice(null)
      }

      setGuessRecipientId('')
      await load()
    } catch {
      await load()
      setError('Could not save your Secret Santa choice. Please try again.')
    } finally {
      setAnimatingChoice(null)
      setBusyAction(null)
    }
  }

  if (loading) {
    return (
      <div className="d-flex justify-content-center py-5">
        <div className="spinner-border text-success" role="status">
          <span className="visually-hidden">Loading your Secret Santa game</span>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <section className="container py-5">
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <button className="btn btn-outline-success" type="button" onClick={() => void load()}>
          Retry
        </button>
      </section>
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

  if (revealingRecipient) {
    return (
      <section className="container py-4 py-md-5">
        <div className="recipient-curtain-stage rounded-4 p-4 p-md-5 text-center" role="status" aria-live="polite">
          <div className="curtain-reveal" aria-hidden="true">
            <div className="curtain-panel curtain-panel-left"><i className="bi bi-stars" /></div>
            <div className="curtain-panel curtain-panel-right"><i className="bi bi-gift-fill" /></div>
          </div>
          <p className="fw-semibold mb-0">The mystery is yours to unwrap…</p>
        </div>
      </section>
    )
  }

  if (data.completion) {
    const recipient = data.recipient
    const dessertItem = data.completion.dessert_item
    const sideItem = data.completion.side_or_beverage
    const legacyItem = !dessertItem && !sideItem ? data.completion.additional_item : null

    return (
      <section className="container py-4 py-md-5">
        <div className="final-reveal-hero rounded-4 p-4 p-md-5 mb-4 text-center">
          <div className="final-reveal-icon mx-auto mb-3" aria-hidden="true">
            <i className="bi bi-stars" />
          </div>
          <span className="eyebrow">The surprise is locked</span>
          <h1 className="display-6 mb-2">Your Secret Santa plan is ready</h1>
          <p className="lead mb-0">Your choices are saved and will stay the same whenever you return.</p>
        </div>

        <div className="row g-4">
          <div className="col-12 col-lg-5">
            <div className="card reveal-summary-card border-0 shadow-sm rounded-4 h-100">
              <div className="card-body p-4 p-md-5">
                <span className="eyebrow">Your locked-in order</span>
                <h2 className="h4 mb-3">Food choice</h2>
                <div className="locked-food-item mb-4">
                  <span>{foodLabels[data.completion.required_food_type]}</span>
                  <strong>{data.completion.required_food}</strong>
                </div>
                {dessertItem && (
                  <div className="locked-penalty-item">
                    <i className="bi bi-cake2-fill" aria-hidden="true" />
                    <div><span>Dessert</span><strong>{dessertItem}</strong></div>
                  </div>
                )}
                {sideItem && (
                  <div className="locked-penalty-item">
                    <i className="bi bi-cup-straw" aria-hidden="true" />
                    <div><span>Beverage or side dish</span><strong>{sideItem}</strong></div>
                  </div>
                )}
                {legacyItem && (
                  <div className="locked-penalty-item">
                    <i className="bi bi-gift" aria-hidden="true" />
                    <div><span>Previously locked extra item</span><strong>{legacyItem}</strong></div>
                  </div>
                )}
                {data.completion.guess_correct !== null && (
                  <p className="small text-secondary mt-4 mb-0">
                    {data.completion.guess_correct
                      ? 'You guessed your recipient correctly.'
                      : 'Your dessert penalty came from the incorrect recipient guess.'}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="col-12 col-lg-7">
            {recipient && (
              <div className="card reveal-recipient-card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-4 p-md-5">
                  <span className="eyebrow">Recipient revealed</span>
                  <h2 className="h3 mb-4">{recipient.name}</h2>
                  <h3 className="h6">Delivery details</h3>
                  <address className="mb-4">
                    {recipient.deliveryAddress && <div>{recipient.deliveryAddress}</div>}
                    {[recipient.city, recipient.state, recipient.postalCode].some(Boolean) && (
                      <div>{[recipient.city, recipient.state, recipient.postalCode].filter(Boolean).join(', ')}</div>
                    )}
                    {recipient.deliveryContactNumber && <div>{recipient.deliveryContactNumber}</div>}
                  </address>
                  {recipient.deliveryAddressLink && (
                    <div className="alert alert-info">
                      <a
                        href={recipient.deliveryAddressLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open delivery link
                      </a>
                      <p className="small mb-0 mt-2">
                        If this is a one-time delivery-service link, it may expire after 24 hours. If it no longer works, ask the sender to share a fresh link.
                      </p>
                    </div>
                  )}
                  <div className="row g-3">
                    <div className="col-12 col-sm-6">
                      <h3 className="h6">Dietary restrictions</h3>
                      <p className="text-secondary mb-0">{recipient.dietaryRestrictions || 'None stated'}</p>
                    </div>
                    <div className="col-12 col-sm-6">
                      <h3 className="h6">Allergies</h3>
                      <p className="text-secondary mb-0">{recipient.allergies || 'None stated'}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    )
  }

  if (error && !firstSpin) {
    return (
      <section className="container py-5">
        <div className="alert alert-danger" role="alert">{error}</div>
        <button className="btn btn-outline-success" type="button" onClick={() => void load()}>
          Retry
        </button>
      </section>
    )
  }

  const isGuessing = firstSpin?.decision === 'rejected' && firstSpin.guess_correct === null
  const currentChoice = isGuessing || animatingChoice
    ? null
    : thirdSpin ?? secondSpin ?? firstSpin
  const currentChoiceNumber = animatingChoice ?? currentChoice?.spin_number ?? (isGuessing ? 2 : 1)
  const dessertOwedFromGuess = firstSpin?.guess_correct === false
  const guessOutcomeKnown = firstSpin?.guess_correct !== null &&
    firstSpin?.guess_correct !== undefined

  return (
    <section className="container py-4 py-md-5">
      {error && <div className="alert alert-danger" role="alert">{error}</div>}

      <div className="mystery-hero rounded-4 p-4 p-md-5 mb-4 text-center">
        <div className="mystery-hero-gift mx-auto mb-3" aria-hidden="true">
          <i className="bi bi-gift-fill" />
          <i className="bi bi-snow2 mystery-snow mystery-snow-one" />
          <i className="bi bi-snow mystery-snow mystery-snow-two" />
        </div>
        <span className="eyebrow">A surprise is waiting</span>
        <h1 className="display-6 mb-2">Your Secret Santa reveal</h1>
        <p className="lead mb-0">Reveal a food wish, make your choice, and unlock who it’s for.</p>
      </div>

      <div className="card mystery-game-card border-0 shadow-sm rounded-4">
        <div className="card-body p-4 p-md-5 text-center">
          <div className="choice-progress mb-4" aria-label="Three food choices">
            {[1, 2, 3].map((choice) => (
              <span
                key={choice}
                className={choice <= (currentChoiceNumber ?? 1) ? 'is-current' : ''}
              >
                {choice}
              </span>
            ))}
          </div>

          {animatingChoice ? (
            <div className="mystery-shuffle-stage" role="status" aria-live="polite">
              <div className="shuffle-cards" aria-hidden="true">
                <div className="shuffle-card shuffle-card-back"><i className="bi bi-snow2" /></div>
                <div className="shuffle-card shuffle-card-middle"><i className="bi bi-stars" /></div>
                <div className="shuffle-card shuffle-card-front"><i className="bi bi-gift-fill" /></div>
              </div>
              <p className="fw-semibold mb-0">
                {animatingChoice === 1
                  ? 'Unwrapping your first food wish…'
                  : animatingChoice === 2
                    ? 'Shuffling the next surprise…'
                    : 'One last card is on its way…'}
              </p>
            </div>
          ) : !firstSpin ? (
            <div className="mystery-intro">
              <div className="mystery-card-back mx-auto mb-4" aria-hidden="true">
                <i className="bi bi-question-lg" />
              </div>
              <h2 className="h3">Your first food wish is wrapped</h2>
              <p className="text-secondary mx-auto mb-4" style={{ maxWidth: '34rem' }}>
                Open one card to reveal a food answer from your mystery recipient. Their identity stays secret for now.
              </p>
              <LoadingButton
                className="btn btn-primary btn-lg px-4"
                type="button"
                busy={busyAction === 'reveal_first'}
                busyLabel="The elves are shuffling..."
                disabled={Boolean(busyAction)}
                onClick={() => void runAction('reveal_first')}
              >
                <i className="bi bi-envelope-open-fill me-2" aria-hidden="true" />
                Reveal first food pick
              </LoadingButton>
            </div>
          ) : currentChoice ? (
            <div className="revealed-choice">
              <span className="eyebrow">Choice {currentChoice.spin_number}</span>
              <h2 className="h4 mb-3">
                {currentChoice.spin_number === 3 ? 'Your compulsory final food wish' : 'A food wish from your recipient'}
              </h2>
              <article className="food-reveal-card mx-auto mb-4">
                <div className="food-reveal-ribbon">
                  <i className="bi bi-stars me-2" aria-hidden="true" />
                  {foodLabels[currentChoice.selected_food_type]}
                </div>
                <p className="food-reveal-text mb-0">{currentChoice.selected_food_text}</p>
              </article>

              {currentChoice.spin_number === 1 && currentChoice.decision === 'pending' && (
                <div className="d-flex flex-wrap justify-content-center gap-2">
                  <LoadingButton
                    className="btn btn-success btn-lg"
                    type="button"
                    busy={busyAction === 'accept_first'}
                    busyLabel="Locking your choice..."
                    disabled={Boolean(busyAction)}
                    onClick={() => void runAction('accept_first')}
                  >
                    <i className="bi bi-check-circle me-2" aria-hidden="true" />
                    Accept and lock
                  </LoadingButton>
                  <LoadingButton
                    className="btn btn-outline-danger btn-lg"
                    type="button"
                    busy={busyAction === 'reject_first'}
                    busyLabel="Opening the guessing game..."
                    disabled={Boolean(busyAction)}
                    onClick={() => void runAction('reject_first')}
                  >
                    <i className="bi bi-arrow-return-right me-2" aria-hidden="true" />
                    Reject and guess
                  </LoadingButton>
                </div>
              )}

              {currentChoice.spin_number === 2 && currentChoice.decision === 'pending' && (
                <>
                  {guessOutcomeKnown && (
                    <div className={`alert ${firstSpin?.guess_correct ? 'alert-success' : 'alert-warning'} mx-auto mt-3`} style={{ maxWidth: '34rem' }} role="status">
                      {firstSpin?.guess_correct
                        ? 'A perfect guess! You’ve avoided the dessert penalty.'
                        : 'Not quite! A dessert is now part of your surprise.'}
                    </div>
                  )}
                  {dessertOwedFromGuess && (
                    <div className="mx-auto mt-4" style={{ maxWidth: '30rem' }}>
                      <label className="form-label fw-semibold" htmlFor="secondChoiceDessert">
                        Your dessert penalty
                      </label>
                      <input
                        id="secondChoiceDessert"
                        className="form-control mb-3"
                        maxLength={160}
                        value={dessert}
                        onChange={(event) => {
                          setDessert(event.target.value)
                          setError('')
                        }}
                        placeholder="What dessert will you order?"
                      />
                    </div>
                  )}
                  <div className="d-flex flex-wrap justify-content-center gap-2 mt-3">
                    <LoadingButton
                      className="btn btn-success btn-lg"
                      type="button"
                      busy={busyAction === 'accept_second'}
                      busyLabel="Locking your choice..."
                      disabled={Boolean(busyAction)}
                      onClick={() => void runAction('accept_second', {
                        dessert: dessertOwedFromGuess ? dessert : undefined,
                      })}
                    >
                      <i className="bi bi-check-circle me-2" aria-hidden="true" />
                      Accept and lock
                    </LoadingButton>
                    <LoadingButton
                      className="btn btn-outline-danger btn-lg"
                      type="button"
                      busy={busyAction === 'reject_second'}
                      busyLabel="Revealing the final card..."
                      disabled={Boolean(busyAction)}
                      onClick={() => void runAction('reject_second')}
                    >
                      <i className="bi bi-arrow-return-right me-2" aria-hidden="true" />
                      Reject and reveal choice 3
                    </LoadingButton>
                  </div>
                </>
              )}

              {currentChoice.spin_number === 3 && currentChoice.decision === 'compulsory' && (
                <form
                  className="penalty-entry mx-auto mt-4 text-start"
                  style={{ maxWidth: '34rem' }}
                  onSubmit={(event) => {
                    event.preventDefault()
                    void runAction('complete_third', { dessert, sideOrBeverage })
                  }}
                >
                  <p className="alert alert-warning">
                    Choice 3 is compulsory. One dessert is owed, plus a beverage or side dish.
                    {dessertOwedFromGuess && ' Your dessert penalty carries forward; it does not stack.'}
                  </p>
                  {data.dessertRecommendation && (
                    <div className="alert alert-info" role="note">
                      <strong>Dessert idea from Sweet Surrender:</strong>{' '}
                      {data.dessertRecommendation}
                    </div>
                  )}
                  <label className="form-label fw-semibold" htmlFor="finalDessert">
                    Dessert you will order
                  </label>
                  <input
                    id="finalDessert"
                    className="form-control mb-3"
                    maxLength={160}
                    required
                    value={dessert}
                    onChange={(event) => {
                      setDessert(event.target.value)
                      setError('')
                    }}
                    placeholder="Enter a dessert"
                  />
                  <label className="form-label fw-semibold" htmlFor="finalSideOrBeverage">
                    Beverage or side dish you will order
                  </label>
                  <input
                    id="finalSideOrBeverage"
                    className="form-control mb-3"
                    maxLength={160}
                    required
                    value={sideOrBeverage}
                    onChange={(event) => {
                      setSideOrBeverage(event.target.value)
                      setError('')
                    }}
                    placeholder="Enter a beverage or side dish"
                  />
                  <div className="text-center">
                    <LoadingButton
                      className="btn btn-success btn-lg"
                      type="submit"
                      busy={busyAction === 'complete_third'}
                      busyLabel="Locking your Secret Santa plan..."
                      disabled={Boolean(busyAction)}
                    >
                      <i className="bi bi-lock-fill me-2" aria-hidden="true" />
                      Lock choice 3 and reveal recipient
                    </LoadingButton>
                  </div>
                </form>
              )}
            </div>
          ) : isGuessing ? (
            <div className="guess-stage mx-auto" style={{ maxWidth: '34rem' }}>
              <div className="guess-avatar mx-auto mb-3" aria-hidden="true">
                <i className="bi bi-person-question" />
              </div>
              <span className="eyebrow">One guess only</span>
              <h2 className="h3 mb-3">Who is your Secret Santa recipient?</h2>
              <p className="text-secondary">
                Guess correctly to avoid the dessert penalty. Your recipient stays secret until your final choice is locked.
              </p>
              {!data.guessOptions?.length && (
                <div className="alert alert-warning" role="status">
                  No recipient names are available to guess. Please contact the organizer.
                </div>
              )}
              <label className="form-label fw-semibold visually-hidden" htmlFor="recipientGuess">
                Guess your recipient
              </label>
              <select
                id="recipientGuess"
                className="form-select form-select-lg mb-3"
                value={guessRecipientId}
                disabled={Boolean(busyAction) || !data.guessOptions?.length}
                onChange={(event) => setGuessRecipientId(event.target.value)}
              >
                <option value="">Choose a name…</option>
                {(data.guessOptions ?? []).map((option) => (
                  <option value={option.id} key={option.id}>{option.name}</option>
                ))}
              </select>
              <LoadingButton
                className="btn btn-primary btn-lg"
                type="button"
                busy={busyAction === 'submit_guess'}
                busyLabel="Checking your guess and shuffling..."
                disabled={!guessRecipientId || Boolean(busyAction)}
                onClick={() => void runAction('submit_guess', { guessRecipientId })}
              >
                Lock my guess
              </LoadingButton>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
