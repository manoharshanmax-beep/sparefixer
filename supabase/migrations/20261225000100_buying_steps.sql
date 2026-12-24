-- Buying step by step: the checkout is kept on the server, addresses say more, orders have a delivery date, and a return can be a replacement.

-- ---- Addresses ----
-- `line` stays the whole first line (house, street, area), so everything that prints an address keeps working.
alter table public.addresses
  add alt_phone text not null default '', add house text not null default '', add street text not null default '', add area text not null default '',
  add country text not null default 'India', add kind text not null default 'home' check (kind in ('home', 'work', 'other'));
update public.addresses set street = line;

-- ---- Checkout ----
-- One row for each time someone starts to buy. The order it becomes is written here once, so one checkout can never make two orders.
create table public.checkout_sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
  source text not null check (source in ('cart', 'now')), items jsonb not null check (jsonb_typeof(items) = 'array'),
  address_id uuid references public.addresses on delete set null, methods jsonb not null default '{}', coupon text not null default '',
  payment text not null default '' check (payment in ('', 'cod', 'online')), note text not null default '', order_id uuid unique references public.orders on delete cascade,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index checkout_sessions_user on public.checkout_sessions (user_id, created_at desc);
create trigger touch before update on public.checkout_sessions for each row execute function public.touch();
alter table public.checkout_sessions enable row level security;
revoke all on public.checkout_sessions from anon, authenticated;
grant select on public.checkout_sessions to authenticated;
create policy "yours" on public.checkout_sessions for select to authenticated using (user_id = (select auth.uid()));

-- What was bought leaves the cart once the order is certain, so an order from the cart is marked.
alter table public.orders add from_cart boolean not null default false;

-- ---- Delivery dates. Only what the shop itself says, never a guess ----
alter table public.shops add delivery_days integer check (delivery_days between 0 and 60);
alter table public.seller_orders add expected_on date;

-- ---- Returns ----
alter table public.returns
  add want text not null default 'refund' check (want in ('refund', 'replacement')), add collect boolean not null default false, add collect_on date, add sent_with text not null default '',
  drop constraint returns_status_check, add constraint returns_status_check check (status in ('requested', 'approved', 'rejected', 'received', 'refunded', 'replaced', 'cancelled'));

-- Returns and refunds are followed live too, by the customer and the shop.
create function public.tell_back() returns trigger language plpgsql set search_path = '' as $$
declare o record;
begin
  select x.user_id, x.ref, so.shop_id into o from public.seller_orders so join public.orders x on x.id = so.order_id where so.id = new.seller_order_id;
  if o.ref is null and tg_table_name = 'refunds' then -- a refund for the whole order
    select user_id, ref, null::uuid as shop_id into o from public.orders where id = (to_jsonb(new)->>'order_id')::uuid;
  end if;
  perform public.tell('order', o.ref, public.shop_people(o.shop_id) || o.user_id);
  return null;
end $$;
create trigger tell after insert or update on public.returns for each row execute function public.tell_back();
create trigger tell after insert or update on public.refunds for each row execute function public.tell_back();
