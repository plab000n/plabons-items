-- Run AFTER buyer_update.sql (needs public.is_admin()). Safe to re-run.
begin;
create table if not exists public.banners(
 id bigint generated always as identity primary key,
 title text not null, description text,
 url text check (url ~* '^https?://'), cta text,
 placement text not null check (placement in ('hero','strip')),
 image_path text not null, mobile_path text,
 position int not null default 0,
 seconds int not null default 5 check (seconds between 2 and 60),
 starts_at timestamptz, ends_at timestamptz check (ends_at is null or starts_at is null or ends_at>starts_at),
 active boolean not null default true);
alter table public.banners enable row level security;
drop policy if exists b_read on public.banners;
create policy b_read on public.banners for select using (public.is_admin() or
 (active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())));
drop policy if exists b_admin on public.banners;
create policy b_admin on public.banners for all to authenticated using (public.is_admin()) with check (public.is_admin());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('banners','banners',true,8388608,array['image/gif','image/jpeg','image/png','image/webp'])
 on conflict (id) do nothing;
drop policy if exists banner_files on storage.objects;
create policy banner_files on storage.objects for all to authenticated
 using (bucket_id='banners' and public.is_admin()) with check (bucket_id='banners' and public.is_admin());
commit;
