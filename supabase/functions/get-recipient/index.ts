import { json, requireUser, withCors } from '../_shared/auth.ts'

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const { userId, adminClient } = await requireUser(req)

    const { data: assignment, error: assignmentError } = await adminClient
      .from('assignments')
      .select('recipient_id')
      .eq('santa_id', userId)
      .maybeSingle()

    if (assignmentError) return json({ error: 'Could not load assignment' }, 400)
    if (!assignment) return json({ assigned: false })

    const [spins, completion] = await Promise.all([
      adminClient
        .from('spin_events')
        .select('spin_number,selected_food_type,selected_food_text,decision,guess_correct,created_at')
        .eq('santa_id', userId)
        .order('spin_number'),
      adminClient
        .from('game_completions')
        .select('required_food,required_food_type,additional_item,dessert_item,side_or_beverage,dessert_penalty,side_or_beverage_penalty,guess_correct,completed_at')
        .eq('santa_id', userId)
        .maybeSingle(),
    ])

    if (spins.error || completion.error) {
      console.error('Could not load recipient game state', spins.error ?? completion.error)
      return json({ error: 'Could not load your Secret Santa game state' }, 400)
    }

    const firstSpin = spins.data?.find((spin) => spin.spin_number === 1)
    const thirdSpin = spins.data?.find((spin) => spin.spin_number === 3)
    let dessertRecommendation: string | null = null
    if (!completion.data && thirdSpin) {
      const { data: snapshot, error: snapshotError } = await adminClient
        .from('food_preference_snapshots')
        .select('sweet_surrender')
        .eq('user_id', assignment.recipient_id)
        .maybeSingle()

      if (snapshotError) {
        console.error('Could not load dessert recommendation', snapshotError)
        return json({ error: 'Could not load the dessert recommendation' }, 400)
      }
      dessertRecommendation = snapshot?.sweet_surrender?.trim() || null
    }

    let guessOptions: Array<{ id: string; name: string }> | undefined
    if (
      !completion.data &&
      firstSpin?.decision === 'rejected' &&
      firstSpin.guess_correct === null
    ) {
      const { data: recipientRows, error: recipientRowsError } = await adminClient
        .from('assignments')
        .select('recipient_id')

      if (recipientRowsError) {
        return json({ error: 'Could not load the guessing choices' }, 400)
      }

      const candidateIds = [...new Set((recipientRows ?? []).map((row) => row.recipient_id))]
        .filter((id) => id !== userId)
      const { data: candidates, error: candidatesError } = candidateIds.length
        ? await adminClient
          .from('profiles')
          .select('id,full_name')
          .in('id', candidateIds)
          .order('full_name')
        : { data: [], error: null }

      if (candidatesError) {
        return json({ error: 'Could not load the guessing choices' }, 400)
      }
      guessOptions = (candidates ?? []).map((candidate) => ({
        id: candidate.id,
        name: candidate.full_name,
      }))
    }

    let recipient:
      | {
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
      | undefined

    if (completion.data) {
      const [profile, details] = await Promise.all([
        adminClient
          .from('profiles')
          .select('full_name')
          .eq('id', assignment.recipient_id)
          .single(),
        adminClient
          .from('participant_details')
          .select('delivery_address,delivery_address_link,city,state,postal_code,delivery_contact_number,dietary_restrictions,allergies')
          .eq('user_id', assignment.recipient_id)
          .single(),
      ])

      if (profile.error || details.error) {
        console.error('Could not load revealed recipient details', profile.error ?? details.error)
        return json({ error: 'Recipient delivery information is incomplete' }, 400)
      }

      recipient = {
        name: profile.data.full_name,
        deliveryAddress: details.data.delivery_address,
        deliveryAddressLink: details.data.delivery_address_link,
        city: details.data.city,
        state: details.data.state,
        postalCode: details.data.postal_code,
        deliveryContactNumber: details.data.delivery_contact_number,
        dietaryRestrictions: details.data.dietary_restrictions,
        allergies: details.data.allergies,
      }
    }

    return json({
      assigned: true,
      recipient,
      spins: spins.data ?? [],
      completion: completion.data,
      guessOptions,
      dessertRecommendation,
    })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
