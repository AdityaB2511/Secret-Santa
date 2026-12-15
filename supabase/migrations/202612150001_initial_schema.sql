create extension if not exists pgcrypto;

create type public.user_role as enum ('admin', 'participant');
create type public.registration_status as enum ('open', 'closed');
create type public.draw_status as enum ('not_started', 'completed');
create type public.game_status as enum ('not_started', 'in_progress', 'completed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  mobile_number text not null,
  role public.user_role not null default 'participant',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_mobile_format check (mobile_number ~ '^\+91[6-9][0-9]{9}$'),
  constraint profiles_mobile_unique unique (mobile_number)
);

create table public.participant_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  delivery_address text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  delivery_contact_number text not null default '',
  dietary_restrictions text not null default '',
  allergies text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint participant_details_postal_format check (postal_code = '' or postal_code ~ '^[1-9][0-9]{5}$'),
  constraint participant_details_mobile_format check (
    delivery_contact_number = '' or delivery_contact_number ~ '^\+91[6-9][0-9]{9}$'
  )
);

create table public.food_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  everyday_love text not null default '',
  bucket_list text not null default '',
  personality_food text not null default '',
  never_ever text not null default '',
  submitted_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.game_settings (
  id smallint primary key default 1 check (id = 1),
  registration_status public.registration_status not null default 'open',
  draw_status public.draw_status not null default 'not_started',
  game_status public.game_status not null default 'not_started',
  budget numeric(10,2),
  draw_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.game_settings (id) values (1);

create table public.food_preference_snapshots (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  everyday_love text not null,
  bucket_list text not null,
  personality_food text not null,
  never_ever text not null,
  snapped_at timestamptz not null default now()
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  santa_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint assignments_not_self check (santa_id <> recipient_id),
  constraint assignments_unique_santa unique (santa_id),
  constraint assignments_unique_recipient unique (recipient_id)
);

create table public.spin_events (
  id uuid primary key default gen_random_uuid(),
  santa_id uuid not null references public.profiles(id) on delete cascade,
  spin_number smallint not null check (spin_number between 1 and 2),
  selected_food_type text not null
    check (selected_food_type in ('everyday_love', 'bucket_list', 'personality_food')),
  selected_food_text text not null,
  decision text not null
    check (decision in ('accepted', 'rejected', 'compulsory')),
  created_at timestamptz not null default now(),
  constraint spin_events_unique_sequence unique (santa_id, spin_number)
);

create table public.game_completions (
  santa_id uuid primary key references public.profiles(id) on delete cascade,
  required_food text not null,
  required_food_type text not null
    check (required_food_type in ('everyday_love', 'bucket_list', 'personality_food')),
  additional_item text,
  completed_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index profiles_role_idx on public.profiles(role);
create index participant_details_active_idx on public.participant_details(is_active);
create index assignments_santa_idx on public.assignments(santa_id);
create index spin_events_santa_idx on public.spin_events(santa_id, spin_number);
create index audit_logs_actor_idx on public.audit_logs(actor_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger participant_details_updated_at before update on public.participant_details
  for each row execute function public.set_updated_at();
create trigger food_preferences_updated_at before update on public.food_preferences
  for each row execute function public.set_updated_at();
create trigger game_settings_updated_at before update on public.game_settings
  for each row execute function public.set_updated_at();
