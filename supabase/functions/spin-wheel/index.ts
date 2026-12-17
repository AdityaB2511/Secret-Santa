import { json, requireUser, withCors } from '../_shared/auth.ts'

const gameActions = new Set([
  'reveal_first',
  'accept_first',
  'reject_first',
  'submit_guess',
  'accept_second',
  'reject_second',
  'complete_third',
])

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const { userClient } = await requireUser(req)
    const body = await req.json()

    if (!body || typeof body.action !== 'string' || !gameActions.has(body.action)) {
      return json({ error: 'Unknown game action' }, 400)
    }

    const { data, error } = await userClient.rpc('advance_secret_santa_game', {
      p_action: body.action,
      p_guess_recipient_id:
        typeof body.guessRecipientId === 'string' ? body.guessRecipientId : null,
      p_dessert: typeof body.dessert === 'string' ? body.dessert : null,
      p_side_or_beverage:
        typeof body.sideOrBeverage === 'string' ? body.sideOrBeverage : null,
    })

    if (error) return json({ error: error.message }, 409)
    return json(data)
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
