-- Vehicles, and the parts catalogue with its compatibility records.
create table public.vehicle_types (id text primary key, name text not null, many text not null, position integer not null default 0);

create table public.vehicle_brands (
  id uuid primary key default gen_random_uuid(), name text not null unique, logo text not null default '',
  created_at timestamptz not null default now()
);
create table public.vehicle_models (
  id uuid primary key default gen_random_uuid(),
  type_id text not null references public.vehicle_types,
  brand_id uuid not null references public.vehicle_brands,
  name text not null,
  is_electric boolean not null default false,
  years_unchecked boolean not null default false,
  lookalike jsonb, -- [model, photo, cutout] of a close relative, used when there is no photo of this model
  position integer not null default 0, added_by_admin boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  unique (type_id, brand_id, name)
);
create index vehicle_models_brand on public.vehicle_models (brand_id);
create index vehicle_models_name on public.vehicle_models using gin (lower(name) extensions.gin_trgm_ops);

create table public.vehicle_generations (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.vehicle_models on delete cascade,
  name text not null, year_from integer not null, year_to integer not null,
  photo text not null default '', cutout boolean not null default false, position integer not null default 0,
  unique (model_id, name, year_from), check (year_to >= year_from)
);
create table public.vehicle_engines (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.vehicle_models on delete cascade,
  label text not null, capacity_cc integer, code text not null default '', fuel text not null default '',
  unique (model_id, label, fuel)
);
-- `exact` rows come from a maker's own variant list. The others are the broad choices ("1.2L Petrol MT").
create table public.vehicle_variants (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.vehicle_models on delete cascade,
  engine_id uuid references public.vehicle_engines on delete set null,
  series text not null default '', name text not null, fuel text not null default '', transmission text not null default '',
  year_from integer, year_to integer, exact boolean not null default false, position integer not null default 0
);
create index vehicle_variants_model on public.vehicle_variants (model_id);

-- One row for every configuration on record, for reports and lookups.
create view public.vehicles with (security_invoker = true) as
  select m.id as model_id, m.type_id as type, b.name as brand, m.name as model, g.name as generation, g.year_from, g.year_to,
         v.series, v.fuel, e.label as engine, e.capacity_cc, e.code as engine_code, v.transmission, v.name as variant, coalesce(v.exact, false) as exact
  from public.vehicle_models m
  join public.vehicle_brands b on b.id = m.brand_id
  join public.vehicle_generations g on g.model_id = m.id
  left join public.vehicle_variants v on v.model_id = m.id and (v.year_from is null or (v.year_from <= g.year_to and v.year_to >= g.year_from))
  left join public.vehicle_engines e on e.id = v.engine_id
  where m.deleted_at is null;

create table public.user_vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  model_id uuid not null references public.vehicle_models,
  year integer not null, gen text not null default '', series text not null default '', fuel text not null default '',
  engine text not null default '', trans text not null default '', variant text not null default '',
  is_default boolean not null default false, created_at timestamptz not null default now(),
  unique (user_id, model_id, year, gen, series, fuel, engine, trans, variant)
);
create unique index user_vehicles_one_default on public.user_vehicles (user_id) where is_default;

create table public.categories (id text primary key, name text not null, pic text not null default '', position integer not null default 0, hidden boolean not null default false);
create table public.subcategories (
  id uuid primary key default gen_random_uuid(), category_id text not null references public.categories, name text not null,
  position integer not null default 0, unique (category_id, name)
);
create table public.manufacturers (
  id uuid primary key default gen_random_uuid(), name text not null unique, logo text not null default '', is_vehicle_maker boolean not null default false,
  verified boolean not null default false, created_at timestamptz not null default now()
);
create table public.product_sources (id uuid primary key default gen_random_uuid(), url text not null unique, title text not null default '');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default gen_random_uuid()::text, -- the id used in the website's links
  slug text not null default '',
  name text not null check (length(name) between 2 and 120),
  category_id text not null references public.categories,
  subcategory_id uuid references public.subcategories,
  manufacturer_id uuid not null references public.manufacturers,
  part_no text not null check (length(part_no) between 1 and 60),
  part_key text generated always as (lower(regexp_replace(part_no, '[^A-Za-z0-9]', '', 'g'))) stored,
  oem_no text not null default '', alt_part_nos text[] not null default '{}',
  kind text not null default 'Aftermarket' check (kind in ('OEM', 'Aftermarket')),
  about text not null default '',
  mrp_paise bigint check (mrp_paise > 0),
  gst_bps integer check (gst_bps between 0 and 5000), hsn text not null default '',
  warranty text not null default '', contents text not null default '', fitting text not null default '',
  length_mm integer, width_mm integer, height_mm integer, weight_g integer,
  returnable boolean, -- null = the seller has not said
  is_universal boolean not null default false,
  hidden boolean not null default false,
  verification text not null default 'pending' check (verification in ('verified', 'pending', 'rejected')),
  source_id uuid references public.product_sources,
  created_by uuid references public.profiles on delete set null,
  search_text text not null default '',
  search tsvector generated always as (to_tsvector('simple', search_text)) stored,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create unique index products_one_number on public.products (manufacturer_id, part_key) where deleted_at is null;
create index products_category on public.products (category_id, subcategory_id) where deleted_at is null and not hidden;
create index products_part_key on public.products using gin (part_key extensions.gin_trgm_ops);
create index products_search on public.products using gin (search);
create index products_trgm on public.products using gin (search_text extensions.gin_trgm_ops);

create function public.product_search_text() returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_text = lower(concat_ws(' ', new.name, (select name from public.manufacturers where id = new.manufacturer_id),
    (select name from public.subcategories where id = new.subcategory_id), (select name from public.categories where id = new.category_id),
    new.part_no, regexp_replace(new.part_no, '[^A-Za-z0-9]', '', 'g'), new.oem_no, regexp_replace(new.oem_no, '[^A-Za-z0-9]', '', 'g'),
    array_to_string(new.alt_part_nos, ' '), regexp_replace(array_to_string(new.alt_part_nos, ' '), '[^A-Za-z0-9 ]', '', 'g')));
  return new;
end $$;
create trigger search_text before insert or update on public.products for each row execute function public.product_search_text();

create table public.product_images (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products on delete cascade,
  path text not null, kind text not null default 'photo' check (kind in ('photo', 'maker', 'drawing')), position integer not null default 0
);
create index product_images_product on public.product_images (product_id, position);
create table public.product_specifications (
  product_id uuid not null references public.products on delete cascade, name text not null, value text not null, position integer not null default 0,
  primary key (product_id, name)
);
-- confirmed = the maker's record names this exact variant. Otherwise the model is listed and the number must be checked.
create table public.product_compatibility (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products on delete cascade,
  model_id uuid not null references public.vehicle_models on delete cascade,
  gen text not null default '', series text not null default '', year_from integer, year_to integer,
  fuel text not null default '', engine text not null default '', variant text not null default '',
  note text not null default '', confirmed boolean not null default false,
  source_id uuid references public.product_sources, position integer not null default 0
);
create index product_compatibility_product on public.product_compatibility (product_id);
create index product_compatibility_model on public.product_compatibility (model_id, product_id);

create trigger touch before update on public.vehicle_models for each row execute function public.touch();
create trigger touch before update on public.products for each row execute function public.touch();
