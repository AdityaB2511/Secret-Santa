import {
  createAdminClient,
  json,
  mobileLoginEmail,
  normalizeIndianMobile,
  withCors,
} from '../_shared/auth.ts'

async function hashIpAddress(ipAddress: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(ipAddress),
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

    const body = await req.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Invalid signup details' }, 400)
    }

    if (
      typeof body.fullName !== 'string' ||
      !body.fullName.trim() ||
      body.fullName.trim().length > 120
    ) {
      return json({ error: 'Enter a name between 1 and 120 characters' }, 400)
    }

    const mobileNumber = normalizeIndianMobile(body.mobileNumber)
    if (!mobileNumber) {
      return json({ error: 'Enter a valid 10-digit Indian mobile number' }, 400)
    }

    if (
      typeof body.password !== 'string' ||
      body.password.length < 10 ||
      body.password.length > 128
    ) {
      return json({ error: 'Password must be between 10 and 128 characters' }, 400)
    }

    const ipAddress =
      req.headers.get('cf-connecting-ip') ??
      req.headers.get('x-real-ip') ??
      req.headers.get('x-forwarded-for')?.split(',')[0].trim()
    if (!ipAddress) {
      return json({ error: 'Could not verify signup request source' }, 503)
    }

    const adminClient = createAdminClient()
    const { data: settings, error: settingsError } = await adminClient
      .from('game_settings')
      .select('registration_status,participant_login_enabled')
      .eq('id', 1)
      .single()

    if (settingsError) {
      console.error('Could not check registration status', settingsError)
      return json({ error: 'Could not check registration availability' }, 503)
    }
    if (settings.registration_status !== 'open') {
      return json({ error: 'Registration is currently closed' }, 403)
    }

    const { data: rateAllowed, error: rateError } = await adminClient.rpc(
      'consume_public_signup_attempt',
      {
        p_subject_hash: await hashIpAddress(ipAddress),
        p_limit: 25,
        p_window_seconds: 3600,
      },
    )
    if (rateError) {
      console.error('Could not check signup rate limit', rateError)
      return json({ error: 'Could not process signup right now' }, 503)
    }
    if (!rateAllowed) {
      return json({ error: 'Too many signup attempts. Try again later.' }, 429)
    }

    const email = mobileLoginEmail(mobileNumber)
    const { data: created, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password: body.password,
        email_confirm: true,
        user_metadata: {
          full_name: body.fullName.trim(),
          mobile_number: mobileNumber,
        },
      })

    if (createError || !created.user) {
      if (createError) console.error('Could not create signup auth user', createError)
      return json(
        { error: 'An account may already exist for this mobile number' },
        409,
      )
    }

    const userId = created.user.id
    const { error: profileError } = await adminClient.from('profiles').insert({
      id: userId,
      full_name: body.fullName.trim(),
      mobile_number: mobileNumber,
      role: 'participant',
    })

    if (profileError) {
      const { error: rollbackError } =
        await adminClient.auth.admin.deleteUser(userId)
      if (rollbackError) console.error('Signup rollback failed', rollbackError)
      console.error('Could not create signup profile', profileError)
      return json({ error: 'Could not finish creating your account' }, 500)
    }

    const { error: detailsError } = await adminClient
      .from('participant_details')
      .insert({ user_id: userId })

    if (detailsError) {
      const { error: rollbackError } =
        await adminClient.auth.admin.deleteUser(userId)
      if (rollbackError) console.error('Signup rollback failed', rollbackError)
      console.error('Could not create signup participant details', detailsError)
      return json({ error: 'Could not finish creating your account' }, 500)
    }

    const { error: auditError } = await adminClient.from('audit_logs').insert({
      action: 'participant_self_registered',
      target_id: userId,
    })
    if (auditError) console.error('Could not write signup audit entry', auditError)

    return json({
      success: true,
      participantLoginEnabled: settings.participant_login_enabled,
    })
  } catch (error) {
    console.error('Unexpected public signup error', error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
