begin;
create extension if not exists postgis;
set local search_path=public,extensions;
create function public.is_manager() returns boolean language sql stable set search_path='' as $$
select coalesce(auth.jwt()->'app_metadata'->>'maps_role'='admin',false)
$$;
create table public.listings(
 id uuid primary key default gen_random_uuid(), owner_id uuid default auth.uid() references auth.users on delete set null,
 name text not null check(length(trim(name)) between 2 and 120),
 city text not null check(length(trim(city)) between 1 and 80), address text not null check(length(trim(address)) between 3 and 300),
 phone text not null check(phone ~ '^\+?[0-9]{7,15}$'), whatsapp text default '' check(whatsapp ~ '^[0-9]{7,15}$' or whatsapp=''),
 hours text default '', services text default '', vehicles text default '', photos text[] default '{}',
 categories text[] not null check(cardinality(categories)>0 and categories <@ array['Car','Bike','Parts','Tyres','Battery','Electrical','Service','Towing','Roadside']),
 lat float8 not null check(abs(lat)<=90), lon float8 not null check(abs(lon)<=180),
 approved boolean not null default false, verified boolean not null default false, enabled boolean not null default true,
 check(cardinality(photos)<=6 and length(hours||services||vehicles)<4000)
);
alter table listings enable row level security;
create policy manage on listings for all to authenticated using(is_manager()) with check(is_manager());
create policy own_read on listings for select to authenticated using(owner_id=auth.uid());
create policy own_add on listings for insert to authenticated with check(owner_id=auth.uid() and not approved and not verified and enabled);
create policy own_edit on listings for update to authenticated using(owner_id=auth.uid() and enabled) with check(owner_id=auth.uid() and not approved and not verified and enabled);
create table directory(
 id uuid primary key, data jsonb not null, point geography(point,4326) not null
);
create index directory_geo on directory using gist(point);
create table zones(id uuid primary key default gen_random_uuid(),title text not null,lat float8 not null check(abs(lat)<=90),lon float8 not null check(abs(lon)<=180),km float8 not null check(km>0 and km<=100),expires date not null,kind text not null);
create index zone_geo on zones using gist((st_setsrid(st_makepoint(lon,lat),4326)::geography));
create table revision(id int primary key check(id=1), stamp timestamptz);
insert into revision values(1,now());
alter table directory enable row level security;
alter table zones enable row level security;
alter table revision enable row level security;
create policy visible on directory for select using(true);
create policy updates on revision for select using(true);
create policy active on zones for select using(expires>=current_date);
create policy campaigns on zones for all to authenticated using(is_manager()) with check(is_manager());
create function sync_maps() returns trigger language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin
 if tg_table_name='listings' then
 if tg_op='DELETE' then delete from directory where id=old.id;
 elsif new.approved and new.enabled then
 insert into directory values(new.id,to_jsonb(new)-'owner_id',st_setsrid(st_makepoint(new.lon,new.lat),4326)::geography)
 on conflict(id) do update set data=excluded.data,point=excluded.point;
 else delete from directory where id=new.id; end if;
 end if;
 update revision set stamp=clock_timestamp();
 return null;
end $$;
create trigger publish after insert or update or delete on listings for each row execute function sync_maps();
create trigger promote after insert or update or delete on zones for each statement execute function sync_maps();
alter publication supabase_realtime add table revision;
create function nearby(x float8,y float8,r float8) returns jsonb language sql stable set search_path=public,extensions as $$
with origin as (select st_setsrid(st_makepoint(x,y),4326)::geography p)
select jsonb_build_object('shops',coalesce((select jsonb_agg(data) from
(select data from directory,origin where st_dwithin(point,p,least(50000,greatest(0,r))) order by point <-> p limit 500) a),'[]'),
'offers',coalesce((select jsonb_agg(jsonb_build_object('title',title,'kind',kind)) from zones,origin where expires>=current_date and st_dwithin(st_setsrid(st_makepoint(lon,lat),4326)::geography,p,km*1000)),'[]'))
$$;
create table counts(day date default current_date,event text, total bigint default 1,primary key(day,event));
alter table counts enable row level security;
create policy stats on counts for select to authenticated using(is_manager());
create function record_map_event(kind text) returns void language sql security definer set search_path='' as $$
insert into public.counts(event) select kind where kind in ('discovery','navigation') on conflict(day,event) do update set total=public.counts.total+1
$$;
revoke all on listings,directory,zones,counts,revision from public,anon,authenticated;
grant select,insert,delete on listings to authenticated;
grant update(owner_id,name,city,address,phone,whatsapp,hours,services,vehicles,photos,categories,lat,lon,approved,verified,enabled) on listings to authenticated;
grant select,insert,update,delete on zones to authenticated;
grant select on directory,zones,revision to anon,authenticated;
grant select on counts to authenticated;
revoke execute on function record_map_event(text) from public,anon,authenticated;
grant execute on function record_map_event(text) to service_role;
grant execute on function nearby(float8,float8,float8) to anon,authenticated;
grant execute on function is_manager() to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('shop-images','shop-images',true,3145728,array['image/jpeg','image/png','image/webp']);
create policy upload_shop on storage.objects for insert to authenticated with check(bucket_id='shop-images' and split_part(name,'/',1)=auth.uid()::text);
commit;
