-- Delivery to a spot on the road, addresses used for one order only, and the profile a customer completes once. Only adds; nothing is dropped.

-- ---- Addresses ----
-- A roadside stop has no house number and often no PIN code or town. The confirmed pin is where the parts go, so that is what it must have.
-- `details` is { accuracy, source, colour, plate, handover } of such a stop.
alter table public.addresses
  add instructions text not null default '' check (length(instructions) <= 300), add details jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and length(details::text) <= 1000),
  add one_time boolean not null default false,
  drop constraint addresses_kind_check, add constraint addresses_kind_check check (kind in ('home', 'work', 'other', 'roadside')),
  drop constraint addresses_pin_check, add constraint addresses_pin_check check (pin ~ '^[1-9][0-9]{5}$' or (kind = 'roadside' and pin = '')),
  add constraint addresses_roadside_spot check (kind <> 'roadside' or location is not null),
  add constraint addresses_one_time_default check (not (one_time and is_default));

-- ---- Profile ----
alter table public.profiles add age smallint check (age between 13 and 110), add profiled_at timestamptz;
