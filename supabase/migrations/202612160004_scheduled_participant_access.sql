alter table public.game_settings
  add column participant_access_opens_at timestamptz;

update public.game_settings
set participant_access_opens_at = case
  when participant_login_enabled then now()
  else null
end;

comment on column public.game_settings.participant_access_opens_at is
  'Participant app access opens at this instant; NULL means access is closed until scheduled.';

create or replace function public.participant_access_is_open()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select participant_access_opens_at <= now() from public.game_settings where id = 1),
    false
  );
$$;

revoke execute on function public.participant_access_is_open() from public;
grant execute on function public.participant_access_is_open() to authenticated, service_role;

drop policy profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and (public.is_admin() or public.participant_access_is_open())
  );

drop policy participant_details_own_read on public.participant_details;
create policy participant_details_own_read on public.participant_details
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.participant_access_is_open()
      and (
        user_id = auth.uid()
        or public.is_assigned_santa(user_id)
      )
    )
  );

drop policy participant_details_own_update on public.participant_details;
create policy participant_details_own_update on public.participant_details
  for update to authenticated
  using (
    user_id = auth.uid()
    and (public.is_admin() or public.participant_access_is_open())
  )
  with check (
    user_id = auth.uid()
    and (public.is_admin() or public.participant_access_is_open())
  );

drop policy food_preferences_own_read on public.food_preferences;
create policy food_preferences_own_read on public.food_preferences
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.participant_access_is_open()
      and (
        user_id = auth.uid()
        or public.is_assigned_santa(user_id)
      )
    )
  );

drop policy food_preferences_own_write on public.food_preferences;
create policy food_preferences_own_write on public.food_preferences
  for all to authenticated
  using (
    user_id = auth.uid()
    and (public.is_admin() or public.participant_access_is_open())
    and exists (
      select 1 from public.game_settings
      where id = 1 and draw_status = 'not_started'
    )
  )
  with check (
    user_id = auth.uid()
    and (public.is_admin() or public.participant_access_is_open())
    and exists (
      select 1 from public.game_settings
      where id = 1 and draw_status = 'not_started'
    )
  );

drop policy snapshots_assigned_read on public.food_preference_snapshots;
create policy snapshots_assigned_read on public.food_preference_snapshots
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.participant_access_is_open()
      and (
        user_id = auth.uid()
        or public.is_assigned_santa(user_id)
      )
    )
  );

drop policy assignments_own_or_admin_read on public.assignments;
create policy assignments_own_or_admin_read on public.assignments
  for select to authenticated
  using (
    public.is_admin()
    or (santa_id = auth.uid() and public.participant_access_is_open())
  );

drop policy spin_history_own_or_admin on public.spin_events;
create policy spin_history_own_or_admin on public.spin_events
  for select to authenticated
  using (
    public.is_admin()
    or (santa_id = auth.uid() and public.participant_access_is_open())
  );

drop policy completions_own_or_admin on public.game_completions;
create policy completions_own_or_admin on public.game_completions
  for select to authenticated
  using (
    public.is_admin()
    or (santa_id = auth.uid() and public.participant_access_is_open())
  );

drop function public.participant_login_is_enabled();
alter table public.game_settings
  drop column participant_login_enabled;
