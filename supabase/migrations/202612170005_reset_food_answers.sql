create or replace function public.reset_secret_santa_game(confirm_reset text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins may reset the game';
  end if;

  if confirm_reset is distinct from 'RESET GAME' then
    raise exception 'Reset confirmation is required';
  end if;

  if not exists (
    select 1
    from public.game_settings
    where id = 1
      and registration_status = 'closed'
  ) then
    raise exception 'Close registration before resetting the game';
  end if;

  if public.participant_access_is_open() then
    raise exception 'Close participant app access before resetting the game';
  end if;

  delete from public.game_completions where santa_id is not null;
  delete from public.spin_events where id is not null;
  delete from public.assignments where id is not null;
  delete from public.food_preference_snapshots where user_id is not null;
  delete from public.food_preferences where user_id is not null;

  update public.game_settings
  set
    draw_status = 'not_started',
    game_status = 'not_started',
    budget = null,
    draw_completed_at = null,
    participant_access_opens_at = null
  where id = 1;

  insert into public.audit_logs(actor_id, action)
  values (auth.uid(), 'secret_santa_game_and_food_answers_reset');
end;
$$;
