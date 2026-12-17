drop policy participant_details_own_read on public.participant_details;
create policy participant_details_own_read on public.participant_details
  for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or (public.participant_access_is_open() and public.is_assigned_santa(user_id))
  );

drop policy profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update to authenticated
  using (
    id = auth.uid()
    and (
      public.is_admin()
      or public.participant_access_is_open()
      or exists (
        select 1
        from public.game_settings
        where id = 1 and draw_status = 'not_started'
      )
    )
  )
  with check (
    id = auth.uid()
    and (
      public.is_admin()
      or public.participant_access_is_open()
      or exists (
        select 1
        from public.game_settings
        where id = 1 and draw_status = 'not_started'
      )
    )
  );

drop policy participant_details_own_update on public.participant_details;
create policy participant_details_own_update on public.participant_details
  for update to authenticated
  using (
    user_id = auth.uid()
    and (
      public.is_admin()
      or public.participant_access_is_open()
      or exists (
        select 1
        from public.game_settings
        where id = 1 and draw_status = 'not_started'
      )
    )
  )
  with check (
    user_id = auth.uid()
    and (
      public.is_admin()
      or public.participant_access_is_open()
      or exists (
        select 1
        from public.game_settings
        where id = 1 and draw_status = 'not_started'
      )
    )
  );
