alter table public.game_settings
  add column if not exists draw_scheduled_at timestamptz,
  add column if not exists draw_is_in_progress boolean not null default false;

create or replace function public.clear_draw_progress_when_completed()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.draw_status = 'completed' then
    new.draw_is_in_progress := false;
  end if;
  return new;
end;
$$;

drop trigger if exists game_settings_clear_draw_progress on public.game_settings;
create trigger game_settings_clear_draw_progress
  before update of draw_status on public.game_settings
  for each row execute function public.clear_draw_progress_when_completed();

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

  if exists (
    select 1
    from public.game_settings
    where id = 1 and draw_is_in_progress
  ) then
    raise exception 'Wait for the draw to finish before resetting the game';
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
    draw_scheduled_at = null,
    draw_is_in_progress = false,
    participant_access_opens_at = null
  where id = 1;

  insert into public.audit_logs(actor_id, action)
  values (auth.uid(), 'secret_santa_game_and_food_answers_reset');
end;
$$;
