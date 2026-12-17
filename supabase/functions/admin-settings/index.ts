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
    if (body.participantAccessOpensAt !== undefined) {
      const opensAt = body.participantAccessOpensAt
      if (
        opensAt !== null &&
        (typeof opensAt !== 'string' ||
          !/(?:[zZ]|[+-]\d{2}:\d{2})$/.test(opensAt) ||
          !Number.isFinite(Date.parse(opensAt)))
      ) {
        return json({ error: 'Participant access opening time must be a valid ISO date-time or null' }, 400)
      }
      updates.participant_access_opens_at =
        opensAt === null ? null : new Date(opensAt).toISOString()
    }
    if (body.drawScheduledAt !== undefined) {
      const scheduledAt = body.drawScheduledAt
      if (
        scheduledAt !== null &&
        (typeof scheduledAt !== 'string' ||
          !/(?:[zZ]|[+-]\d{2}:\d{2})$/.test(scheduledAt) ||
          !Number.isFinite(Date.parse(scheduledAt)))
      ) {
        return json({ error: 'Draw time must be a valid ISO date-time or null' }, 400)
      }
      updates.draw_scheduled_at =
        scheduledAt === null ? null : new Date(scheduledAt).toISOString()
    }

    if (!Object.keys(updates).length) {
      return json({ error: 'No settings supplied' }, 400)
    }
    let updateQuery = adminClient.from('game_settings').update(updates).eq('id', 1)
    if (body.drawScheduledAt !== undefined) {
      updateQuery = updateQuery
        .eq('draw_status', 'not_started')
        .eq('draw_is_in_progress', false)
    }
    const { data, error } = await updateQuery.select('id').maybeSingle()
    if (error) return json({ error: 'Could not update game settings' }, 400)
    if (!data) return json({ error: 'The draw can no longer be scheduled or reset' }, 409)

    return json({ success: true })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
