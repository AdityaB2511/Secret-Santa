-- Run manually in the Supabase SQL Editor; do not put this file in migrations.
-- Preserves every admin Auth account, profile, and participant-specific profile data.
-- Deletes all non-admin Auth accounts and resets shared game data and settings.
-- Close registration before running; signups reopen after the reset.
-- Preview the retained admin accounts separately before executing:
-- select id, full_name, mobile_number from public.profiles where role = 'admin';

begin;

do $$
declare
  admin_count integer;
  registration_state text;
begin
  select count(*)
  into admin_count
  from public.profiles
  where role = 'admin';

  if admin_count = 0 then
    raise exception 'Cleanup aborted: no admin profile exists to preserve.';
  end if;

  select registration_status::text
  into registration_state
  from public.game_settings
  where id = 1;

  if registration_state is distinct from 'closed' then
    raise exception 'Cleanup aborted: close registration in the admin dashboard first.';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'game_settings'
      and column_name = 'participant_access_opens_at'
  ) then
    raise exception 'Cleanup aborted: apply the scheduled participant access migration first.';
  end if;

  raise notice 'Preserving % admin account(s).', admin_count;
end;
$$;

delete from public.audit_logs where id is not null;
delete from public.public_signup_rate_limits where subject_hash is not null;

delete from auth.users as auth_user
where not exists (
  select 1
  from public.profiles as profile
  where profile.id = auth_user.id
    and profile.role = 'admin'
);

delete from public.food_preference_snapshots where user_id is not null;
delete from public.assignments where id is not null;
delete from public.spin_events where id is not null;
delete from public.game_completions where santa_id is not null;

update public.game_settings
set
  registration_status = 'open',
  draw_status = 'not_started',
  game_status = 'not_started',
  budget = null,
  draw_completed_at = null,
  participant_access_opens_at = null,
  updated_at = now()
where id = 1;

commit;

select role, count(*) as profiles_remaining
from public.profiles
group by role
order by role;

select
  (select count(*) from public.assignments) as assignments_remaining,
  (select count(*) from public.spin_events) as spins_remaining,
  (select count(*) from public.game_completions) as game_completions_remaining,
  (select count(*) from public.audit_logs) as audit_logs_remaining,
  (select count(*) from public.public_signup_rate_limits) as signup_rate_limits_remaining;
