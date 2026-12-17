import { createSupabaseClient, json, requireAdmin, withCors } from '../_shared/auth.ts'

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const { adminClient } = await requireAdmin(req)

    const { data: settings, error: settingsError } = await adminClient
      .from('game_settings')
      .select('draw_status,draw_scheduled_at,draw_is_in_progress')
      .eq('id', 1)
      .single()
    if (settingsError || !settings) {
      console.error('Could not read draw settings', settingsError)
      return json({ error: 'Could not verify the current draw status' }, 500)
    }
    if (settings.draw_status === 'completed') {
      return json({ error: 'The draw has already been completed' }, 409)
    }
    if (settings.draw_is_in_progress) {
      return json({ error: 'The draw is already in progress' }, 409)
    }
    if (
      settings.draw_scheduled_at &&
      new Date(settings.draw_scheduled_at).getTime() > Date.now()
    ) {
      return json({ error: 'The draw countdown has not reached zero yet' }, 409)
    }

    let startQuery = adminClient
      .from('game_settings')
      .update({ draw_is_in_progress: true })
      .eq('id', 1)
      .eq('draw_status', 'not_started')
      .eq('draw_is_in_progress', false)
    startQuery = settings.draw_scheduled_at
      ? startQuery.eq('draw_scheduled_at', settings.draw_scheduled_at)
      : startQuery.is('draw_scheduled_at', null)
    const { data: started, error: startError } = await startQuery
      .select('id')
      .maybeSingle()
    if (startError) {
      console.error('Could not mark draw as in progress', startError)
      return json({ error: 'Could not start the draw' }, 500)
    }
    if (!started) return json({ error: 'Draw settings changed; refresh and try again' }, 409)

    let drawResult: { data: number | null; error: { message: string } | null }
    try {
      const authHeader = req.headers.get('Authorization')!
      const client = createSupabaseClient(authHeader)
      await new Promise((resolve) => setTimeout(resolve, 4500))
      drawResult = await client.rpc('perform_secret_santa_draw')
    } catch (error) {
      const { error: clearError } = await adminClient
        .from('game_settings')
        .update({ draw_is_in_progress: false })
        .eq('id', 1)
        .eq('draw_status', 'not_started')
      if (clearError) {
        console.error('Draw request failed and progress state could not be cleared', clearError)
        return json({ error: 'Draw failed and its status could not be reset; contact an admin' }, 500)
      }
      throw error
    }

    if (drawResult.error) {
      const { error: clearError } = await adminClient
        .from('game_settings')
        .update({ draw_is_in_progress: false })
        .eq('id', 1)
        .eq('draw_status', 'not_started')
      if (clearError) {
        console.error('Draw failed and progress state could not be cleared', clearError)
        return json({ error: 'Draw failed and its status could not be reset; contact an admin' }, 500)
      }
      return json({ error: drawResult.error.message }, 400)
    }
    return json({ participantCount: drawResult.data })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
