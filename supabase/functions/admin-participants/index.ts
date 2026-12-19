import {
  json,
  mobileLoginEmail,
  normalizeIndianMobile,
  requireAdmin,
  withCors,
} from '../_shared/auth.ts'

function generateTestMobileNumber(usedNumbers: Set<string>) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const bytes = crypto.getRandomValues(new Uint8Array(10))
    const digits = `${6 + (bytes[0] % 4)}${Array.from(bytes.slice(1), (byte) => byte % 10).join('')}`
    const mobile = `+91${digits}`
    if (!usedNumbers.has(mobile)) {
      usedNumbers.add(mobile)
      return mobile
    }
  }
  return null
}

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

    if (action === 'createTestUsers') {
      const { data: settings, error: settingsError } = await adminClient
        .from('game_settings')
        .select('draw_status,draw_is_in_progress')
        .eq('id', 1)
        .maybeSingle()
      if (settingsError || !settings) {
        console.error('Could not check draw status before creating test users', settingsError)
        return json({ error: 'Could not verify the current game status' }, 500)
      }
      if (settings.draw_status === 'completed') {
        return json({ error: 'Reset the game before adding test participants' }, 409)
      }
      if (settings.draw_is_in_progress) {
        return json({ error: 'Wait for the draw to finish before adding test participants' }, 409)
      }

      const { data: profiles, error: profilesError } = await adminClient
        .from('profiles')
        .select('mobile_number')
      if (profilesError) {
        console.error('Could not check existing mobile numbers for test users', profilesError)
        return json({ error: 'Could not prepare unique test accounts' }, 500)
      }

      const usedNumbers = new Set((profiles ?? []).map((profile) => profile.mobile_number))
      const mobileNumbers: string[] = []
      for (let index = 0; index < 5; index += 1) {
        const mobile = generateTestMobileNumber(usedNumbers)
        if (!mobile) return json({ error: 'Could not generate unique test mobile numbers' }, 500)
        mobileNumbers.push(mobile)
      }

      const batchId = crypto.randomUUID().slice(0, 8).toUpperCase()
      const createdAuthIds: string[] = []
      const testUsers: Array<{ fullName: string; mobileNumber: string; password: string }> = []

      async function failAndRollback(message: string) {
        const rollbackFailures: string[] = []
        for (const id of [...createdAuthIds].reverse()) {
          const { error } = await adminClient.auth.admin.deleteUser(id)
          if (error) {
            rollbackFailures.push(id)
            console.error('Could not roll back a partially created test account', id, error)
          }
        }
        return json({
          error: rollbackFailures.length
            ? `${message} Rollback could not remove ${rollbackFailures.length} account(s); review the test accounts before retrying.`
            : message,
        }, 500)
      }

      for (let index = 0; index < 5; index += 1) {
        const mobileNumber = mobileNumbers[index]
        const fullName = `TEST DRAW ${batchId}-${String(index + 1).padStart(2, '0')}`
        const password = crypto.randomUUID()
        const { data: created, error: createError } =
          await adminClient.auth.admin.createUser({
            email: mobileLoginEmail(mobileNumber),
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName, mobile_number: mobileNumber },
          })

        if (createError || !created.user) {
          console.error('Could not create a test participant account', createError)
          return await failAndRollback('Could not create all five test accounts.')
        }

        createdAuthIds.push(created.user.id)
        const { error: profileError } = await adminClient.from('profiles').insert({
          id: created.user.id,
          full_name: fullName,
          mobile_number: mobileNumber,
          role: 'participant',
        })
        if (profileError) {
          console.error('Could not create a test participant profile', profileError)
          return await failAndRollback('Could not create all five test profiles.')
        }

        const { error: detailsError } = await adminClient.from('participant_details').insert({
          user_id: created.user.id,
          delivery_address: `TEST ONLY - NOT A REAL DELIVERY ADDRESS (${batchId}-${index + 1})`,
          city: 'Test City',
          state: 'Test State',
          postal_code: '999999',
          delivery_contact_number: mobileNumber,
        })
        if (detailsError) {
          console.error('Could not create test delivery details', detailsError)
          return await failAndRollback('Could not complete all five test profiles.')
        }

        const now = new Date().toISOString()
        const { error: foodError } = await adminClient.from('food_preferences').insert({
          user_id: created.user.id,
          everyday_love: `TEST ONLY: Chocolate chip cookies ${index + 1}`,
          bucket_list: `TEST ONLY: Fresh handmade pasta ${index + 1}`,
          childhood_flashback: `TEST ONLY: Weekend pancakes ${index + 1}`,
          guilty_pleasure: `TEST ONLY: Midnight instant noodles ${index + 1}`,
          sweet_surrender: `TEST ONLY: Mango ice cream ${index + 1}`,
          never_ever: `TEST ONLY: Black licorice ${index + 1}`,
          submitted_at: now,
          updated_at: now,
        })
        if (foodError) {
          console.error('Could not create test food answers', foodError)
          return await failAndRollback('Could not complete all five test questionnaires.')
        }

        testUsers.push({ fullName, mobileNumber, password })
      }

      const { error: auditError } = await adminClient.from('audit_logs').insert({
        actor_id: userId,
        action: 'test_participants_created',
        metadata: { count: testUsers.length, batch_id: batchId },
      })

      if (auditError) {
        console.error('Test accounts were created but the audit log could not be saved', auditError)
      }

      return json({
        testUsers,
        warning: auditError ? 'The test accounts were created, but the audit record could not be saved.' : null,
      })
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
      if (body.groupName !== undefined) {
        if (body.groupName !== null && typeof body.groupName !== 'string') {
          return json({ error: 'Group name must be text or null' }, 400)
        }
        if (typeof body.groupName === 'string' && body.groupName.trim().length > 80) {
          return json({ error: 'Group names must be 80 characters or fewer' }, 400)
        }
        const { data: participantDetails, error: detailsLookupError } = await adminClient
          .from('participant_details')
          .select('user_id')
          .eq('user_id', body.participantId)
          .maybeSingle()
        if (detailsLookupError) {
          console.error('Could not verify participant details before changing a group', detailsLookupError)
          return json({ error: 'Could not verify participant details' }, 500)
        }
        if (!participantDetails) {
          return json({ error: 'This account has no participant details and cannot be assigned to a group' }, 404)
        }
        const { data: settings, error: settingsError } = await adminClient
          .from('game_settings')
          .select('draw_status,draw_is_in_progress')
          .eq('id', 1)
          .maybeSingle()
        if (settingsError || !settings) {
          console.error('Could not verify draw status before changing a participant group', settingsError)
          return json({ error: 'Could not verify the current game status' }, 500)
        }
        if (settings.draw_status === 'completed' || settings.draw_is_in_progress) {
          return json({ error: 'Participant groups cannot be changed during or after the draw' }, 409)
        }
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
        'groupName',
      ] as const
      const detailUpdates: Record<string, unknown> = {}
      for (const field of detailFields) {
        if (body[field] !== undefined) {
          const key = field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
          detailUpdates[key] = body[field]
        }
      }
      if (typeof body.groupName === 'string') {
        detailUpdates.group_name = body.groupName.trim() || null
      } else if (body.groupName === null) {
        detailUpdates.group_name = null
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
