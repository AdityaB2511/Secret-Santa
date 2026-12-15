import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

type Participant = {
  id: string
  full_name: string
  mobile_number: string
  role: string
  participant_details: Array<{ is_active: boolean; delivery_address: string; postal_code: string; dietary_restrictions: string; allergies: string }>
  food_preferences: Array<{ submitted_at: string | null }>
}

export function AdminPage() {
  const [participants, setParticipants] = useState<Participant[]>([])
  const [settings, setSettings] = useState<any>(null)
  const [assignments, setAssignments] = useState<any[]>([])
  const [fullName, setFullName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [generatedPassword, setGeneratedPassword] = useState('')
  const [budget, setBudget] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function load() {
    if (!supabase) return
    const [participantResult, settingsResult, assignmentResult] = await Promise.all([
      supabase.from('profiles').select('id,full_name,mobile_number,role,participant_details(is_active,delivery_address,postal_code,dietary_restrictions,allergies),food_preferences(submitted_at)').order('full_name'),
      supabase.from('game_settings').select('*').eq('id', 1).single(),
      supabase.from('assignments').select('santa_id,recipient_id'),
    ])
    setParticipants((participantResult.data ?? []) as Participant[])
    setSettings(settingsResult.data)
    setAssignments(assignmentResult.data ?? [])
  }

  useEffect(() => { void load() }, [])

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
    if (!supabase) return
    const { data, error: invokeError } = await supabase.functions.invoke('admin-participants', {
      body: { action: 'create', fullName, mobileNumber },
    })
    if (invokeError) {
      setError(invokeError.message)
      return
    }
    setGeneratedPassword(data.generatedPassword)
    setMessage('Participant created. Share the generated password once and store it securely.')
    setFullName('')
    setMobileNumber('')
    await load()
  }

  async function draw() {
    if (!window.confirm('Start the Secret Santa draw now?')) return
    setError('')
    setMessage('')
    if (!supabase) return
    const { data, error: invokeError } = await supabase.functions.invoke('start-draw')
    if (invokeError) {
      setError(invokeError.message)
      return
    }
    setMessage(`Draw completed for ${data.participantCount} active participants.`)
    await load()
  }

  async function resetGame() {
    if (!window.confirm('Reset the entire game, assignments, and spin history?')) return
    if (window.prompt('Type RESET GAME to confirm') !== 'RESET GAME') return
    setError('')
    if (!supabase) return
    const { error: invokeError } = await supabase.functions.invoke('reset-game', {
      body: { confirmation: 'RESET GAME' },
    })
    if (invokeError) setError(invokeError.message)
    else {
      setMessage('The game has been reset.')
      await load()
    }
  }

  async function toggleActive(participant: Participant) {
    if (!supabase) return
    const current = participant.participant_details?.[0]?.is_active ?? true
    const { error: invokeError } = await supabase.functions.invoke('admin-participants', {
      body: { action: 'update', participantId: participant.id, isActive: !current },
    })
    if (invokeError) setError(invokeError.message)
    else await load()
  }

  async function saveBudget() {
    setError('')
    setMessage('')
    if (!supabase) return
    const { error: invokeError } = await supabase.functions.invoke('admin-settings', {
      body: { budget },
    })
    if (invokeError) setError(invokeError.message)
    else {
      setMessage('Common budget saved.')
      await load()
    }
  }

  async function setRegistrationStatus(registrationStatus: 'open' | 'closed') {
    setError('')
    setMessage('')
    if (!supabase) return
    const { error: invokeError } = await supabase.functions.invoke('admin-settings', {
      body: { registrationStatus },
    })
    if (invokeError) setError(invokeError.message)
    else {
      setMessage(`Participant registration ${registrationStatus}.`)
      await load()
    }
  }

  async function setParticipantLoginEnabled(participantLoginEnabled: boolean) {
    setError('')
    setMessage('')
    if (!supabase) return
    const { error: invokeError } = await supabase.functions.invoke('admin-settings', {
      body: { participantLoginEnabled },
    })
    if (invokeError) setError(invokeError.message)
    else {
      setMessage(`Participant sign-in ${participantLoginEnabled ? 'enabled' : 'disabled'}.`)
      await load()
    }
  }

  return (
    <section className="container py-4 py-md-5">
      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="row g-4">
        <div className="col-12 col-xl-4">
          <div className="card border-0 shadow-sm rounded-4">
            <div className="card-body p-4">
              <h1 className="h4 mb-3">Admin dashboard</h1>
              <div className="row g-2 mb-4">
                <div className="col-6">
                  <div className="status-card card h-100">
                    <div className="card-body"><strong className="h4 d-block">{participants.length}</strong><span>Registered</span></div>
                  </div>
                </div>
                <div className="col-6">
                  <div className="status-card card h-100">
                    <div className="card-body"><strong className="h4 d-block">{participants.filter((p) => p.participant_details?.[0]?.is_active).length}</strong><span>Active</span></div>
                  </div>
                </div>
              </div>
              <form onSubmit={addParticipant}>
                <h2 className="h6">Add participant</h2>
                <input className="form-control mb-2" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                <input className="form-control mb-3" placeholder="Mobile number" type="tel" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} required />
                <button className="btn btn-primary w-100">Create and generate password</button>
              </form>
              {generatedPassword && (
                <div className="alert alert-warning mt-3 mb-0">
                  <strong>One-time password:</strong><code className="d-block mt-2">{generatedPassword}</code>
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
                    Registration: {settings?.registration_status ?? 'open'} | Participant login: {settings?.participant_login_enabled ? 'enabled' : 'disabled'} | Draw: {settings?.draw_status ?? 'not_started'} | Game: {settings?.game_status ?? 'not_started'} | Budget: {settings?.budget ?? 'Not set'}
                  </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    className={`btn ${settings?.participant_login_enabled ? 'btn-outline-danger' : 'btn-outline-success'}`}
                    disabled={!settings}
                    onClick={() => void setParticipantLoginEnabled(!settings?.participant_login_enabled)}
                  >
                    {settings?.participant_login_enabled ? 'Disable participant login' : 'Enable participant login'}
                  </button>
                  <button
                    className={`btn ${settings?.registration_status === 'open' ? 'btn-outline-danger' : 'btn-outline-success'}`}
                    onClick={() => void setRegistrationStatus(settings?.registration_status === 'open' ? 'closed' : 'open')}
                  >
                    {settings?.registration_status === 'open' ? 'Close sign-ups' : 'Open sign-ups'}
                  </button>
                  <div className="input-group" style={{ maxWidth: '16rem' }}>
                    <input className="form-control" type="number" min="1" step="0.01" placeholder="Budget" value={budget} onChange={(event) => setBudget(event.target.value)} />
                    <button className="btn btn-outline-primary" onClick={saveBudget}>Save</button>
                  </div>
                  <button className="btn btn-success" disabled={settings?.draw_status === 'completed'} onClick={draw}>Start draw</button>
                  <button className="btn btn-outline-danger" onClick={resetGame}>Reset game</button>
                </div>
              </div>
            </div>
          </div>

          <div className="card border-0 shadow-sm rounded-4">
            <div className="card-body p-4">
              <h2 className="h5 mb-3">Participants</h2>
              <div className="table-responsive">
                <table className="table align-middle">
                  <thead><tr><th>Name</th><th>Mobile</th><th>Profile status</th><th>Food status</th><th>Active</th></tr></thead>
                  <tbody>
                    {participants.map((participant) => (
                      <tr key={participant.id}>
                        <td>{participant.full_name}</td>
                        <td>{participant.mobile_number}</td>
                        <td>{participant.participant_details?.[0]?.delivery_address ? 'Complete' : 'Incomplete'}</td>
                        <td>{participant.food_preferences?.[0]?.submitted_at ? 'Submitted' : 'Pending'}</td>
                        <td>
                          <button className="btn btn-sm btn-outline-secondary" onClick={() => toggleActive(participant)}>
                            {participant.participant_details?.[0]?.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
