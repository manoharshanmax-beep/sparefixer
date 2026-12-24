-- Notifications, support, website content, and the live updates.
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
  kind text not null, title text not null, link text not null default '', read_at timestamptz, pushed_at timestamptz, created_at timestamptz not null default clock_timestamp()
);
create index notifications_user on public.notifications (user_id, created_at desc);
create index notifications_to_push on public.notifications (created_at) where pushed_at is null;
create table public.push_tokens (token text primary key, user_id uuid not null references public.profiles on delete cascade, created_at timestamptz not null default now());
create index push_tokens_user on public.push_tokens (user_id);
create table public.email_outbox (
  id bigint generated always as identity primary key, recipient text not null, template text not null, data jsonb not null default '{}',
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'failed')), attempts integer not null default 0, next_try_at timestamptz not null default now(),
  error text not null default '', created_at timestamptz not null default now(), sent_at timestamptz
);
create index email_outbox_waiting on public.email_outbox (next_try_at) where status = 'waiting';

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(), ref text not null unique, user_id uuid not null references public.profiles, order_id uuid references public.orders on delete set null,
  kind text not null default 'support' check (kind in ('support', 'complaint')), subject text not null, status text not null default 'open' check (status in ('open', 'waiting', 'closed')),
  assigned_to uuid references public.profiles on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index support_tickets_user on public.support_tickets (user_id, updated_at desc);
create index support_tickets_status on public.support_tickets (status, updated_at desc);
create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(), ticket_id uuid not null references public.support_tickets on delete cascade,
  sender_id uuid references public.profiles on delete set null, from_team boolean not null, body text not null, created_at timestamptz not null default now()
);
create index ticket_messages_ticket on public.ticket_messages (ticket_id, created_at);
create table public.reports (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('product', 'shop')), ref text not null, label text not null, reason text not null, body text not null,
  by_name text not null default 'Guest', user_id uuid references public.profiles on delete set null, closed_at timestamptz, created_at timestamptz not null default now()
);
create table public.banners (
  id uuid primary key default gen_random_uuid(), title text not null, body text not null default '', link text not null default '', image text not null default '',
  position integer not null default 0, active boolean not null default true, starts_at timestamptz not null default now(), ends_at timestamptz, created_at timestamptz not null default now()
);
-- Public map listings an administrator took off the site.
create table public.removed_places (place_id text primary key, name text not null, address text not null default '', removed_by uuid references public.profiles on delete set null, created_at timestamptz not null default now());

create trigger touch before update on public.support_tickets for each row execute function public.touch();

-- ---- Live updates ----
-- The server listens on the channel `live` and passes each message only to the people in `to` ('all' = everyone).
-- A message says what changed, never the content. The website then asks the API, which checks the account again.
create function public.tell(kind text, id text, users uuid[] default null) returns void language sql set search_path = '' as $$
  select pg_notify('live', json_build_object('kind', kind, 'id', id, 'to', coalesce(to_json(array_remove(users, null)), '"all"'::json))::text)
$$;
create function public.shop_people(shop uuid) returns uuid[] language sql stable set search_path = '' as $$
  select array(select s.user_id from public.shops p join public.sellers s on s.id = p.seller_id where p.id = shop union select e.user_id from public.shop_employees e where e.shop_id = shop)
$$;
create function public.tell_change() returns trigger language plpgsql set search_path = '' as $$
declare r record; o record;
begin
  if tg_op = 'DELETE' then r = old; else r = new; end if;
  case tg_table_name
    when 'cart_items' then perform public.tell('cart', '', array[r.user_id]);
    when 'notifications' then perform public.tell('notice', r.id::text, array[r.user_id]);
    when 'shops' then perform public.tell('shop', r.id::text);
    when 'shop_inventory' then perform public.tell('stock', r.id::text);
    when 'seller_orders' then
      select user_id, ref into o from public.orders where id = r.order_id;
      perform public.tell('order', o.ref, public.shop_people(r.shop_id) || o.user_id);
    when 'orders' then perform public.tell('order', r.ref, array[r.user_id]);
    when 'service_bookings' then perform public.tell('booking', r.id::text, public.shop_people(r.shop_id) || r.user_id);
    when 'enquiry_messages' then
      select user_id, shop_id into o from public.enquiries where id = r.enquiry_id;
      perform public.tell('enquiry', r.enquiry_id::text, coalesce(public.shop_people(o.shop_id), '{}') || o.user_id);
    when 'ticket_messages' then
      select user_id into o from public.support_tickets where id = r.ticket_id;
      perform public.tell('ticket', r.ticket_id::text, array[o.user_id]);
    when 'shipments' then
      select x.user_id, x.ref into o from public.seller_orders so join public.orders x on x.id = so.order_id where so.id = r.seller_order_id;
      perform public.tell('delivery', o.ref, array[o.user_id, r.partner_id]);
    when 'delivery_tracking' then
      select x.user_id, x.ref into o from public.shipments s join public.seller_orders so on so.id = s.seller_order_id join public.orders x on x.id = so.order_id where s.id = r.shipment_id;
      perform public.tell('track', o.ref, array[o.user_id]);
  end case;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['cart_items', 'notifications', 'shops', 'seller_orders', 'orders', 'service_bookings', 'shipments'] loop
    execute format('create trigger tell after insert or update or delete on public.%I for each row execute function public.tell_change()', t);
  end loop;
  foreach t in array array['enquiry_messages', 'ticket_messages', 'delivery_tracking'] loop
    execute format('create trigger tell after insert on public.%I for each row execute function public.tell_change()', t);
  end loop;
end $$;
create trigger tell_new after insert or delete on public.shop_inventory for each row execute function public.tell_change();
create trigger tell_changed after update on public.shop_inventory for each row
  when ((old.stock, old.reserved, old.price_paise, old.paused, old.hidden, old.deleted_at) is distinct from (new.stock, new.reserved, new.price_paise, new.paused, new.hidden, new.deleted_at)) execute function public.tell_change();
