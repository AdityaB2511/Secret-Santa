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

    const recipientId = assignment.recipient_id
    const [profile, details, snapshot, spins, completion] = await Promise.all([
      adminClient.from('profiles').select('full_name').eq('id', recipientId).single(),
      adminClient
        .from('participant_details')
        .select('delivery_address,city,state,postal_code,delivery_contact_number,dietary_restrictions,allergies')
        .eq('user_id', recipientId)
        .single(),
      adminClient
        .from('food_preference_snapshots')
        .select('everyday_love,bucket_list,childhood_flashback,guilty_pleasure,sweet_surrender,never_ever')
        .eq('user_id', recipientId)
        .single(),
      adminClient
        .from('spin_events')
        .select('spin_number,selected_food_type,selected_food_text,decision,created_at')
        .eq('santa_id', userId)
        .order('spin_number'),
      adminClient
        .from('game_completions')
        .select('required_food,required_food_type,additional_item,additional_item_cost,completed_at')
        .eq('santa_id', userId)
        .maybeSingle(),
    ])

    if (profile.error || details.error || snapshot.error) {
      return json({ error: 'Recipient information is incomplete' }, 400)
    }

    return json({
      assigned: true,
      recipient: {
        name: profile.data.full_name,
        deliveryAddress: details.data.delivery_address,
        city: details.data.city,
        state: details.data.state,
        postalCode: details.data.postal_code,
        deliveryContactNumber: details.data.delivery_contact_number,
        dietaryRestrictions: details.data.dietary_restrictions,
        allergies: details.data.allergies,
      },
      foodPreferences: snapshot.data,
      spins: spins.data ?? [],
      completion: completion.data,
    })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
