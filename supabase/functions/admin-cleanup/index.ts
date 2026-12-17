import { json, requireAdmin, withCors } from '../_shared/auth.ts'

const confirmationPhrase = 'DELETE ALL PARTICIPANTS'
const authPageSize = 100

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const { userId, adminClient } = await requireAdmin(req)
    const body = await req.json()

    if (!body || body.confirmation !== confirmationPhrase) {
      return json({ error: 'Explicit participant deletion confirmation is required' }, 400)
    }

    const { data: settings, error: settingsError } = await adminClient
      .from('game_settings')
      .select('registration_status,draw_is_in_progress')
      .eq('id', 1)
      .maybeSingle()
    if (settingsError || !settings) {
      console.error('Could not read game settings for participant cleanup', settingsError)
      return json({ error: 'Could not verify registration status' }, 500)
    }
    if (settings.registration_status !== 'closed') {
      return json({ error: 'Close registration before deleting participants' }, 409)
    }
    if (settings.draw_is_in_progress) {
      return json({ error: 'Wait for the draw to finish before deleting participants' }, 409)
    }

    const { data: accessOpen, error: accessError } =
      await adminClient.rpc('participant_access_is_open')
    if (accessError) {
      console.error('Could not check participant access for cleanup', accessError)
      return json({ error: 'Could not verify participant app access' }, 500)
    }
    if (accessOpen) {
      return json({ error: 'Close participant app access before deleting participants' }, 409)
    }

    const { data: adminProfiles, error: adminProfilesError } = await adminClient
      .from('profiles')
      .select('id')
      .eq('role', 'admin')
    if (adminProfilesError) {
      console.error('Could not identify admin accounts for cleanup', adminProfilesError)
      return json({ error: 'Could not verify admin accounts to preserve' }, 500)
    }

    const adminIds = new Set((adminProfiles ?? []).map((profile) => profile.id))
    if (adminIds.size === 0 || !adminIds.has(userId)) {
      return json({ error: 'Cleanup aborted because no signed-in admin can be preserved' }, 409)
    }

    const authUsers: { id: string }[] = []
    for (let page = 1; ; page += 1) {
      const { data, error } = await adminClient.auth.admin.listUsers({
        page,
        perPage: authPageSize,
      })
      if (error) {
        console.error('Could not list Auth users for cleanup', error)
        return json({ error: 'Could not list accounts; no participant accounts were deleted' }, 500)
      }

      authUsers.push(...data.users)
      if (data.users.length < authPageSize) break
    }

    const nonAdminUsers = authUsers.filter((authUser) => !adminIds.has(authUser.id))

    const { error: rateLimitError } = await adminClient
      .from('public_signup_rate_limits')
      .delete()
      .not('subject_hash', 'is', null)
    if (rateLimitError) {
      console.error('Could not clear sign-up rate limits for cleanup', rateLimitError)
      return json({ error: 'Could not prepare participant data cleanup' }, 500)
    }

    const cleanupDeletes = [
      () => adminClient.from('game_completions').delete().not('santa_id', 'is', null),
      () => adminClient.from('spin_events').delete().not('id', 'is', null),
      () => adminClient.from('assignments').delete().not('id', 'is', null),
      () => adminClient.from('food_preference_snapshots').delete().not('user_id', 'is', null),
    ]
    for (const deletion of cleanupDeletes) {
      const { error } = await deletion()
      if (error) {
        console.error('Could not clear game data for participant cleanup', error)
        return json({ error: 'Could not reset game data; accounts were not deleted' }, 500)
      }
    }

    const { error: resetSettingsError } = await adminClient
      .from('game_settings')
      .update({
        draw_status: 'not_started',
        game_status: 'not_started',
        budget: null,
        draw_completed_at: null,
        draw_scheduled_at: null,
        draw_is_in_progress: false,
        participant_access_opens_at: null,
      })
      .eq('id', 1)
    if (resetSettingsError) {
      console.error('Could not reset game settings for participant cleanup', resetSettingsError)
      return json({ error: 'Could not reset game settings; accounts were not deleted' }, 500)
    }

    const { error: auditError } = await adminClient
      .from('audit_logs')
      .delete()
      .not('id', 'is', null)
    if (auditError) {
      console.error('Could not clear audit logs for cleanup', auditError)
      return json({ error: 'Could not clear audit history; accounts were not deleted' }, 500)
    }

    let deletedAccountCount = 0
    for (const authUser of nonAdminUsers) {
      const { error } = await adminClient.auth.admin.deleteUser(authUser.id)
      if (error) {
        console.error('Participant cleanup stopped after account deletion failure', error)
        return json({
          error: `Cleanup stopped after deleting ${deletedAccountCount} account(s). Registration remains closed; resolve the Auth error before retrying.`,
          deletedAccountCount,
        }, 500)
      }
      deletedAccountCount += 1
    }

    const { error: reopenError } = await adminClient
      .from('game_settings')
      .update({ registration_status: 'open', updated_at: new Date().toISOString() })
      .eq('id', 1)
    if (reopenError) {
      console.error('Could not reopen registration after participant cleanup', reopenError)
      return json({
        error: 'Participant accounts were deleted, but registration could not be reopened. Registration remains closed.',
        deletedAccountCount,
      }, 500)
    }

    const { error: auditInsertError } = await adminClient.from('audit_logs').insert({
      actor_id: userId,
      action: 'non_admin_participants_deleted',
      metadata: { deleted_account_count: deletedAccountCount },
    })
    if (auditInsertError) {
      console.error('Could not record completed participant cleanup', auditInsertError)
      return json({
        error: 'Cleanup completed, but its audit record could not be written.',
        deletedAccountCount,
      }, 500)
    }

    return json({ success: true, deletedAccountCount })
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}))
