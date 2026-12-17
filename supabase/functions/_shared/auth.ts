import { createClient } from 'npm:@supabase/supabase-js@2'

export function createSupabaseClient(authHeader?: string) {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    authHeader ? { global: { headers: { Authorization: authHeader } } } : undefined,
  )
}

export function createAdminClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )
}

function getBearerToken(req: Request) {
  const authorization = req.headers.get('Authorization')
  const match = authorization?.match(/^Bearer\s+(\S+)$/i)
  if (!authorization || !match) {
    throw new Response('Missing or invalid authorization', { status: 401 })
  }
  return { authorization, accessToken: match[1] }
}

export async function requireAdmin(req: Request) {
  const { authorization, accessToken } = getBearerToken(req)

  const client = createSupabaseClient(authorization)
  const { data, error } = await client.auth.getUser(accessToken)
  if (error || !data.user) throw new Response('Unauthorized', { status: 401 })

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle()

  if (profileError || profile?.role !== 'admin') {
    throw new Response('Admin access required', { status: 403 })
  }

  return { userId: data.user.id, adminClient: createAdminClient() }
}

export async function requireUser(req: Request) {
  const { authorization, accessToken } = getBearerToken(req)

  const client = createSupabaseClient(authorization)
  const { data, error } = await client.auth.getUser(accessToken)
  if (error || !data.user) throw new Response('Unauthorized', { status: 401 })

  const adminClient = createAdminClient()
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle()
  if (profileError || !profile) throw new Response('User profile not found', { status: 403 })

  if (profile.role !== 'admin') {
    const { data: accessOpen, error: accessError } = await adminClient.rpc(
      'participant_access_is_open',
    )
    if (accessError) throw new Response('Could not check participant access', { status: 503 })
    if (accessOpen !== true) {
      throw new Response('Participant app access has not opened yet', { status: 403 })
    }
  }

  return {
    userId: data.user.id,
    userClient: client,
    adminClient,
  }
}

export function normalizeIndianMobile(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const digits = value.replace(/\D/g, '')
  const local =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.startsWith('0') && digits.length === 11
        ? digits.slice(1)
        : digits
  return /^[6-9][0-9]{9}$/.test(local) ? `+91${local}` : null
}

export function mobileLoginEmail(mobile: string) {
  return `${mobile.replace('+', '')}@secret-santa.local`
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function withCors(handler: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    const origin = req.headers.get('Origin')
    const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)

    if (origin && !allowedOrigins.includes(origin)) {
      return new Response('Origin not allowed', {
        status: 403,
        headers: { Vary: 'Origin' },
      })
    }

    const headers = new Headers({
      'Access-Control-Allow-Headers':
        'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    })
    if (origin) headers.set('Access-Control-Allow-Origin', origin)

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers })
    }

    const response = await handler(req)
    const responseHeaders = new Headers(response.headers)
    headers.forEach((value, key) => responseHeaders.set(key, value))
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    })
  }
}
