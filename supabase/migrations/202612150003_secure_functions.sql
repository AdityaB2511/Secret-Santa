create or replace function public.active_participant_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)::integer
  from public.participant_details d
  join public.profiles p on p.id = d.user_id
  where d.is_active = true and p.role = 'participant';
$$;

create or replace function public.profile_completion_status(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    coalesce(p.full_name <> '', false)
    and coalesce(d.delivery_address <> '', false)
    and coalesce(d.city <> '', false)
    and coalesce(d.state <> '', false)
    and coalesce(d.postal_code ~ '^[1-9][0-9]{5}$', false)
    and coalesce(d.delivery_contact_number <> '', false)
  from public.profiles p
  join public.participant_details d on d.user_id = p.id
  where p.id = target_user_id;
$$;

revoke execute on function public.active_participant_count() from public;
revoke execute on function public.profile_completion_status(uuid) from public;
grant execute on function public.active_participant_count() to authenticated;
grant execute on function public.profile_completion_status(uuid) to authenticated;
