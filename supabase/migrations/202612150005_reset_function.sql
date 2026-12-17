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

  if confirm_reset <> 'RESET GAME' then
    raise exception 'Reset confirmation is required';
  end if;

  delete from public.game_completions where santa_id is not null;
  delete from public.spin_events where id is not null;
  delete from public.assignments where id is not null;
  delete from public.food_preference_snapshots where user_id is not null;

  update public.game_settings
  set
    draw_status = 'not_started',
    game_status = 'not_started',
    draw_completed_at = null
  where id = 1;

  insert into public.audit_logs(actor_id, action)
  values (auth.uid(), 'secret_santa_game_reset');
end;
$$;

revoke execute on function public.reset_secret_santa_game(text) from public;
grant execute on function public.reset_secret_santa_game(text) to authenticated;
