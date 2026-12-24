-- Row Level Security. Supabase opens the public schema to browsers, so every table is locked here.
-- The API connects as the table owner and checks permissions itself. Nobody else can write anything:
-- there are only SELECT policies below, and no table allows insert, update or delete to `anon` or `authenticated`.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
    execute format('grant select on public.%I to authenticated', t.tablename);
  end loop;
  -- What a visitor without an account may read.
  foreach t.tablename in array array['vehicle_types', 'vehicle_brands', 'vehicle_models', 'vehicle_generations', 'vehicle_engines', 'vehicle_variants', 'categories', 'subcategories', 'manufacturers',
    'product_sources', 'products', 'product_images', 'product_specifications', 'product_compatibility', 'shop_services', 'mechanics', 'shop_images', 'shop_locations', 'banners', 'removed_places', 'roles'] loop
    execute format('grant select on public.%I to anon', t.tablename);
  end loop;
end $$;
revoke all on public.vehicles from anon, authenticated;
grant select on public.vehicles to anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
revoke execute on all functions in schema public from anon, authenticated, public;

create schema if not exists private;
grant usage on schema private to anon, authenticated;
-- security definer, so a policy can look at another table without that table's own policies getting in the way.
create function private.runs_shop(shop uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) = any (public.shop_people(shop))
$$;
create function private.shop_open(shop uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shops where id = shop and status = 'approved' and deleted_at is null)
$$;
revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated;

-- Open to everyone.
do $$ declare t text; begin
  foreach t in array array['vehicle_types', 'vehicle_brands', 'vehicle_models', 'vehicle_generations', 'vehicle_engines', 'vehicle_variants', 'subcategories', 'manufacturers', 'product_sources',
    'product_images', 'product_specifications', 'product_compatibility', 'removed_places', 'roles'] loop
    execute format('create policy "open to everyone" on public.%I for select using (true)', t);
  end loop;
  foreach t in array array['shop_images', 'shop_services', 'mechanics', 'shop_locations'] loop
    execute format('create policy "of public shops, or your own" on public.%I for select using (private.shop_open(shop_id) or private.runs_shop(shop_id))', t);
  end loop;
end $$;
create policy "visible categories" on public.categories for select using (not hidden);
create policy "published parts" on public.products for select using (deleted_at is null and not hidden and verification <> 'rejected');
create policy "running banners" on public.banners for select using (active and starts_at <= now() and (ends_at is null or ends_at > now()));

-- Your own rows.
create policy "yours" on public.profiles for select to authenticated using (id = (select auth.uid()));
do $$ declare t text; begin
  foreach t in array array['user_roles', 'addresses', 'user_vehicles', 'carts', 'cart_items', 'wishlists', 'comparison_items', 'recently_viewed', 'favourite_shops', 'search_history', 'orders', 'coupon_uses',
    'returns', 'notifications', 'push_tokens', 'support_tickets', 'delivery_partners', 'sellers'] loop
    execute format('create policy "yours" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;
create policy "yours" on public.files for select to authenticated using (owner_id = (select auth.uid()));
create policy "your papers" on public.business_documents for select to authenticated using (exists (select 1 from public.sellers s where s.id = seller_id and s.user_id = (select auth.uid())));
create policy "messages of your tickets" on public.ticket_messages for select to authenticated using (exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())));

-- Shops and what belongs to them. GST numbers and stock figures reach the public only through the API.
create policy "your shops" on public.shops for select to authenticated using (private.runs_shop(id));
create policy "your shops" on public.shop_inventory for select to authenticated using (private.runs_shop(shop_id));
create policy "your shops" on public.shop_employees for select to authenticated using (user_id = (select auth.uid()) or private.runs_shop(shop_id));
create policy "customer or shop" on public.service_bookings for select to authenticated using (user_id = (select auth.uid()) or private.runs_shop(shop_id));
create policy "customer or shop" on public.enquiries for select to authenticated using (user_id = (select auth.uid()) or private.runs_shop(shop_id));
create policy "customer or shop" on public.enquiry_messages for select to authenticated using (exists (select 1 from public.enquiries e where e.id = enquiry_id and (e.user_id = (select auth.uid()) or private.runs_shop(e.shop_id))));
create policy "customer or shop" on public.seller_orders for select to authenticated using (private.runs_shop(shop_id) or exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "customer or shop" on public.order_items for select to authenticated using (exists (select 1 from public.seller_orders so where so.id = seller_order_id));
create policy "customer" on public.order_events for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "customer" on public.payments for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "customer" on public.refunds for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "customer or shop" on public.invoices for select to authenticated using (private.runs_shop(shop_id) or exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy "your shops" on public.commissions for select to authenticated using (private.runs_shop(shop_id));
create policy "your shops" on public.settlements for select to authenticated using (private.runs_shop(shop_id));
create policy "your deliveries" on public.shipments for select to authenticated using (partner_id = (select auth.uid()));
create policy "shown reviews" on public.reviews for select to authenticated using (not hidden or user_id = (select auth.uid()));

-- No policy at all, so only the API reaches them: system_settings, audit_logs, email_outbox, payment_events, transactions,
-- stock_reservations, delivery_tracking, invoice_numbers, coupons, reports.
