alter table public.spin_events drop constraint spin_events_decision_check;
alter table public.spin_events add constraint spin_events_decision_check
  check (decision in ('pending', 'accepted', 'rejected', 'compulsory'));

alter table public.game_completions
  add column additional_item_cost numeric(10,2);

create or replace function public.perform_secret_santa_draw()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  participant_ids uuid[];
  recipient_ids uuid[];
  participant_count integer;
  attempt integer := 0;
  is_derangement boolean;
  i integer;
  j integer;
  random_byte integer;
  temp uuid;
  settings_row public.game_settings%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only admins may perform the draw';
  end if;

  select * into settings_row from public.game_settings where id = 1;
  if settings_row.draw_status = 'completed' then
    raise exception 'The Secret Santa draw has already been completed';
  end if;

  select coalesce(array_agg(p.id order by p.id), array[]::uuid[])
  into participant_ids
  from public.profiles p
  join public.participant_details d on d.user_id = p.id
  where d.is_active = true;

  participant_count := coalesce(array_length(participant_ids, 1), 0);
  if participant_count < 3 then
    raise exception 'At least 3 active participants are required';
  end if;

  if exists (
    select 1
    from public.participant_details d
    join public.profiles p on p.id = d.user_id
    left join public.food_preferences f on f.user_id = p.id
    where d.is_active = true
      and (
        coalesce(p.full_name, '') = ''
        or coalesce(d.delivery_address, '') = ''
        or coalesce(d.city, '') = ''
        or coalesce(d.state, '') = ''
        or coalesce(d.postal_code, '') !~ '^[1-9][0-9]{5}$'
        or coalesce(d.delivery_contact_number, '') = ''
        or f.submitted_at is null
        or coalesce(f.everyday_love, '') = ''
        or coalesce(f.bucket_list, '') = ''
        or coalesce(f.personality_food, '') = ''
        or coalesce(f.never_ever, '') = ''
      )
  ) then
    raise exception 'Every active participant must complete profile and food preferences';
  end if;

  recipient_ids := participant_ids;

  loop
    attempt := attempt + 1;
    recipient_ids := participant_ids;

    for i in reverse participant_count..2 loop
      loop
        random_byte := get_byte(gen_random_bytes(1), 0);
        exit when random_byte < 256 - (256 % i);
      end loop;
      j := 1 + (random_byte % i);
      temp := recipient_ids[i];
      recipient_ids[i] := recipient_ids[j];
      recipient_ids[j] := temp;
    end loop;

    is_derangement := true;
    for i in 1..participant_count loop
      if participant_ids[i] = recipient_ids[i] then
        is_derangement := false;
        exit;
      end if;
    end loop;

    exit when is_derangement;
    if attempt >= 1000 then
      raise exception 'Unable to generate a valid Secret Santa draw';
    end if;
  end loop;

  insert into public.food_preference_snapshots (
    user_id, everyday_love, bucket_list, personality_food, never_ever
  )
  select user_id, everyday_love, bucket_list, personality_food, never_ever
  from public.food_preferences
  where user_id = any(participant_ids)
  on conflict (user_id) do update set
    everyday_love = excluded.everyday_love,
    bucket_list = excluded.bucket_list,
    personality_food = excluded.personality_food,
    never_ever = excluded.never_ever,
    snapped_at = now();

  delete from public.assignments;
  delete from public.spin_events;
  delete from public.game_completions;

  for i in 1..participant_count loop
    insert into public.assignments(santa_id, recipient_id)
    values (participant_ids[i], recipient_ids[i]);
  end loop;

  update public.game_settings
  set
    draw_status = 'completed',
    game_status = 'in_progress',
    draw_completed_at = now()
  where id = 1;

  insert into public.audit_logs(actor_id, action, metadata)
  values (auth.uid(), 'secret_santa_draw_completed',
          jsonb_build_object('participant_count', participant_count));

  return participant_count;
end;
$$;

revoke execute on function public.perform_secret_santa_draw() from public;
grant execute on function public.perform_secret_santa_draw() to authenticated;
