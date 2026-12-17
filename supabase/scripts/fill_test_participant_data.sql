-- TEST DATA ONLY. Run manually in Supabase SQL Editor; do not put this in migrations.
-- Fills blank fields for participant accounts only; admin accounts are untouched.
-- Existing non-empty profile and food answers are preserved.
-- Delivery addresses, city/state and food answers below are fake. Do not use for a real gift exchange.
-- The test delivery contact number reuses each participant's registered mobile number.

begin;

do $$
begin
  if not exists (
    select 1
    from public.profiles
    where role = 'participant'
  ) then
    raise exception 'No participant accounts found; nothing to fill.';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'food_preferences'
      and column_name = 'sweet_surrender'
  ) then
    raise exception 'Apply the food personality migrations before running this script.';
  end if;
end;
$$;

with participants as (
  select
    p.id,
    p.mobile_number,
    row_number() over (order by p.created_at, p.id) as test_number
  from public.profiles p
  where p.role = 'participant'
)
update public.profiles p
set full_name = 'TEST PARTICIPANT ' || lpad(participants.test_number::text, 3, '0')
from participants
where p.id = participants.id
  and btrim(p.full_name) = '';

with participants as (
  select
    p.id,
    p.mobile_number,
    row_number() over (order by p.created_at, p.id) as test_number
  from public.profiles p
  where p.role = 'participant'
)
insert into public.participant_details as existing (
  user_id,
  delivery_address,
  city,
  state,
  postal_code,
  delivery_contact_number
)
select
  p.id,
  'TEST ONLY - NOT A REAL DELIVERY ADDRESS (' || p.id::text || ')',
  'Test City',
  'Test State',
  '999999',
  p.mobile_number
from participants p
on conflict (user_id) do update set
  delivery_address = coalesce(
    nullif(btrim(existing.delivery_address), ''),
    excluded.delivery_address
  ),
  city = coalesce(nullif(btrim(existing.city), ''), excluded.city),
  state = coalesce(nullif(btrim(existing.state), ''), excluded.state),
  postal_code = coalesce(
    nullif(btrim(existing.postal_code), ''),
    excluded.postal_code
  ),
  delivery_contact_number = coalesce(
    nullif(btrim(existing.delivery_contact_number), ''),
    excluded.delivery_contact_number
  );

with participants as (
  select
    p.id,
    row_number() over (order by p.created_at, p.id) as test_number
  from public.profiles p
  where p.role = 'participant'
)
insert into public.food_preferences as existing (
  user_id,
  everyday_love,
  bucket_list,
  childhood_flashback,
  guilty_pleasure,
  sweet_surrender,
  never_ever,
  submitted_at
)
select
  p.id,
  'TEST ANSWER ' || p.test_number || ': Chocolate chip cookies',
  'TEST ANSWER ' || p.test_number || ': Learn to make fresh pasta',
  'TEST ANSWER ' || p.test_number || ': Warm pancakes on a weekend',
  'TEST ANSWER ' || p.test_number || ': Midnight instant noodles',
  'TEST ANSWER ' || p.test_number || ': Mango ice cream',
  'TEST ANSWER ' || p.test_number || ': Black licorice',
  now()
from participants p
on conflict (user_id) do update set
  everyday_love = coalesce(
    nullif(btrim(existing.everyday_love), ''),
    excluded.everyday_love
  ),
  bucket_list = coalesce(
    nullif(btrim(existing.bucket_list), ''),
    excluded.bucket_list
  ),
  childhood_flashback = coalesce(
    nullif(btrim(existing.childhood_flashback), ''),
    excluded.childhood_flashback
  ),
  guilty_pleasure = coalesce(
    nullif(btrim(existing.guilty_pleasure), ''),
    excluded.guilty_pleasure
  ),
  sweet_surrender = coalesce(
    nullif(btrim(existing.sweet_surrender), ''),
    excluded.sweet_surrender
  ),
  never_ever = coalesce(
    nullif(btrim(existing.never_ever), ''),
    excluded.never_ever
  ),
  submitted_at = coalesce(existing.submitted_at, excluded.submitted_at);

commit;

select
  p.full_name,
  p.mobile_number,
  d.delivery_address,
  d.city,
  d.state,
  d.postal_code,
  case
    when p.full_name <> ''
      and d.delivery_address <> ''
      and d.city <> ''
      and d.state <> ''
      and d.postal_code ~ '^[1-9][0-9]{5}$'
      and d.delivery_contact_number <> ''
      and f.submitted_at is not null
      and f.everyday_love <> ''
      and f.bucket_list <> ''
      and f.childhood_flashback <> ''
      and f.guilty_pleasure <> ''
      and f.sweet_surrender <> ''
      and f.never_ever <> ''
    then 'Complete (test data)'
    else 'Still incomplete'
  end as test_completion_status
from public.profiles p
left join public.participant_details d on d.user_id = p.id
left join public.food_preferences f on f.user_id = p.id
where p.role = 'participant'
order by p.created_at, p.id;
