import { json, requireAdmin, withCors } from '../_shared/auth.ts'

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    await requireAdmin(req)

    const authHeader = req.headers.get('Authorization')!
    const { createSupabaseClient } = await import('../_shared/auth.ts')
    const client = createSupabaseClient(authHeader)
    const { data, error } = await client.rpc('perform_secret_santa_draw')

    if (error) return json({ error: error.message }, 400)
    return json({ participantCount: data })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
