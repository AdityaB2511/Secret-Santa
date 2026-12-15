import { json, requireAdmin, withCors } from '../_shared/auth.ts'

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const { adminClient } = await requireAdmin(req)
    const body = await req.json()

    const updates: Record<string, unknown> = {}
    if (body.registrationStatus !== undefined) {
      if (!['open', 'closed'].includes(body.registrationStatus)) {
        return json({ error: 'Invalid registration status' }, 400)
      }
      updates.registration_status = body.registrationStatus
    }
    if (body.budget !== undefined) {
      const budget = Number(body.budget)
      if (!Number.isFinite(budget) || budget <= 0) {
        return json({ error: 'Budget must be a positive amount' }, 400)
      }
      updates.budget = budget
    }
    if (body.participantLoginEnabled !== undefined) {
      if (typeof body.participantLoginEnabled !== 'boolean') {
        return json({ error: 'Participant login setting must be true or false' }, 400)
      }
      updates.participant_login_enabled = body.participantLoginEnabled
    }

    if (!Object.keys(updates).length) {
      return json({ error: 'No settings supplied' }, 400)
    }
    const { error } = await adminClient
      .from('game_settings')
      .update(updates)
      .eq('id', 1)
    if (error) return json({ error: 'Could not update game settings' }, 400)

    return json({ success: true })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
