import { json, requireAdmin, withCors } from '../_shared/auth.ts'

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    await requireAdmin(req)

    const body = await req.json()
    if (body.confirmation !== 'RESET GAME') {
      return json({ error: 'Explicit reset confirmation is required' }, 400)
    }

    const authHeader = req.headers.get('Authorization')!
    const { createSupabaseClient } = await import('../_shared/auth.ts')
    const client = createSupabaseClient(authHeader)
    const { error } = await client.rpc('reset_secret_santa_game', {
      confirm_reset: 'RESET GAME',
    })

    if (error) return json({ error: error.message }, 400)
    return json({ success: true })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
