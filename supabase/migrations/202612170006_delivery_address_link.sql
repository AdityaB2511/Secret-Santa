alter table public.participant_details
  add column if not exists delivery_address_link text;

alter table public.participant_details
  drop constraint if exists participant_details_delivery_address_link_https;

alter table public.participant_details
  add constraint participant_details_delivery_address_link_https
  check (
    delivery_address_link is null
    or (
      btrim(delivery_address_link) <> ''
      and length(delivery_address_link) <= 2048
      and delivery_address_link ~ '^https://[^[:space:]]+$'
    )
  );

grant update (delivery_address_link)
  on table public.participant_details to authenticated;
