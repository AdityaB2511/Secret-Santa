import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { LoadingButton } from '../components/LoadingButton'
import { useAuth } from '../lib/AuthContext'

type ParticipantDetails = {
  is_active: boolean
  group_name: string | null
  delivery_address: string
  delivery_address_link: string | null
  city: string
  state: string
  postal_code: string
  delivery_contact_number: string
  dietary_restrictions: string
  allergies: string
}

type FoodPreferences = {
  submitted_at: string | null
  everyday_love: string
  bucket_list: string
  childhood_flashback: string
  guilty_pleasure: string
  sweet_surrender: string
  never_ever: string
}

const foodAnswerFields = [
  'everyday_love',
  'bucket_list',
  'childhood_flashback',
  'guilty_pleasure',
  'sweet_surrender',
  'never_ever',
] as const

type RelatedRow<T> = T | T[] | null

type Participant = {
  id: string
  full_name: string
  mobile_number: string
  role: string
  participant_details: RelatedRow<ParticipantDetails>
  food_preferences: RelatedRow<FoodPreferences>
}

type TestUserCredential = {
  fullName: string
  mobileNumber: string
  password: string
}

function firstRelatedRow<T>(value: RelatedRow<T>): T | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined
}

function getDetails(participant: Participant) {
  return firstRelatedRow(participant.participant_details)
}

function hasCompleteProfile(participant: Participant) {
  const details = getDetails(participant)
  if (!participant.full_name?.trim() || !details) return false
  if (details.delivery_address_link?.trim()) return true

  return Boolean(
    details.delivery_address?.trim() &&
      details.city?.trim() &&
      details.state?.trim() &&
      /^[1-9]\d{5}$/.test(details.postal_code ?? '') &&
      details.delivery_contact_number?.trim(),
  )
}

function getFoodAnswerCount(participant: Participant) {
  const answers = firstRelatedRow(participant.food_preferences)
  if (!answers) return 0

  return foodAnswerFields.filter((field) => answers[field]?.trim()).length
}

function hasCompletedFoodPersonality(participant: Participant) {
  const answers = firstRelatedRow(participant.food_preferences)
  return Boolean(answers?.submitted_at && getFoodAnswerCount(participant) === foodAnswerFields.length)
}

function toLocalDateTime(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16)
}

export function AdminPage() {
  const { user } = useAuth()
  const [participants, setParticipants] = useState<Participant[]>([])
  const [groupDrafts, setGroupDrafts] = useState<Record<string, string>>({})
  const [settings, setSettings] = useState<any>(null)
  const [assignments, setAssignments] = useState<any[]>([])
  const [fullName, setFullName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [generatedPassword, setGeneratedPassword] = useState('')
  const [passwordRecipient, setPasswordRecipient] = useState('')
  const [testUserCredentials, setTestUserCredentials] = useState<TestUserCredential[]>([])
  const [budget, setBudget] = useState('')
  const [participantAccessOpensAt, setParticipantAccessOpensAt] = useState('')
  const [drawScheduledAt, setDrawScheduledAt] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pendingAction, setPendingAction] = useState<string | null>(null)

  async function runAdminAction(action: string, operation: () => Promise<void>) {
    if (pendingAction) return
    setPendingAction(action)
    try {
      await operation()
    } catch {
      setError('The request could not be completed. Check your connection and try again.')
    } finally {
      setPendingAction(null)
    }
  }

  async function load() {
    if (!supabase) return
    const [participantResult, settingsResult, assignmentResult] = await Promise.all([
      supabase.from('profiles').select('id,full_name,mobile_number,role,participant_details(is_active,group_name,delivery_address,delivery_address_link,city,state,postal_code,delivery_contact_number,dietary_restrictions,allergies),food_preferences(submitted_at,everyday_love,bucket_list,childhood_flashback,guilty_pleasure,sweet_surrender,never_ever)').order('full_name'),
      supabase.from('game_settings').select('*').eq('id', 1).single(),
      supabase.from('assignments').select('santa_id,recipient_id'),
    ])
    setParticipants((participantResult.data ?? []) as Participant[])
    setGroupDrafts(Object.fromEntries(
      ((participantResult.data ?? []) as Participant[]).map((participant) => [
        participant.id,
        getDetails(participant)?.group_name ?? '',
      ]),
    ))
    setSettings(settingsResult.data)
    setParticipantAccessOpensAt(toLocalDateTime(settingsResult.data?.participant_access_opens_at))
    setDrawScheduledAt(toLocalDateTime(settingsResult.data?.draw_scheduled_at))
    setAssignments(assignmentResult.data ?? [])
  }

  useEffect(() => { void load() }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (settings?.budget !== null && settings?.budget !== undefined) {
      setBudget(String(settings.budget))
    }
  }, [settings])

  async function addParticipant(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setGeneratedPassword('')
    setPasswordRecipient('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('create', async () => {
      const { data, error: invokeError } = await client.functions.invoke('admin-participants', {
        body: { action: 'create', fullName, mobileNumber },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setGeneratedPassword(data.generatedPassword)
      setPasswordRecipient(fullName.trim())
      setMessage('Participant created. Share the generated password once and store it securely.')
      setFullName('')
      setMobileNumber('')
      await load()
    })
  }

  async function createTestUsers() {
    if (!window.confirm(
      'Create five active test accounts with generated mobile numbers, fake delivery details, and sample food answers? They will be included in the next draw alongside all other active participants. Use only for testing.',
    )) return

    setError('')
    setMessage('')
    setGeneratedPassword('')
    setPasswordRecipient('')
    setTestUserCredentials([])
    if (!supabase) return

    const client = supabase
    await runAdminAction('test-users', async () => {
      const { data, error: invokeError } = await client.functions.invoke<{
        testUsers: TestUserCredential[]
        warning?: string | null
      }>('admin-participants', {
        body: { action: 'createTestUsers' },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      if (!data || !Array.isArray(data.testUsers) || data.testUsers.length !== 5) {
        setError('The test account request returned incomplete credentials. Check the participant list before trying again.')
        return
      }

      setTestUserCredentials(data.testUsers)
      setMessage(
        `Created five complete test accounts. They are active and will join the next draw alongside all other active participants.${data.warning ? ` ${data.warning}` : ''}`,
      )
      await load()
    })
  }

  async function draw() {
    if (!window.confirm('Start the Secret Santa draw now?')) return
    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('draw', async () => {
      const { data, error: invokeError } = await client.functions.invoke('start-draw')
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage(`Draw completed for ${data.participantCount} active participants.`)
      await load()
    })
  }

  async function resetGame() {
    if (settings?.registration_status !== 'closed' || participantAccessIsOpen) {
      setError('Close sign-ups and participant app access before resetting the game.')
      return
    }
    if (!window.confirm(
      'Reset assignments and game progress, delete all food questionnaire answers, and clear the budget? Accounts and delivery profiles will remain. Sign-ups and participant access must be closed.',
    )) return
    if (window.prompt('Type RESET GAME to confirm') !== 'RESET GAME') return
    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('reset', async () => {
      const { error: invokeError } = await client.functions.invoke('reset-game', {
        body: { confirmation: 'RESET GAME' },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage('Game progress, food answers, and budget have been cleared. Accounts and delivery profiles remain.')
      await load()
    })
  }

  async function deleteAllParticipants() {
    if (settings?.registration_status !== 'closed' || participantAccessIsOpen) {
      setError('Close sign-ups and participant app access before deleting participants.')
      return
    }
    if (!window.confirm(
      'Permanently delete every non-admin account and its profile, delivery details, and food answers? Admin accounts and admin data will remain. The game will reset and sign-ups will reopen.',
    )) return
    if (window.prompt('Type DELETE ALL PARTICIPANTS to confirm') !== 'DELETE ALL PARTICIPANTS') return

    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('delete-participants', async () => {
      const { data, error: invokeError } = await client.functions.invoke('admin-cleanup', {
        body: { confirmation: 'DELETE ALL PARTICIPANTS' },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage(
        `Deleted ${data.deletedAccountCount} non-admin account(s). Admin accounts were preserved; sign-ups are open and participant app access is closed.`,
      )
      await load()
    })
  }

  async function toggleActive(participant: Participant) {
    if (!supabase) return
    const client = supabase
    const current = getDetails(participant)?.is_active ?? true
    await runAdminAction(`participant:${participant.id}`, async () => {
      const { error: invokeError } = await client.functions.invoke('admin-participants', {
        body: { action: 'update', participantId: participant.id, isActive: !current },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      await load()
    })
  }

  async function saveParticipantGroup(participant: Participant) {
    if (!supabase) return
    const client = supabase
    const groupName = groupDrafts[participant.id]?.trim() ?? ''
    if (groupName.length > 80) {
      setError('Group names must be 80 characters or fewer.')
      return
    }

    setError('')
    setMessage('')
    await runAdminAction(`group:${participant.id}`, async () => {
      const { error: invokeError } = await client.functions.invoke('admin-participants', {
        body: {
          action: 'update',
          participantId: participant.id,
          groupName: groupName || null,
        },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage(groupName
        ? `Saved ${participant.full_name} to the ${groupName} group.`
        : `Cleared ${participant.full_name}'s group.`)
      await load()
    })
  }

  async function resetParticipantPassword(participant: Participant) {
    if (!supabase) return
    if (!window.confirm(`Generate a new password for ${participant.full_name}?`)) return

    setError('')
    setMessage('')
    setGeneratedPassword('')
    setPasswordRecipient('')
    const client = supabase
    await runAdminAction(`password:${participant.id}`, async () => {
      const { data, error: invokeError } = await client.functions.invoke('admin-participants', {
        body: { action: 'resetPassword', participantId: participant.id },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      if (typeof data?.generatedPassword !== 'string') {
        setError('Password reset did not return a temporary password.')
        return
      }
      setGeneratedPassword(data.generatedPassword)
      setPasswordRecipient(participant.full_name)
      setMessage(`New password generated for ${participant.full_name}. Share it privately.`)
    })
  }

  async function saveBudget() {
    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('budget', async () => {
      const { error: invokeError } = await client.functions.invoke('admin-settings', {
        body: { budget },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage('Common budget saved.')
      await load()
    })
  }

  async function setRegistrationStatus(registrationStatus: 'open' | 'closed') {
    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('registration', async () => {
      const { error: invokeError } = await client.functions.invoke('admin-settings', {
        body: { registrationStatus },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage(`Participant registration ${registrationStatus}.`)
      await load()
    })
  }

  async function updateParticipantAccessSchedule(opensAt: string | null) {
    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('access', async () => {
      const { error: invokeError } = await client.functions.invoke('admin-settings', {
        body: { participantAccessOpensAt: opensAt },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage(
        opensAt === null
          ? 'Participant app access is closed until an opening time is scheduled.'
          : new Date(opensAt).getTime() <= Date.now()
            ? 'Participant app access is open.'
            : `Participant app access is scheduled for ${new Date(opensAt).toLocaleString()}.`,
      )
      await load()
    })
  }

  async function saveParticipantAccessSchedule() {
    setError('')
    if (!participantAccessOpensAt) {
      setError('Choose an opening date and time, or use Close access.')
      return
    }
    const opensAt = new Date(participantAccessOpensAt)
    if (Number.isNaN(opensAt.getTime())) {
      setError('Choose a valid opening date and time.')
      return
    }
    await updateParticipantAccessSchedule(opensAt.toISOString())
  }

  async function updateDrawSchedule(scheduledAt: string | null) {
    setError('')
    setMessage('')
    if (!supabase) return
    const client = supabase
    await runAdminAction('draw-schedule', async () => {
      const { error: invokeError } = await client.functions.invoke('admin-settings', {
        body: { drawScheduledAt: scheduledAt },
      })
      if (invokeError) {
        setError(invokeError.message)
        return
      }
      setMessage(
        scheduledAt === null
          ? 'Draw countdown cleared.'
          : `Draw countdown set for ${new Date(scheduledAt).toLocaleString()}. The draw will still need to be started manually.`,
      )
      await load()
    })
  }

  async function saveDrawSchedule() {
    setError('')
    if (!drawScheduledAt) {
      setError('Choose a draw date and time, or clear the countdown.')
      return
    }
    const scheduledAt = new Date(drawScheduledAt)
    if (Number.isNaN(scheduledAt.getTime())) {
      setError('Choose a valid draw date and time.')
      return
    }
    await updateDrawSchedule(scheduledAt.toISOString())
  }

  async function clearDrawSchedule() {
    if (!window.confirm('Clear the scheduled draw countdown? The admin can still start the draw manually.')) return
    await updateDrawSchedule(null)
  }

  const accessOpeningDate = settings?.participant_access_opens_at
    ? new Date(settings.participant_access_opens_at)
    : null
  const participantAccessIsOpen =
    accessOpeningDate !== null &&
    !Number.isNaN(accessOpeningDate.getTime()) &&
    accessOpeningDate.getTime() <= now
  const drawOpeningDate = settings?.draw_scheduled_at
    ? new Date(settings.draw_scheduled_at)
    : null
  const drawIsScheduled = drawOpeningDate !== null && !Number.isNaN(drawOpeningDate.getTime())
  const drawCanStart =
    !drawIsScheduled || (drawOpeningDate !== null && drawOpeningDate.getTime() <= now)

  const activeParticipants = participants.filter(
    (participant) => getDetails(participant)?.is_active,
  )
  const groupNames = [...new Set(
    participants
      .filter((participant) => getDetails(participant))
      .map((participant) => getDetails(participant)?.group_name?.trim())
      .filter((groupName): groupName is string => Boolean(groupName)),
  )]
  const foodPersonalityCompleteCount = activeParticipants.filter(
    hasCompletedFoodPersonality,
  ).length

  return (
    <section className="container py-4 py-md-5">
      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="row g-4">
        <div className="col-12 col-xl-4">
          <div className="card border-0 shadow-sm rounded-4">
            <div className="card-body p-4">
              <h1 className="h4 mb-3">Admin dashboard</h1>
              <h2 className="h6 text-secondary mb-2">Participant progress</h2>
              <div className="row g-2 mb-4">
                <div className="col-6">
                  <div className="status-card card h-100">
                    <div className="card-body"><strong className="h4 d-block">{participants.length}</strong><span>Registered</span></div>
                  </div>
                </div>
                <div className="col-6">
                  <div className="status-card card h-100">
                    <div className="card-body"><strong className="h4 d-block">{activeParticipants.length}</strong><span>Active</span></div>
                  </div>
                </div>
                <div className="col-6">
                  <div className="status-card card h-100">
                    <div className="card-body">
                      <strong className="h4 d-block">{foodPersonalityCompleteCount}/{activeParticipants.length}</strong>
                      <span>Food answers complete</span>
                    </div>
                  </div>
                </div>
                <div className="col-6">
                  <div className="status-card card h-100">
                    <div className="card-body">
                      <strong className="h4 d-block">
                        {activeParticipants.filter(hasCompleteProfile).length}/{activeParticipants.length}
                      </strong>
                      <span>Profiles complete</span>
                    </div>
                  </div>
                </div>
              </div>
              <form onSubmit={addParticipant}>
                <h2 className="h6">Add participant</h2>
                <input className="form-control mb-2" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                <input className="form-control mb-3" placeholder="Mobile number" type="tel" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} required />
                <LoadingButton
                  className="btn btn-primary w-100"
                  type="submit"
                  busy={pendingAction === 'create'}
                  busyLabel="Preparing their invite..."
                  disabled={Boolean(pendingAction) && pendingAction !== 'create'}
                >
                  Create and generate password
                </LoadingButton>
              </form>
              {generatedPassword && (
                <div className="alert alert-warning mt-3 mb-0">
                  <strong>
                    {passwordRecipient
                      ? `New password for ${passwordRecipient}:`
                      : 'One-time password:'}
                  </strong>
                  <code className="d-block mt-2">{generatedPassword}</code>
                </div>
              )}
              <div className="border-top mt-4 pt-3">
                <h2 className="h6">Prepare a test draw</h2>
                <p className="small text-secondary">
                  Creates five active test accounts with fake addresses and complete sample food answers. They join the next draw with every other active participant. Generated mobile numbers are for test logins only; no SMS is sent.
                </p>
                {settings?.draw_status === 'completed' && (
                  <p className="small text-warning">Reset the completed game before creating test accounts.</p>
                )}
                <LoadingButton
                  className="btn btn-outline-primary w-100"
                  type="button"
                  busy={pendingAction === 'test-users'}
                  busyLabel="Creating five test accounts..."
                  disabled={
                    settings?.draw_status === 'completed' ||
                    settings?.draw_is_in_progress ||
                    (Boolean(pendingAction) && pendingAction !== 'test-users')
                  }
                  onClick={createTestUsers}
                >
                  Add 5 test users
                </LoadingButton>
              </div>
              {testUserCredentials.length > 0 && (
                <div className="alert alert-warning mt-3 mb-0">
                  <strong>Save these test login details now.</strong>
                  <ul className="small mb-0 mt-2">
                    {testUserCredentials.map((testUser) => (
                      <li key={testUser.mobileNumber}>
                        {testUser.fullName} — {testUser.mobileNumber} / <code>{testUser.password}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="col-12 col-xl-8">
          <div className="card border-0 shadow-sm rounded-4 mb-4">
            <div className="card-body p-4">
              <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center">
                <div>
                  <h2 className="h5 mb-1">Game controls</h2>
                  <p className="text-secondary mb-0">
                    Registration: {settings?.registration_status ?? 'open'} | Participant app access: {participantAccessIsOpen ? 'open' : accessOpeningDate ? `scheduled for ${accessOpeningDate.toLocaleString()}` : 'closed'} | Draw: {settings?.draw_is_in_progress ? 'in progress' : settings?.draw_status ?? 'not_started'} | Game: {settings?.game_status ?? 'not_started'} | Budget: {settings?.budget ?? 'Not set'}
                  </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <LoadingButton
                    className={`btn ${settings?.registration_status === 'open' ? 'btn-outline-danger' : 'btn-outline-success'}`}
                    busy={pendingAction === 'registration'}
                    busyLabel="Updating sign-ups..."
                    disabled={Boolean(pendingAction) && pendingAction !== 'registration'}
                    onClick={() => void setRegistrationStatus(settings?.registration_status === 'open' ? 'closed' : 'open')}
                  >
                    {settings?.registration_status === 'open' ? 'Close sign-ups' : 'Open sign-ups'}
                  </LoadingButton>
                  <div className="d-flex flex-wrap align-items-end gap-2 w-100">
                    <div className="flex-grow-1" style={{ minWidth: '16rem' }}>
                      <label className="form-label mb-1" htmlFor="participantAccessOpensAt">
                        Participant app opening time
                      </label>
                      <input
                        id="participantAccessOpensAt"
                        className="form-control"
                        type="datetime-local"
                        value={participantAccessOpensAt}
                        onChange={(event) => setParticipantAccessOpensAt(event.target.value)}
                        disabled={Boolean(pendingAction)}
                      />
                      <div className="form-text">Uses your device’s local time.</div>
                    </div>
                    <LoadingButton
                      className="btn btn-outline-primary"
                      type="button"
                      busy={pendingAction === 'access'}
                      busyLabel="Scheduling..."
                      disabled={!settings || (Boolean(pendingAction) && pendingAction !== 'access')}
                      onClick={() => void saveParticipantAccessSchedule()}
                    >
                      Schedule opening
                    </LoadingButton>
                    <LoadingButton
                      className="btn btn-outline-success"
                      type="button"
                      busy={pendingAction === 'access'}
                      busyLabel="Opening..."
                      disabled={!settings || (Boolean(pendingAction) && pendingAction !== 'access')}
                      onClick={() => void updateParticipantAccessSchedule(new Date().toISOString())}
                    >
                      Open now
                    </LoadingButton>
                    <LoadingButton
                      className="btn btn-outline-danger"
                      type="button"
                      busy={pendingAction === 'access'}
                      busyLabel="Closing..."
                      disabled={!settings || (Boolean(pendingAction) && pendingAction !== 'access')}
                      onClick={() => {
                        if (window.confirm('Close participant app access until a new opening time is set?')) {
                          void updateParticipantAccessSchedule(null)
                        }
                      }}
                    >
                      Close access
                    </LoadingButton>
                  </div>
                  <div className="d-flex flex-wrap align-items-end gap-2 w-100 border-top pt-3">
                    <div className="flex-grow-1" style={{ minWidth: '16rem' }}>
                      <label className="form-label mb-1" htmlFor="drawScheduledAt">
                        Secret Santa draw time
                      </label>
                      <input
                        id="drawScheduledAt"
                        className="form-control"
                        type="datetime-local"
                        value={drawScheduledAt}
                        onChange={(event) => setDrawScheduledAt(event.target.value)}
                        disabled={
                          settings?.draw_status === 'completed' ||
                          settings?.draw_is_in_progress ||
                          Boolean(pendingAction)
                        }
                      />
                      <div className="form-text">
                        Uses your device’s local time. Reaching zero does not start the draw automatically.
                      </div>
                    </div>
                    <LoadingButton
                      className="btn btn-outline-primary"
                      type="button"
                      busy={pendingAction === 'draw-schedule'}
                      busyLabel="Scheduling..."
                      disabled={
                        !settings ||
                        settings?.draw_status === 'completed' ||
                        settings?.draw_is_in_progress ||
                        (Boolean(pendingAction) && pendingAction !== 'draw-schedule')
                      }
                      onClick={() => void saveDrawSchedule()}
                    >
                      Schedule draw
                    </LoadingButton>
                    <LoadingButton
                      className="btn btn-outline-danger"
                      type="button"
                      busy={pendingAction === 'draw-schedule'}
                      busyLabel="Clearing..."
                      disabled={
                        !settings ||
                        !settings?.draw_scheduled_at ||
                        settings?.draw_status === 'completed' ||
                        settings?.draw_is_in_progress ||
                        (Boolean(pendingAction) && pendingAction !== 'draw-schedule')
                      }
                      onClick={() => void clearDrawSchedule()}
                    >
                      Clear countdown
                    </LoadingButton>
                  </div>
                  <div className="input-group" style={{ maxWidth: '16rem' }}>
                    <input className="form-control" type="number" min="1" step="0.01" placeholder="Budget" value={budget} onChange={(event) => setBudget(event.target.value)} disabled={Boolean(pendingAction)} />
                    <LoadingButton
                      className="btn btn-outline-primary"
                      type="button"
                      busy={pendingAction === 'budget'}
                      busyLabel="Saving..."
                      disabled={Boolean(pendingAction) && pendingAction !== 'budget'}
                      onClick={saveBudget}
                    >
                      Save
                    </LoadingButton>
                  </div>
                  <LoadingButton
                    className="btn btn-success"
                    type="button"
                    busy={pendingAction === 'draw'}
                    busyLabel="Drawing names..."
                    disabled={
                      settings?.draw_status === 'completed' ||
                      settings?.draw_is_in_progress ||
                      !drawCanStart ||
                      Boolean(pendingAction)
                    }
                    onClick={draw}
                  >
                    Start draw
                  </LoadingButton>
                  <LoadingButton
                    className="btn btn-outline-danger"
                    type="button"
                    busy={pendingAction === 'reset'}
                    busyLabel="Resetting game..."
                    disabled={
                      settings?.registration_status !== 'closed' ||
                      participantAccessIsOpen ||
                      settings?.draw_is_in_progress ||
                      (Boolean(pendingAction) && pendingAction !== 'reset')
                    }
                    onClick={resetGame}
                  >
                    Reset game + food answers
                  </LoadingButton>
                </div>
                <p className="form-text mb-0 mt-2">
                  Close sign-ups and participant app access before resetting. This keeps accounts and delivery profiles but deletes food answers, assignments, reveals, and budget.
                </p>
              </div>
            </div>
          </div>

          <div className="card border-danger shadow-sm rounded-4 mb-4">
            <div className="card-body p-4 d-flex flex-wrap gap-3 justify-content-between align-items-center">
              <div>
                <h2 className="h5 text-danger mb-1">Delete all participants</h2>
                <p className="text-secondary mb-0">
                  Permanently removes non-admin accounts and their data. Admin accounts remain. Registration reopens after cleanup; participant app access stays closed.
                  {settings?.registration_status !== 'closed' || participantAccessIsOpen
                    ? ' Close sign-ups and participant app access first.'
                    : ''}
                </p>
              </div>
              <LoadingButton
                className="btn btn-danger"
                type="button"
                busy={pendingAction === 'delete-participants'}
                busyLabel="Deleting participant accounts..."
                disabled={
                  settings?.registration_status !== 'closed' ||
                  participantAccessIsOpen ||
                  settings?.draw_is_in_progress ||
                  Boolean(pendingAction)
                }
                onClick={deleteAllParticipants}
              >
                Delete all non-admin accounts
              </LoadingButton>
            </div>
          </div>

          <div className="card border-0 shadow-sm rounded-4">
            <div className="card-body p-4">
              <h2 className="h5 mb-3">Participants</h2>
              <p className="small text-secondary">
                Enter a shared label such as Family, Work, or Team A (up to 80 characters). Matching ignores capitalization; leave it blank for no group. Same-group recipients are avoided whenever possible.
              </p>
              <div className="table-responsive">
                <table className="table align-middle">
                  <thead><tr><th>Name</th><th>Mobile</th><th>Group</th><th>Profile status</th><th>Food status</th><th>Active</th><th>Password</th></tr></thead>
                  <tbody>
                    {participants.map((participant) => (
                      <tr key={participant.id}>
                        <td>{participant.full_name}</td>
                        <td>{participant.mobile_number}</td>
                        <td>
                          <div className="d-flex gap-2" style={{ minWidth: '14rem' }}>
                            <input
                              className="form-control form-control-sm"
                              type="text"
                              maxLength={80}
                              list="participant-group-names"
                              aria-label={`Group for ${participant.full_name}`}
                              placeholder="e.g. Family"
                              value={groupDrafts[participant.id] ?? ''}
                              disabled={
                                !getDetails(participant) ||
                                settings?.draw_status === 'completed' ||
                                settings?.draw_is_in_progress ||
                                Boolean(pendingAction)
                              }
                              onChange={(event) => setGroupDrafts((drafts) => ({
                                ...drafts,
                                [participant.id]: event.target.value,
                              }))}
                            />
                            <LoadingButton
                              className="btn btn-sm btn-outline-primary"
                              type="button"
                              busy={pendingAction === `group:${participant.id}`}
                              busyLabel="Saving..."
                              disabled={
                                !getDetails(participant) ||
                                settings?.draw_status === 'completed' ||
                                settings?.draw_is_in_progress ||
                                (Boolean(pendingAction) && pendingAction !== `group:${participant.id}`)
                              }
                              onClick={() => void saveParticipantGroup(participant)}
                            >
                              Save
                            </LoadingButton>
                          </div>
                        </td>
                        <td>
                          {hasCompleteProfile(participant) ? 'Complete' : 'Incomplete'}
                        </td>
                        <td>
                          {getFoodAnswerCount(participant)}/{foodAnswerFields.length}
                          {' '}
                          {hasCompletedFoodPersonality(participant) ? '(Complete)' : '(In progress)'}
                        </td>
                        <td>
                          <LoadingButton
                            className="btn btn-sm btn-outline-secondary"
                            type="button"
                            busy={pendingAction === `participant:${participant.id}`}
                            busyLabel="Saving..."
                            disabled={Boolean(pendingAction) && pendingAction !== `participant:${participant.id}`}
                            onClick={() => void toggleActive(participant)}
                          >
                            {getDetails(participant)?.is_active ? 'Deactivate' : 'Activate'}
                          </LoadingButton>
                        </td>
                        <td>
                          {participant.role === 'participant' || participant.id === user?.id ? (
                            <LoadingButton
                              className="btn btn-sm btn-outline-primary"
                              type="button"
                              busy={pendingAction === `password:${participant.id}`}
                              busyLabel="Resetting..."
                              disabled={Boolean(pendingAction) && pendingAction !== `password:${participant.id}`}
                              onClick={() => void resetParticipantPassword(participant)}
                            >
                              {participant.id === user?.id ? 'Reset my password' : 'Reset password'}
                            </LoadingButton>
                          ) : (
                            <span className="text-secondary">Admin account</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <datalist id="participant-group-names">
                  {groupNames.map((groupName) => <option key={groupName} value={groupName} />)}
                </datalist>
              </div>
            </div>
          </div>

          {assignments.length > 0 && (
            <div className="card border-0 shadow-sm rounded-4 mt-4">
              <div className="card-body p-4">
                <h2 className="h5">Assignment mapping</h2>
                <p className="text-secondary">{assignments.length} assignments saved.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
