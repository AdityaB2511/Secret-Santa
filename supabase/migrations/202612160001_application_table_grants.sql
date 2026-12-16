grant usage on schema public to authenticated, service_role;

grant select on table
  public.profiles,
  public.participant_details,
  public.food_preferences,
  public.game_settings,
  public.food_preference_snapshots,
  public.assignments,
  public.spin_events,
  public.game_completions,
  public.audit_logs
to authenticated;

grant update (full_name, mobile_number)
  on table public.profiles to authenticated;

grant update (
  delivery_address,
  city,
  state,
  postal_code,
  delivery_contact_number,
  dietary_restrictions,
  allergies
) on table public.participant_details to authenticated;

grant insert, update on table public.food_preferences to authenticated;

grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
