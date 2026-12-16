import { json, requireUser, withCors } from '../_shared/auth.ts'

const eligibleFields = [
  ['everyday_love', 'everydayLove'],
  ['bucket_list', 'bucketList'],
  ['childhood_flashback', 'childhoodFlashback'],
] as const

function secureRandomIndex(length: number) {
  const values = new Uint32Array(1)
  crypto.getRandomValues(values)
  return values[0] % length
}

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const { userId, adminClient } = await requireUser(req)
    const body = await req.json()

    const { data: settings } = await adminClient
      .from('game_settings')
      .select('draw_status,game_status,budget')
      .eq('id', 1)
      .single()
    if (!settings || settings.draw_status !== 'completed') {
      return json({ error: 'The draw is not complete' }, 409)
    }
    if (settings.game_status === 'completed') {
      return json({ error: 'The game has already been completed' }, 409)
    }

    const { data: assignment } = await adminClient
      .from('assignments')
      .select('recipient_id')
      .eq('santa_id', userId)
      .maybeSingle()
    if (!assignment) return json({ error: 'No recipient assignment found' }, 409)

    const { data: snapshot, error: snapshotError } = await adminClient
      .from('food_preference_snapshots')
      .select('everyday_love,bucket_list,childhood_flashback')
      .eq('user_id', assignment.recipient_id)
      .single()
    if (snapshotError || !snapshot) {
      return json({ error: 'Recipient food snapshot unavailable' }, 409)
    }

    const eligible = eligibleFields
      .map(([column, name]) => ({
        type: column,
        text: snapshot[column],
        name,
      }))
      .filter((item) => typeof item.text === 'string' && item.text.trim())

    const { data: existing } = await adminClient
      .from('spin_events')
      .select('spin_number,selected_food_type,selected_food_text,decision')
      .eq('santa_id', userId)
      .order('spin_number')

    const firstSpin = existing?.find((spin) => spin.spin_number === 1)
    const secondSpin = existing?.find((spin) => spin.spin_number === 2)
    const { data: existingCompletion } = await adminClient
      .from('game_completions')
      .select('santa_id')
      .eq('santa_id', userId)
      .maybeSingle()
    if (existingCompletion) return json({ error: 'This Santa has already completed the game' }, 409)

    if (body.action === 'spin_first') {
      if (firstSpin) return json({ error: 'The first spin has already been made' }, 409)
      if (!eligible.length) return json({ error: 'No eligible food options found' }, 409)
      const selected = eligible[secureRandomIndex(eligible.length)]

      const { error } = await adminClient.from('spin_events').insert({
        santa_id: userId,
        spin_number: 1,
        selected_food_type: selected.type,
        selected_food_text: selected.text,
        decision: 'pending',
      })
      if (error) return json({ error: 'Could not save the spin result' }, 400)
      return json({ spinNumber: 1, selectedFoodType: selected.type, selectedFoodText: selected.text })
    }

    if (body.action === 'decide_first') {
      if (!firstSpin || firstSpin.decision !== 'pending') {
        return json({ error: 'There is no pending first spin' }, 409)
      }
      if (!['accepted', 'rejected'].includes(body.decision)) {
        return json({ error: 'Decision must be accepted or rejected' }, 400)
      }

      const { error: updateError } = await adminClient
        .from('spin_events')
        .update({ decision: body.decision })
        .eq('santa_id', userId)
        .eq('spin_number', 1)
        .eq('decision', 'pending')
      if (updateError) return json({ error: 'Could not save the decision' }, 400)

      if (body.decision === 'accepted') {
        const { error: completionError } = await adminClient
          .from('game_completions')
          .insert({
            santa_id: userId,
            required_food: firstSpin.selected_food_text,
            required_food_type: firstSpin.selected_food_type,
          })
        if (completionError) return json({ error: 'Could not complete the game' }, 400)

        await adminClient.from('audit_logs').insert({
          actor_id: userId,
          action: 'secret_santa_game_completed',
          target_id: assignment.recipient_id,
          metadata: { mode: 'accepted_first_spin' },
        })

        await markGameCompletedIfAll(adminClient)
        return json({
          completed: true,
          requiredItems: [firstSpin.selected_food_text],
        })
      }

      return json({ completed: false, requiresSecondSpin: true })
    }

    if (body.action === 'spin_second') {
      if (!firstSpin || firstSpin.decision !== 'rejected') {
        return json({ error: 'The first spin must be rejected before a second spin' }, 409)
      }
      if (secondSpin) return json({ error: 'The compulsory second spin has already been made' }, 409)
      if (!eligible.length) return json({ error: 'No eligible food options found' }, 409)

      const additionalItem =
        typeof body.additionalItem === 'string' ? body.additionalItem.trim() : ''
      if (!additionalItem) return json({ error: 'The additional penalty item is required' }, 400)

      const additionalItemCost =
        body.additionalItemCost === undefined ? null : Number(body.additionalItemCost)
      if (
        additionalItemCost !== null &&
        (!Number.isFinite(additionalItemCost) || additionalItemCost < 0)
      ) {
        return json({ error: 'Additional item cost must be a valid non-negative amount' }, 400)
      }
      if (settings.budget !== null && additionalItemCost !== null &&
          additionalItemCost > Number(settings.budget)) {
        return json({ error: 'The additional item exceeds the common budget' }, 400)
      }

      const selected = eligible[secureRandomIndex(eligible.length)]
      const { error: spinError } = await adminClient.from('spin_events').insert({
        santa_id: userId,
        spin_number: 2,
        selected_food_type: selected.type,
        selected_food_text: selected.text,
        decision: 'compulsory',
      })
      if (spinError) return json({ error: 'Could not save the compulsory spin' }, 400)

      const { error: completionError } = await adminClient
        .from('game_completions')
        .insert({
          santa_id: userId,
          required_food: selected.text,
          required_food_type: selected.type,
          additional_item: additionalItem,
          additional_item_cost: additionalItemCost,
        })
      if (completionError) return json({ error: 'Could not complete the game' }, 400)

      await adminClient.from('audit_logs').insert({
        actor_id: userId,
        action: 'secret_santa_game_completed',
        target_id: assignment.recipient_id,
        metadata: { mode: 'second_spin_compulsory' },
      })

      await markGameCompletedIfAll(adminClient)
      return json({
        completed: true,
        selectedFoodText: selected.text,
        selectedFoodType: selected.type,
        requiredItems: [selected.text, additionalItem],
      })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))

async function markGameCompletedIfAll(adminClient: any) {
  const { count: activeCount } = await adminClient
    .from('participant_details')
    .select('user_id', { count: 'exact', head: true })
    .eq('is_active', true)
  const { count: completionCount } = await adminClient
    .from('game_completions')
    .select('santa_id', { count: 'exact', head: true })
  if (activeCount !== null && completionCount === activeCount) {
    await adminClient
      .from('game_settings')
      .update({ game_status: 'completed' })
      .eq('id', 1)
  }
}
