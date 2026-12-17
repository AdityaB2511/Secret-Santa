alter table public.spin_events
  drop constraint if exists spin_events_spin_number_check;
alter table public.spin_events
  add constraint spin_events_spin_number_check
  check (spin_number between 1 and 3);

alter table public.spin_events
  add column if not exists guessed_recipient_id uuid references public.profiles(id),
  add column if not exists guess_correct boolean;

alter table public.game_completions
  add column if not exists dessert_item text,
  add column if not exists side_or_beverage text,
  add column if not exists guess_correct boolean;

drop policy participant_details_own_read on public.participant_details;
create policy participant_details_own_read on public.participant_details
  for select to authenticated
  using (
    public.is_admin()
    or (public.participant_access_is_open() and user_id = auth.uid())
  );

drop policy food_preferences_own_read on public.food_preferences;
create policy food_preferences_own_read on public.food_preferences
  for select to authenticated
  using (
    public.is_admin()
    or (public.participant_access_is_open() and user_id = auth.uid())
  );

drop policy snapshots_assigned_read on public.food_preference_snapshots;
create policy snapshots_assigned_read on public.food_preference_snapshots
  for select to authenticated
  using (
    public.is_admin()
    or (public.participant_access_is_open() and user_id = auth.uid())
  );

create or replace function public.reveal_next_food_choice(
  p_santa_id uuid,
  p_recipient_id uuid,
  p_spin_number smallint
)
returns public.spin_events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  snapshot_row public.food_preference_snapshots%rowtype;
  new_event public.spin_events%rowtype;
  available_types text[] := array[
    'everyday_love',
    'bucket_list',
    'childhood_flashback'
  ];
  used_type text;
  selected_type text;
  selected_text text;
  available_count integer;
  random_byte integer;
begin
  if p_spin_number not between 1 and 3 then
    raise exception 'Choice number must be between 1 and 3';
  end if;

  select * into snapshot_row
  from public.food_preference_snapshots
  where user_id = p_recipient_id;
  if not found then
    raise exception 'Recipient food snapshot unavailable';
  end if;

  for used_type in
    select selected_food_type
    from public.spin_events
    where santa_id = p_santa_id
  loop
    available_types := array_remove(available_types, used_type);
  end loop;

  if nullif(btrim(snapshot_row.everyday_love), '') is null then
    available_types := array_remove(available_types, 'everyday_love');
  end if;
  if nullif(btrim(snapshot_row.bucket_list), '') is null then
    available_types := array_remove(available_types, 'bucket_list');
  end if;
  if nullif(btrim(snapshot_row.childhood_flashback), '') is null then
    available_types := array_remove(available_types, 'childhood_flashback');
  end if;

  available_count := coalesce(cardinality(available_types), 0);
  if available_count = 0 then
    raise exception 'No unrevealed eligible food choices remain';
  end if;

  loop
    random_byte := get_byte(gen_random_bytes(1), 0);
    exit when random_byte < 256 - (256 % available_count);
  end loop;
  selected_type := available_types[1 + (random_byte % available_count)];

  selected_text := case selected_type
    when 'everyday_love' then snapshot_row.everyday_love
    when 'bucket_list' then snapshot_row.bucket_list
    when 'childhood_flashback' then snapshot_row.childhood_flashback
  end;

  insert into public.spin_events (
    santa_id,
    spin_number,
    selected_food_type,
    selected_food_text,
    decision
  )
  values (
    p_santa_id,
    p_spin_number,
    selected_type,
    selected_text,
    case when p_spin_number = 3 then 'compulsory' else 'pending' end
  )
  returning * into new_event;

  return new_event;
end;
$$;

revoke execute on function public.reveal_next_food_choice(uuid, uuid, smallint)
  from public, anon, authenticated;

create or replace function public.update_game_status_if_all_complete()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  active_count integer;
  completed_count integer;
begin
  select count(*) into active_count
  from public.participant_details
  where is_active = true;

  select count(*) into completed_count
  from public.game_completions c
  join public.participant_details d on d.user_id = c.santa_id
  where d.is_active = true;

  if active_count > 0 and completed_count = active_count then
    update public.game_settings
    set game_status = 'completed'
    where id = 1;
  end if;
end;
$$;

revoke execute on function public.update_game_status_if_all_complete()
  from public, anon, authenticated;

create or replace function public.advance_secret_santa_game(
  p_action text,
  p_guess_recipient_id uuid default null,
  p_dessert text default null,
  p_side_or_beverage text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  current_role public.user_role;
  assigned_recipient_id uuid;
  current_draw_status public.draw_status;
  first_event public.spin_events%rowtype;
  second_event public.spin_events%rowtype;
  third_event public.spin_events%rowtype;
  completion public.game_completions%rowtype;
  dessert_value text;
  side_value text;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select role into current_role
  from public.profiles
  where id = current_user_id;
  if not found then
    raise exception 'User profile not found';
  end if;
  if current_role = 'participant' and not public.participant_access_is_open() then
    raise exception 'Participant app access has not opened yet';
  end if;

  select draw_status into current_draw_status
  from public.game_settings
  where id = 1;
  if current_draw_status is distinct from 'completed' then
    raise exception 'The draw is not complete';
  end if;

  select recipient_id into assigned_recipient_id
  from public.assignments
  where santa_id = current_user_id
  for update;
  if not found then
    raise exception 'No recipient assignment found';
  end if;

  select * into completion
  from public.game_completions
  where santa_id = current_user_id;
  if found then
    return jsonb_build_object('completed', true);
  end if;

  if p_action = 'reveal_first' then
    select * into first_event
    from public.spin_events
    where santa_id = current_user_id and spin_number = 1;
    if not found then
      first_event := public.reveal_next_food_choice(
        current_user_id,
        assigned_recipient_id,
        1
      );
    end if;

    return jsonb_build_object(
      'spinNumber', 1,
      'foodType', first_event.selected_food_type,
      'foodText', first_event.selected_food_text,
      'decision', first_event.decision
    );
  end if;

  select * into first_event
  from public.spin_events
  where santa_id = current_user_id and spin_number = 1
  for update;
  if not found then
    raise exception 'Reveal the first food choice first';
  end if;

  if p_action = 'accept_first' then
    if first_event.decision = 'rejected' then
      raise exception 'The first food choice was already rejected';
    end if;
    if first_event.decision = 'pending' then
      update public.spin_events
      set decision = 'accepted'
      where santa_id = current_user_id and spin_number = 1;
    end if;

    insert into public.game_completions (
      santa_id,
      required_food,
      required_food_type
    )
    values (
      current_user_id,
      first_event.selected_food_text,
      first_event.selected_food_type
    );
    perform public.update_game_status_if_all_complete();
    return jsonb_build_object('completed', true, 'guessCorrect', null);
  end if;

  if p_action = 'reject_first' then
    if first_event.decision = 'accepted' then
      raise exception 'The first food choice was already accepted';
    end if;
    if first_event.decision = 'pending' then
      update public.spin_events
      set decision = 'rejected'
      where santa_id = current_user_id and spin_number = 1;
    end if;

    return jsonb_build_object('requiresGuess', true);
  end if;

  if p_action = 'submit_guess' then
    if first_event.decision <> 'rejected' then
      raise exception 'Reject the first food choice before guessing';
    end if;

    if first_event.guessed_recipient_id is not null then
      select * into second_event
      from public.spin_events
      where santa_id = current_user_id and spin_number = 2;
      if not found then
        raise exception 'The second food choice is unavailable';
      end if;
    else
      if p_guess_recipient_id is null
        or p_guess_recipient_id = current_user_id
        or not exists (
          select 1
          from public.assignments
          where recipient_id = p_guess_recipient_id
        ) then
        raise exception 'Choose a valid participant name for your one guess';
      end if;

      update public.spin_events
      set
        guessed_recipient_id = p_guess_recipient_id,
        guess_correct = p_guess_recipient_id = assigned_recipient_id
      where santa_id = current_user_id and spin_number = 1
      returning * into first_event;

      select * into second_event
      from public.spin_events
      where santa_id = current_user_id and spin_number = 2;
      if not found then
        second_event := public.reveal_next_food_choice(
          current_user_id,
          assigned_recipient_id,
          2
        );
      end if;
    end if;

    return jsonb_build_object(
      'guessCorrect', first_event.guess_correct,
      'spinNumber', 2,
      'foodType', second_event.selected_food_type,
      'foodText', second_event.selected_food_text
    );
  end if;

  if p_action = 'accept_second' or p_action = 'reject_second' then
    if first_event.decision <> 'rejected'
      or first_event.guessed_recipient_id is null then
      raise exception 'Submit your one guess before choosing the second food';
    end if;

    select * into second_event
    from public.spin_events
    where santa_id = current_user_id and spin_number = 2
    for update;
    if not found then
      raise exception 'The second food choice is unavailable';
    end if;

    if p_action = 'accept_second' then
      if second_event.decision <> 'pending' then
        raise exception 'The second food choice is no longer available';
      end if;

      dessert_value := nullif(btrim(p_dessert), '');
      if first_event.guess_correct = false and dessert_value is null then
        raise exception 'Enter the dessert owed for the incorrect guess';
      end if;
      if dessert_value is not null and length(dessert_value) > 160 then
        raise exception 'Dessert must be 160 characters or fewer';
      end if;

      update public.spin_events
      set decision = 'accepted'
      where santa_id = current_user_id and spin_number = 2;

      insert into public.game_completions (
        santa_id,
        required_food,
        required_food_type,
        dessert_item,
        guess_correct
      )
      values (
        current_user_id,
        second_event.selected_food_text,
        second_event.selected_food_type,
        dessert_value,
        first_event.guess_correct
      );
      perform public.update_game_status_if_all_complete();
      return jsonb_build_object('completed', true, 'guessCorrect', first_event.guess_correct);
    end if;

    if second_event.decision = 'rejected' then
      select * into third_event
      from public.spin_events
      where santa_id = current_user_id and spin_number = 3;
      if not found then
        raise exception 'The compulsory third food choice is unavailable';
      end if;
    elsif second_event.decision = 'pending' then
      update public.spin_events
      set decision = 'rejected'
      where santa_id = current_user_id and spin_number = 2;

      select * into third_event
      from public.spin_events
      where santa_id = current_user_id and spin_number = 3;
      if not found then
        third_event := public.reveal_next_food_choice(
          current_user_id,
          assigned_recipient_id,
          3
        );
      end if;
    else
      raise exception 'The second food choice was already accepted';
    end if;

    return jsonb_build_object(
      'spinNumber', 3,
      'foodType', third_event.selected_food_type,
      'foodText', third_event.selected_food_text,
      'decision', 'compulsory',
      'dessertRequired', true,
      'guessCorrect', first_event.guess_correct
    );
  end if;

  if p_action = 'complete_third' then
    if first_event.decision <> 'rejected'
      or first_event.guessed_recipient_id is null then
      raise exception 'Submit your one guess before completing the third choice';
    end if;

    select * into second_event
    from public.spin_events
    where santa_id = current_user_id and spin_number = 2;
    if not found or second_event.decision <> 'rejected' then
      raise exception 'Reject the second food choice before the compulsory third choice';
    end if;

    select * into third_event
    from public.spin_events
    where santa_id = current_user_id and spin_number = 3;
    if not found or third_event.decision <> 'compulsory' then
      raise exception 'The compulsory third food choice is unavailable';
    end if;

    dessert_value := nullif(btrim(p_dessert), '');
    side_value := nullif(btrim(p_side_or_beverage), '');
    if dessert_value is null then
      raise exception 'Enter the dessert you will order';
    end if;
    if side_value is null then
      raise exception 'Enter the beverage or side dish you will order';
    end if;
    if length(dessert_value) > 160 or length(side_value) > 160 then
      raise exception 'Dessert and beverage or side dish must each be 160 characters or fewer';
    end if;

    insert into public.game_completions (
      santa_id,
      required_food,
      required_food_type,
      dessert_item,
      side_or_beverage,
      guess_correct
    )
    values (
      current_user_id,
      third_event.selected_food_text,
      third_event.selected_food_type,
      dessert_value,
      side_value,
      first_event.guess_correct
    );
    perform public.update_game_status_if_all_complete();
    return jsonb_build_object('completed', true, 'guessCorrect', first_event.guess_correct);
  end if;

  raise exception 'Unknown game action';
end;
$$;

revoke execute on function public.advance_secret_santa_game(text, uuid, text, text)
  from public, anon;
grant execute on function public.advance_secret_santa_game(text, uuid, text, text)
  to authenticated;

do $$
declare
  pgcrypto_schema text;
begin
  select n.nspname
  into pgcrypto_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if pgcrypto_schema is null then
    raise exception 'pgcrypto extension is not installed; cannot configure food choice randomness.';
  end if;

  execute format(
    'alter function public.reveal_next_food_choice(uuid, uuid, smallint) set search_path = public, %I, pg_temp',
    pgcrypto_schema
  );
end;
$$;
