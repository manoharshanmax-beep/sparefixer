-- Carts, orders, payments, delivery, returns and money.
create table public.carts (user_id uuid primary key references public.profiles on delete cascade, updated_at timestamptz not null default now());
create table public.cart_items (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.carts (user_id) on delete cascade,
  inventory_id uuid not null references public.shop_inventory on delete cascade,
  vehicle jsonb, vehicle_key text not null default '', qty integer not null check (qty between 1 and 99), saved boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, inventory_id, vehicle_key)
);
-- A saved part is either a catalogue part or one shop's offer of it.
create table public.wishlists (
  user_id uuid not null references public.profiles on delete cascade, product_id uuid not null references public.products on delete cascade,
  inventory_id uuid references public.shop_inventory on delete cascade, created_at timestamptz not null default clock_timestamp(),
  unique nulls not distinct (user_id, product_id, inventory_id)
);
create table public.comparison_items (like public.wishlists including defaults, unique nulls not distinct (user_id, product_id, inventory_id),
  foreign key (user_id) references public.profiles on delete cascade, foreign key (product_id) references public.products on delete cascade, foreign key (inventory_id) references public.shop_inventory on delete cascade);
create table public.recently_viewed (like public.wishlists including defaults, unique nulls not distinct (user_id, product_id, inventory_id),
  foreign key (user_id) references public.profiles on delete cascade, foreign key (product_id) references public.products on delete cascade, foreign key (inventory_id) references public.shop_inventory on delete cascade);
-- Shops and mechanics. A public map listing has no row in `shops`, so its details are kept here.
create table public.favourite_shops (
  user_id uuid not null references public.profiles on delete cascade, place_id text not null, shop_id uuid references public.shops on delete cascade,
  place jsonb, created_at timestamptz not null default clock_timestamp(), primary key (user_id, place_id), check (shop_id is not null or place is not null)
);
create table public.search_history (
  id bigint generated always as identity primary key, user_id uuid references public.profiles on delete cascade,
  query text not null, results integer not null default 0, cleared boolean not null default false, created_at timestamptz not null default now()
);
create index search_history_user on public.search_history (user_id, created_at desc);
create index search_history_query on public.search_history (lower(query), created_at);

create table public.coupons (
  id uuid primary key default gen_random_uuid(), code text not null unique check (code = upper(code)), about text not null default '',
  kind text not null check (kind in ('percent', 'flat')), value integer not null check (value > 0), -- percent in basis points, flat in paise
  max_discount_paise bigint check (max_discount_paise > 0), min_order_paise bigint not null default 0,
  shop_id uuid references public.shops, starts_at timestamptz not null default now(), ends_at timestamptz,
  usage_limit integer check (usage_limit > 0), per_user_limit integer not null default 1 check (per_user_limit > 0),
  active boolean not null default true, created_at timestamptz not null default now(), check (kind = 'flat' or value <= 10000)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(), ref text not null unique,
  user_id uuid not null references public.profiles, idempotency_key text not null,
  status text not null default 'placed' check (status in ('payment_pending', 'placed', 'accepted', 'processing', 'packed', 'ready_for_pickup', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'return_requested', 'returned', 'refunded')),
  payment_method text not null check (payment_method in ('cod', 'online')),
  address jsonb not null, phone text not null, subtotal_paise bigint not null, discount_paise bigint not null default 0, shipping_paise bigint not null default 0,
  total_paise bigint not null check (total_paise >= 0), coupon_id uuid references public.coupons, note text not null default '',
  is_test boolean not null default true, -- true while the shop is not open for real orders
  expires_at timestamptz, placed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key), check (total_paise = subtotal_paise - discount_paise + shipping_paise)
);
create index orders_user on public.orders (user_id, created_at desc);
create index orders_status on public.orders (status, created_at desc);
create index orders_expiring on public.orders (expires_at) where status = 'payment_pending';
create table public.coupon_uses (coupon_id uuid not null references public.coupons, user_id uuid not null references public.profiles, order_id uuid primary key references public.orders on delete cascade, created_at timestamptz not null default now());
create index coupon_uses_coupon on public.coupon_uses (coupon_id, user_id);

-- One per shop in the order. Each shop packs, sends and settles its own part.
create table public.seller_orders (
  id uuid primary key default gen_random_uuid(), ref text not null unique,
  order_id uuid not null references public.orders on delete cascade, shop_id uuid not null references public.shops,
  status text not null check (status in ('payment_pending', 'placed', 'accepted', 'processing', 'packed', 'ready_for_pickup', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'return_requested', 'returned', 'refunded')),
  method text not null check (method in ('delivery', 'pickup')),
  subtotal_paise bigint not null, discount_paise bigint not null default 0, shipping_paise bigint not null default 0, total_paise bigint not null,
  commission_bps integer not null default 0, cancel_reason text not null default '', cancelled_by text not null default '',
  courier text not null default '', tracking_no text not null default '', otp_attempts integer not null default 0,
  delivered_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (order_id, shop_id), check (total_paise = subtotal_paise - discount_paise + shipping_paise)
);
create index seller_orders_shop on public.seller_orders (shop_id, status, created_at desc);
create table public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders on delete cascade,
  seller_order_id uuid not null references public.seller_orders on delete cascade,
  inventory_id uuid not null references public.shop_inventory, product_id uuid not null references public.products,
  name text not null, maker text not null, part_no text not null, hsn text not null default '', gst_bps integer,
  vehicle jsonb, fit text not null check (fit in ('confirmed', 'check', 'universal')),
  qty integer not null check (qty > 0), price_paise bigint not null check (price_paise > 0), mrp_paise bigint, discount_paise bigint not null default 0,
  total_paise bigint not null, returnable boolean, check (total_paise = price_paise * qty - discount_paise)
);
create index order_items_order on public.order_items (order_id);
create index order_items_seller_order on public.order_items (seller_order_id);
create index order_items_product on public.order_items (product_id);
create table public.order_events (
  id bigint generated always as identity primary key, order_id uuid not null references public.orders on delete cascade,
  seller_order_id uuid references public.seller_orders on delete cascade, status text not null, note text not null default '',
  actor_id uuid references public.profiles on delete set null, created_at timestamptz not null default clock_timestamp()
);
create index order_events_order on public.order_events (order_id, id);

-- held = waiting for payment, committed = taken out of stock, released = put back.
create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders on delete cascade,
  order_item_id uuid not null unique references public.order_items on delete cascade, inventory_id uuid not null references public.shop_inventory,
  qty integer not null check (qty > 0), state text not null default 'held' check (state in ('held', 'committed', 'released')),
  expires_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index stock_reservations_order on public.stock_reservations (order_id);
create index stock_reservations_inventory on public.stock_reservations (inventory_id) where state = 'held';

-- Online: one payment for the whole order. Cash on delivery: one for each shop's part, because each is collected separately.
create table public.payments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders on delete cascade, seller_order_id uuid unique references public.seller_orders on delete cascade,
  collected_by text not null default '' check (collected_by in ('', 'shop', 'partner')),
  provider text not null check (provider in ('razorpay', 'cod')), provider_order_id text unique, provider_payment_id text unique,
  amount_paise bigint not null check (amount_paise >= 0), refunded_paise bigint not null default 0,
  status text not null check (status in ('created', 'failed', 'captured', 'due', 'collected', 'cancelled')),
  method text not null default '', error text not null default '', test_mode boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (refunded_paise between 0 and amount_paise)
);
create index payments_order on public.payments (order_id);
create table public.payment_events (
  id bigint generated always as identity primary key, provider text not null, event_id text not null, type text not null,
  payload jsonb not null, handled_at timestamptz, error text not null default '', created_at timestamptz not null default now(), unique (provider, event_id)
);

create table public.invoice_numbers (shop_id uuid not null references public.shops, year text not null, last integer not null default 0, primary key (shop_id, year));
create table public.invoices (
  id uuid primary key default gen_random_uuid(), number text not null, shop_id uuid not null references public.shops,
  order_id uuid not null references public.orders on delete cascade, seller_order_id uuid not null unique references public.seller_orders on delete cascade,
  data jsonb not null, issued_at timestamptz not null default now(), unique (shop_id, number)
);

create table public.delivery_partners (
  user_id uuid primary key references public.profiles, name text not null, phone text not null,
  vehicle_kind text not null default 'bike', vehicle_no text not null default '', city text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')), available boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.shipments (
  id uuid primary key default gen_random_uuid(), seller_order_id uuid not null unique references public.seller_orders on delete cascade,
  partner_id uuid references public.delivery_partners (user_id),
  status text not null default 'unassigned' check (status in ('unassigned', 'assigned', 'accepted', 'picked_up', 'out_for_delivery', 'delivered', 'failed', 'cancelled')),
  courier text not null default '', courier_ref text not null default '', tracking_url text not null default '',
  fee_paise bigint not null default 0, proof uuid references public.files on delete set null, note text not null default '',
  assigned_at timestamptz, accepted_at timestamptz, picked_at timestamptz, delivered_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index shipments_partner on public.shipments (partner_id, status);
create table public.delivery_tracking (
  id bigint generated always as identity primary key, shipment_id uuid not null references public.shipments on delete cascade,
  location extensions.geography(point, 4326) not null, accuracy_m real, created_at timestamptz not null default now()
);
create index delivery_tracking_shipment on public.delivery_tracking (shipment_id, id desc);

create table public.returns (
  id uuid primary key default gen_random_uuid(), ref text not null unique, order_item_id uuid not null references public.order_items on delete cascade,
  seller_order_id uuid not null references public.seller_orders on delete cascade, user_id uuid not null references public.profiles,
  qty integer not null check (qty > 0), reason text not null, details text not null default '', photos text[] not null default '{}',
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'received', 'refunded', 'cancelled')),
  note text not null default '', restock boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index returns_one_open on public.returns (order_item_id) where status in ('requested', 'approved', 'received');
create index returns_user on public.returns (user_id, created_at desc);
create table public.refunds (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.payments on delete cascade, order_id uuid not null references public.orders on delete cascade,
  seller_order_id uuid references public.seller_orders on delete cascade, return_id uuid unique references public.returns on delete cascade,
  amount_paise bigint not null check (amount_paise > 0), status text not null default 'pending' check (status in ('pending', 'processing', 'processed', 'failed')),
  provider_refund_id text unique, settlement_id uuid, reference text not null default '', reason text not null default '', error text not null default '', attempts integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index refunds_order on public.refunds (order_id);
create index refunds_waiting on public.refunds (status) where status in ('pending', 'processing');

create table public.settlements (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops, up_to timestamptz not null,
  orders integer not null, sales_paise bigint not null, refunds_paise bigint not null, commission_paise bigint not null, collected_paise bigint not null default 0,
  net_paise bigint not null, status text not null default 'due' check (status in ('due', 'paid')), reference text not null default '',
  created_by uuid references public.profiles on delete set null, paid_at timestamptz, created_at timestamptz not null default now()
);
create index settlements_shop on public.settlements (shop_id, created_at desc);
alter table public.refunds add foreign key (settlement_id) references public.settlements on delete set null;
create table public.commissions (
  id uuid primary key default gen_random_uuid(), seller_order_id uuid not null unique references public.seller_orders on delete cascade, shop_id uuid not null references public.shops,
  bps integer not null, base_paise bigint not null, amount_paise bigint not null, settlement_id uuid references public.settlements on delete set null, created_at timestamptz not null default now()
);
create index commissions_open on public.commissions (shop_id) where settlement_id is null;
-- Every movement of money, once.
create table public.transactions (
  id bigint generated always as identity primary key, kind text not null check (kind in ('payment', 'cash_collected', 'refund', 'settlement')),
  amount_paise bigint not null, order_id uuid references public.orders on delete set null, shop_id uuid references public.shops, payment_id uuid references public.payments on delete set null,
  refund_id uuid unique references public.refunds on delete set null, settlement_id uuid unique references public.settlements on delete set null, created_at timestamptz not null default now()
);
create unique index transactions_one_payment on public.transactions (payment_id) where kind in ('payment', 'cash_collected');

create table public.reviews (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles, product_id uuid references public.products, shop_id uuid not null references public.shops,
  order_item_id uuid unique references public.order_items on delete cascade, booking_id uuid unique references public.service_bookings on delete cascade,
  stars integer not null check (stars between 1 and 5), body text not null default '', reply text not null default '', hidden boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (num_nonnulls(order_item_id, booking_id) = 1) -- only real buyers and real bookings can be reviewed
);
create index reviews_product on public.reviews (product_id) where not hidden;
create index reviews_shop on public.reviews (shop_id) where not hidden;

do $$ declare t text; begin
  foreach t in array array['carts', 'cart_items', 'orders', 'seller_orders', 'stock_reservations', 'payments', 'delivery_partners', 'shipments', 'returns', 'refunds', 'reviews'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch()', t);
  end loop;
end $$;
