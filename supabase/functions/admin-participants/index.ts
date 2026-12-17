import {
  json,
  mobileLoginEmail,
  normalizeIndianMobile,
  requireAdmin,
  withCors,
} from '../_shared/auth.ts'

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const { userId, adminClient } = await requireAdmin(req)
    const body = await req.json()

    const action = body.action ?? 'create'
    if (action === 'create') {
      const mobile = normalizeIndianMobile(body.mobileNumber)
      if (!mobile) return json({ error: 'Invalid Indian mobile number' }, 400)
      if (typeof body.fullName !== 'string' || !body.fullName.trim()) {
        return json({ error: 'Full name is required' }, 400)
      }

      const { data: existing } = await adminClient
        .from('profiles')
        .select('id')
        .eq('mobile_number', mobile)
        .maybeSingle()
      if (existing) return json({ error: 'A participant with this mobile number already exists' }, 409)

      const password = crypto.randomUUID()
      const email = mobileLoginEmail(mobile)
      const { data: created, error: createError } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: body.fullName.trim(), mobile_number: mobile },
        })

      if (createError || !created.user) {
        return json({ error: 'Could not create authentication account' }, 400)
      }

      const userIdToCreate = created.user.id
      const { error: profileError } = await adminClient.from('profiles').insert({
        id: userIdToCreate,
        full_name: body.fullName.trim(),
        mobile_number: mobile,
        role: body.role === 'admin' ? 'admin' : 'participant',
      })

      if (profileError) {
        await adminClient.auth.admin.deleteUser(userIdToCreate)
        return json({ error: 'Could not create participant profile' }, 400)
      }

      const { error: detailsError } = await adminClient
        .from('participant_details')
        .insert({ user_id: userIdToCreate })

      if (detailsError) {
        await adminClient.auth.admin.deleteUser(userIdToCreate)
        await adminClient.from('profiles').delete().eq('id', userIdToCreate)
        return json({ error: 'Could not create participant details' }, 400)
      }

      await adminClient.from('audit_logs').insert({
        actor_id: userId,
        action: 'participant_created',
        target_id: userIdToCreate,
        metadata: { role: body.role === 'admin' ? 'admin' : 'participant' },
      })

      return json({ generatedPassword: password, participantId: userIdToCreate })
    }

    if (action === 'resetPassword') {
      const participantId = body.participantId
      if (typeof participantId !== 'string') return json({ error: 'Participant ID is required' }, 400)

      const { data: target, error: targetError } = await adminClient
        .from('profiles')
        .select('role')
        .eq('id', participantId)
        .maybeSingle()
      if (targetError || !target) {
        return json({ error: 'Could not find the account to reset' }, 404)
      }
      if (target.role !== 'participant' && !(target.role === 'admin' && participantId === userId)) {
        return json({ error: 'Admins may reset participant accounts or their own account only' }, 403)
      }

      const password = crypto.randomUUID()
      const { error } = await adminClient.auth.admin.updateUserById(participantId, { password })
      if (error) return json({ error: 'Could not reset password' }, 400)

      await adminClient.from('audit_logs').insert({
        actor_id: userId,
        action: 'account_password_reset',
        target_id: participantId,
      })
      return json({ generatedPassword: password })
    }

    if (action === 'update') {
      if (typeof body.participantId !== 'string') {
        return json({ error: 'Participant ID is required' }, 400)
      }
      const updates: Record<string, unknown> = {}
      if (typeof body.fullName === 'string') updates.full_name = body.fullName.trim()
      if (body.mobileNumber !== undefined) {
        const mobile = normalizeIndianMobile(body.mobileNumber)
        if (!mobile) return json({ error: 'Invalid Indian mobile number' }, 400)
        updates.mobile_number = mobile
      }

      const { error: profileError } = await adminClient
        .from('profiles')
        .update(updates)
        .eq('id', body.participantId)
      if (profileError) return json({ error: 'Could not update participant' }, 400)

      const detailFields = [
        'deliveryAddress',
        'deliveryAddressLink',
        'city',
        'state',
        'postalCode',
        'deliveryContactNumber',
        'dietaryRestrictions',
        'allergies',
        'isActive',
      ] as const
      const detailUpdates: Record<string, unknown> = {}
      for (const field of detailFields) {
        if (body[field] !== undefined) {
          const key = field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
          detailUpdates[key] = body[field]
        }
      }
      if (Object.keys(detailUpdates).length) {
        const { error } = await adminClient
          .from('participant_details')
          .update(detailUpdates)
          .eq('user_id', body.participantId)
        if (error) return json({ error: 'Could not update participant details' }, 400)
      }

      await adminClient.from('audit_logs').insert({
        actor_id: userId,
        action: 'participant_updated',
        target_id: body.participantId,
      })
      return json({ success: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
