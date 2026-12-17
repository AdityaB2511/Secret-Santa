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
    raise exception 'pgcrypto extension is not installed; cannot configure Secret Santa draw randomness.';
  end if;

  execute format(
    'alter function public.perform_secret_santa_draw() set search_path = public, %I, pg_temp',
    pgcrypto_schema
  );
end;
$$;
