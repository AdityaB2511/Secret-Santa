alter table public.participant_details
  add column group_name text,
  add constraint participant_details_group_name_check
    check (
      group_name is null
      or (
        group_name = btrim(group_name)
        and length(group_name) between 1 and 80
      )
    );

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
  rotation integer;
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
        not coalesce(public.profile_completion_status(p.id), false)
        or f.submitted_at is null
        or coalesce(f.everyday_love, '') = ''
        or coalesce(f.bucket_list, '') = ''
        or coalesce(f.childhood_flashback, '') = ''
        or coalesce(f.guilty_pleasure, '') = ''
        or coalesce(f.sweet_surrender, '') = ''
        or coalesce(f.never_ever, '') = ''
      )
  ) then
    raise exception 'Every active participant must complete profile and all six food answers';
  end if;

  -- A half-list rotation minimizes same-group pairs; ungrouped users get unique group keys.
  rotation := participant_count / 2;
  loop
    attempt := attempt + 1;

    with participant_groups as (
      select
        p.id,
        case
          when nullif(btrim(d.group_name), '') is null then 'u:' || p.id::text
          else 'g:' || lower(btrim(d.group_name))
        end as group_key
      from public.profiles p
      join public.participant_details d on d.user_id = p.id
      where d.is_active = true
    ),
    group_orders as materialized (
      select group_key, gen_random_uuid() as group_order
      from (select distinct group_key from participant_groups) groups
    ),
    source_order as (
      select
        participant_groups.id,
        group_orders.group_order,
        gen_random_uuid() as member_order
      from participant_groups
      join group_orders using (group_key)
    ),
    recipient_order as (
      select
        participant_groups.id,
        group_orders.group_order,
        gen_random_uuid() as member_order
      from participant_groups
      join group_orders using (group_key)
    )
    select
      (select array_agg(id order by group_order, member_order) from source_order),
      (select array_agg(id order by group_order, member_order) from recipient_order)
    into participant_ids, recipient_ids;

    if rotation > 0 then
      recipient_ids := array_cat(
        recipient_ids[rotation + 1:participant_count],
        recipient_ids[1:rotation]
      );
    end if;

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
    user_id,
    everyday_love,
    bucket_list,
    never_ever,
    childhood_flashback,
    guilty_pleasure,
    sweet_surrender
  )
  select
    user_id,
    everyday_love,
    bucket_list,
    never_ever,
    childhood_flashback,
    guilty_pleasure,
    sweet_surrender
  from public.food_preferences
  where user_id = any(participant_ids)
  on conflict (user_id) do update set
    everyday_love = excluded.everyday_love,
    bucket_list = excluded.bucket_list,
    never_ever = excluded.never_ever,
    childhood_flashback = excluded.childhood_flashback,
    guilty_pleasure = excluded.guilty_pleasure,
    sweet_surrender = excluded.sweet_surrender,
    snapped_at = now();

  delete from public.assignments where id is not null;
  delete from public.spin_events where id is not null;
  delete from public.game_completions where santa_id is not null;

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
  values (
    auth.uid(),
    'secret_santa_draw_completed',
    jsonb_build_object('participant_count', participant_count)
  );

  return participant_count;
end;
$$;

revoke execute on function public.perform_secret_santa_draw() from public;
grant execute on function public.perform_secret_santa_draw() to authenticated;
