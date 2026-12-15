alter table public.profiles enable row level security;
alter table public.participant_details enable row level security;
alter table public.food_preferences enable row level security;
alter table public.game_settings enable row level security;
alter table public.food_preference_snapshots enable row level security;
alter table public.assignments enable row level security;
alter table public.spin_events enable row level security;
alter table public.game_completions enable row level security;
alter table public.audit_logs enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_assigned_santa(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.assignments
    where santa_id = auth.uid() and recipient_id = target_user_id
  );
$$;

revoke execute on function public.is_admin() from public;
revoke execute on function public.is_assigned_santa(uuid) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_assigned_santa(uuid) to authenticated;

create policy profiles_self_read on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());
revoke update on public.profiles from authenticated;
grant update (full_name, mobile_number) on public.profiles to authenticated;
create policy profiles_self_update on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy participant_details_own_read on public.participant_details
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or public.is_assigned_santa(user_id)
  );
revoke update on public.participant_details from authenticated;
grant update (
  delivery_address,
  city,
  state,
  postal_code,
  delivery_contact_number,
  dietary_restrictions,
  allergies
) on public.participant_details to authenticated;
create policy participant_details_own_update on public.participant_details
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy food_preferences_own_read on public.food_preferences
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or public.is_assigned_santa(user_id)
  );
create policy food_preferences_own_write on public.food_preferences
  for all to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.game_settings
      where id = 1 and draw_status = 'not_started'
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.game_settings
      where id = 1 and draw_status = 'not_started'
    )
  );

create policy game_settings_read on public.game_settings
  for select to authenticated using (true);

create policy snapshots_assigned_read on public.food_preference_snapshots
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or public.is_assigned_santa(user_id)
  );

create policy assignments_own_or_admin_read on public.assignments
  for select to authenticated
  using (santa_id = auth.uid() or public.is_admin());

create policy spin_history_own_or_admin on public.spin_events
  for select to authenticated
  using (santa_id = auth.uid() or public.is_admin());

create policy completions_own_or_admin on public.game_completions
  for select to authenticated
  using (santa_id = auth.uid() or public.is_admin());

create policy audit_admin_read on public.audit_logs
  for select to authenticated using (public.is_admin());
