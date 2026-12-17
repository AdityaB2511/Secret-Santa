create or replace function public.reveal_next_food_choice(
  p_santa_id uuid,
  p_recipient_id uuid,
  p_spin_number integer
)
returns public.spin_events
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.reveal_next_food_choice(
    p_santa_id,
    p_recipient_id,
    p_spin_number::smallint
  );
$$;

revoke execute on function public.reveal_next_food_choice(uuid, uuid, integer)
  from public, anon, authenticated;
