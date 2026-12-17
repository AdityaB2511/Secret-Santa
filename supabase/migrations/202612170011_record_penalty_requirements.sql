alter table public.game_completions
  add column if not exists dessert_penalty boolean not null default false,
  add column if not exists side_or_beverage_penalty boolean not null default false;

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

      update public.spin_events
      set decision = 'accepted'
      where santa_id = current_user_id and spin_number = 2;

      insert into public.game_completions (
        santa_id,
        required_food,
        required_food_type,
        guess_correct,
        dessert_penalty
      )
      values (
        current_user_id,
        second_event.selected_food_text,
        second_event.selected_food_type,
        first_event.guess_correct,
        coalesce(first_event.guess_correct = false, false)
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
      'sideOrBeverageRequired', true,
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

    insert into public.game_completions (
      santa_id,
      required_food,
      required_food_type,
      guess_correct,
      dessert_penalty,
      side_or_beverage_penalty
    )
    values (
      current_user_id,
      third_event.selected_food_text,
      third_event.selected_food_type,
      first_event.guess_correct,
      true,
      true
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
