create table public.public_signup_rate_limits (
  subject_hash text primary key
    check (subject_hash ~ '^[0-9a-f]{64}$'),
  attempt_count integer not null check (attempt_count > 0),
  window_started_at timestamptz not null
);

alter table public.public_signup_rate_limits enable row level security;
revoke all on public.public_signup_rate_limits from anon, authenticated;
grant all on public.public_signup_rate_limits to service_role;

create or replace function public.consume_public_signup_attempt(
  p_subject_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_attempt_count integer;
begin
  if p_subject_hash !~ '^[0-9a-f]{64}$'
     or p_limit < 1
     or p_window_seconds < 1 then
    raise exception 'Invalid public signup rate limit parameters';
  end if;

  insert into public.public_signup_rate_limits (
    subject_hash, attempt_count, window_started_at
  )
  values (p_subject_hash, 1, now())
  on conflict (subject_hash) do update
  set
    attempt_count = case
      when public.public_signup_rate_limits.window_started_at
        <= now() - make_interval(secs => p_window_seconds)
      then 1
      else public.public_signup_rate_limits.attempt_count + 1
    end,
    window_started_at = case
      when public.public_signup_rate_limits.window_started_at
        <= now() - make_interval(secs => p_window_seconds)
      then now()
      else public.public_signup_rate_limits.window_started_at
    end
  returning attempt_count into current_attempt_count;

  return current_attempt_count <= p_limit;
end;
$$;

revoke execute on function public.consume_public_signup_attempt(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_public_signup_attempt(text, integer, integer)
  to service_role;
