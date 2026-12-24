-- People: profiles, roles, addresses, and the helpers every other table uses.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists btree_gist with schema extensions;

create function public.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- The id is the Supabase Auth user id. There is no foreign key to auth.users on purpose:
-- orders and invoices must survive when someone deletes their account.
create table public.profiles (
  id uuid primary key,
  name text not null default '' check (length(name) <= 80),
  email text,
  phone text,
  photo text not null default '',
  status text not null default 'active' check (status in ('active', 'blocked', 'deleted')),
  signed_out_at timestamptz,
  wants_email boolean not null default true,
  wants_push boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index profiles_email on public.profiles (lower(email));
create index profiles_phone on public.profiles (phone);
create index profiles_seen on public.profiles (last_seen_at);

create table public.roles (id text primary key, name text not null, self_service boolean not null default false);
insert into public.roles (id, name, self_service) values
  ('customer', 'Customer', true), ('seller', 'Spare parts seller', true), ('mechanic', 'Mechanic', true),
  ('service_centre', 'Authorised service centre', true), ('delivery_partner', 'Delivery partner', false),
  ('admin', 'Administrator', false), ('super_admin', 'Super administrator', false);

-- `permissions` is used for administrators only: which parts of the admin panel they may open.
create table public.user_roles (
  user_id uuid not null references public.profiles on delete cascade,
  role text not null references public.roles,
  permissions text[] not null default '{}',
  granted_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role on public.user_roles (role);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  name text not null, phone text not null, line text not null, landmark text not null default '',
  city text not null, district text not null default '', state text not null,
  pin text not null check (pin ~ '^[1-9][0-9]{5}$'),
  location extensions.geography(point, 4326),
  is_default boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create index addresses_user on public.addresses (user_id) where deleted_at is null;
create unique index addresses_one_default on public.addresses (user_id) where is_default and deleted_at is null;

-- Every uploaded file. `private` holds business papers and proof of delivery, opened with signed links only.
create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles on delete set null,
  bucket text not null check (bucket in ('public', 'private')),
  path text not null unique, mime text not null, bytes integer not null,
  created_at timestamptz not null default now()
);
create index files_owner on public.files (owner_id);

create table public.system_settings (
  key text primary key, value jsonb not null, is_public boolean not null default false,
  updated_by uuid references public.profiles on delete set null, updated_at timestamptz not null default now()
);
insert into public.system_settings (key, value, is_public) values
  ('delivery_pins', '["6250","6251","6262","6285"]', true),
  ('delivery_area', '"Madurai, Sattur and Kovilpatti"', true),
  ('delivery_fee_paise', 'null', true),
  ('free_delivery_over_paise', 'null', true),
  ('cod_enabled', 'true', true),
  ('online_payment_enabled', 'false', true),
  ('orders_open', 'false', true),
  ('return_days', '7', true),
  ('commission_bps', '0', false),
  ('delivery_partner_fee_paise', '0', false),
  ('notice', '""', true);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles on delete set null,
  action text not null, target text not null default '', details jsonb not null default '{}',
  ip text not null default '', created_at timestamptz not null default now()
);
create index audit_logs_time on public.audit_logs (created_at desc);
create index audit_logs_actor on public.audit_logs (actor_id);

create trigger touch before update on public.profiles for each row execute function public.touch();
create trigger touch before update on public.addresses for each row execute function public.touch();
create trigger touch before update on public.system_settings for each row execute function public.touch();
