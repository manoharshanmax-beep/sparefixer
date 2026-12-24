-- Sellers, shops, stock, services and mechanics.
create table public.sellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles,
  owner_name text not null, business_name text not null, kind text not null default 'seller' check (kind in ('seller', 'mechanic', 'service_centre')),
  gstin text not null default '', status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  review_note text not null default '', reviewed_by uuid references public.profiles on delete set null, reviewed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.business_documents (
  id uuid primary key default gen_random_uuid(), seller_id uuid not null references public.sellers on delete cascade,
  kind text not null check (kind in ('gst', 'shop_licence', 'identity', 'authorisation', 'other')),
  file_id uuid not null references public.files on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')), note text not null default '',
  created_at timestamptz not null default now()
);
create index business_documents_seller on public.business_documents (seller_id);

-- A shop is public when it is approved, not suspended and not deleted. `closed` is the owner's own temporary switch.
create table public.shops (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers,
  slug text not null unique, name text not null check (length(name) between 3 and 80), owner_name text not null default '',
  kinds text[] not null default '{}', groups text[] not null default '{}',
  about text not null default '', phone text not null, email text not null default '', gstin text not null default '',
  logo text not null default '', cover text not null default '',
  opens text not null default '09:00', closes text not null default '20:00', days text[] not null default '{Mon,Tue,Wed,Thu,Fri,Sat}',
  vehicle_types text[] not null default '{}', brands text not null default '', parts text not null default '',
  delivers boolean not null default true, pickup boolean not null default true, emergency boolean not null default false,
  status text not null default 'pending' check (status in ('draft', 'pending', 'approved', 'rejected', 'suspended')),
  verified boolean not null default false, -- the badge, given by an administrator after checking the papers
  review_note text not null default '', closed boolean not null default false,
  commission_bps integer check (commission_bps between 0 and 5000), -- null = the site's normal rate
  approved_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create index shops_seller on public.shops (seller_id);
create index shops_public on public.shops (status) where deleted_at is null;
create index shops_groups on public.shops using gin (groups);
create index shops_name on public.shops using gin (lower(name) extensions.gin_trgm_ops);

-- The fixed position of the shop. It changes only when the owner moves the pin on the map and confirms it.
create table public.shop_locations (
  shop_id uuid primary key references public.shops on delete cascade,
  address text not null, landmark text not null default '', city text not null, district text not null default '', state text not null,
  pin text not null check (pin ~ '^[1-9][0-9]{5}$'),
  location extensions.geography(point, 4326) not null,
  confirmed_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index shop_locations_point on public.shop_locations using gist (location);
create index shop_locations_city on public.shop_locations (lower(city));

create table public.shop_images (id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops on delete cascade, path text not null, position integer not null default 0);
create index shop_images_shop on public.shop_images (shop_id, position);

create table public.shop_employees (
  shop_id uuid not null references public.shops on delete cascade, user_id uuid not null references public.profiles on delete cascade,
  permissions text[] not null default '{}' check (permissions <@ array['inventory', 'orders', 'bookings', 'enquiries']),
  created_at timestamptz not null default now(), primary key (shop_id, user_id)
);
create index shop_employees_user on public.shop_employees (user_id);

-- One shop's price and stock for one part. stock null = not counted, so it can be asked about but not bought.
-- `reserved` is held for orders that are being paid. The check below makes overselling impossible.
create table public.shop_inventory (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops, product_id uuid not null references public.products,
  sku text not null default '', price_paise bigint check (price_paise > 0), mrp_paise bigint check (mrp_paise > 0),
  stock integer check (stock >= 0), reserved integer not null default 0, low_stock_at integer not null default 5 check (low_stock_at >= 0),
  paused boolean not null default false, hidden boolean not null default false,
  about text not null default '', warranty text not null default '', contents text not null default '', fitting text not null default '',
  photos text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  constraint stock_covers_reserved check (reserved >= 0 and reserved <= coalesce(stock, 0))
);
create unique index shop_inventory_one on public.shop_inventory (shop_id, product_id) where deleted_at is null;
create index shop_inventory_product on public.shop_inventory (product_id) where deleted_at is null;

create table public.shop_services (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops on delete cascade,
  name text not null, price_paise bigint check (price_paise > 0), minutes integer not null default 60 check (minutes between 10 and 1440),
  active boolean not null default true, created_at timestamptz not null default now(), unique (shop_id, name)
);
-- Workshop details, for shops that take bookings. `bays` is how many vehicles they handle at the same time.
create table public.mechanics (
  shop_id uuid primary key references public.shops on delete cascade,
  expertise text[] not null default '{}', takes_bookings boolean not null default false,
  bays integer not null default 1 check (bays between 1 and 50), slot_minutes integer not null default 60 check (slot_minutes between 15 and 480),
  updated_at timestamptz not null default now()
);
create table public.service_bookings (
  id uuid primary key default gen_random_uuid(), ref text not null unique,
  shop_id uuid not null references public.shops, user_id uuid not null references public.profiles,
  service_id uuid references public.shop_services on delete set null, service_name text not null,
  vehicle jsonb, problem text not null default '', photos text[] not null default '{}', phone text not null,
  starts_at timestamptz not null, ends_at timestamptz not null, bay integer not null,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'in_progress', 'completed', 'cancelled', 'declined', 'no_show')),
  price_paise bigint check (price_paise > 0), note text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- The database itself refuses two bookings for the same bay at the same time.
  constraint no_double_booking exclude using gist (shop_id with =, bay with =, tstzrange(starts_at, ends_at) with &&) where (status in ('requested', 'confirmed', 'in_progress'))
);
create index service_bookings_user on public.service_bookings (user_id, starts_at desc);
create index service_bookings_shop on public.service_bookings (shop_id, starts_at);

-- Questions to a shop (is it in stock, what would it cost). shop_id null = to Sparefixer.
create table public.enquiries (
  id uuid primary key default gen_random_uuid(), ref text not null unique,
  user_id uuid not null references public.profiles, shop_id uuid references public.shops, product_id uuid references public.products,
  kind text not null check (kind in ('stock', 'quote', 'question')), vehicle jsonb, phone text not null default '', photos text[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index enquiries_user on public.enquiries (user_id, updated_at desc);
create index enquiries_shop on public.enquiries (shop_id, status, updated_at desc);
create table public.enquiry_messages (
  id uuid primary key default gen_random_uuid(), enquiry_id uuid not null references public.enquiries on delete cascade,
  sender_id uuid references public.profiles on delete set null, from_shop boolean not null, body text not null, quoted_paise bigint check (quoted_paise > 0),
  created_at timestamptz not null default now()
);
create index enquiry_messages_enquiry on public.enquiry_messages (enquiry_id, created_at);

create trigger touch before update on public.sellers for each row execute function public.touch();
create trigger touch before update on public.shops for each row execute function public.touch();
create trigger touch before update on public.shop_locations for each row execute function public.touch();
create trigger touch before update on public.shop_inventory for each row execute function public.touch();
create trigger touch before update on public.mechanics for each row execute function public.touch();
create trigger touch before update on public.service_bookings for each row execute function public.touch();
create trigger touch before update on public.enquiries for each row execute function public.touch();
