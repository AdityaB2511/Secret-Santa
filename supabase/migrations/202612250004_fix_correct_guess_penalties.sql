create or replace function public.set_game_completion_dessert_penalty()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.dessert_penalty := new.guess_correct is false;
  return new;
end;
$$;

create trigger set_game_completion_dessert_penalty
before insert or update on public.game_completions
for each row
execute function public.set_game_completion_dessert_penalty();
