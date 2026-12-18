-- Run once in Supabase > SQL Editor (safe to re-run). Back up first.
begin;
create table if not exists public.admins(user_id uuid primary key references auth.users on delete cascade);
alter table public.admins enable row level security;
insert into public.admins select id from auth.users where lower(email)='pkplabon121@gmail.com' on conflict do nothing;
do $$ begin if not exists(select 1 from public.admins) then raise exception 'Admin auth user not found'; end if; end $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from admins where user_id=auth.uid()) $$;

-- Stop buyers (and visitors) from using admin actions, whatever older policies exist
do $$ declare t text; c text; begin
 foreach t in array array['collections','products','site_settings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('drop policy if exists pi_read on public.%I',t);
  execute format('create policy pi_read on public.%I for select using (%s)',t,
    case when t='collections' then 'is_published or public.is_admin()' else 'true' end);
  execute format('drop policy if exists pi_admin on public.%I',t);
  execute format('create policy pi_admin on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t);
  foreach c in array array['insert','update','delete'] loop
   execute format('drop policy if exists pi_lock_%s on public.%I',c,t);
   execute format('create policy pi_lock_%s on public.%I as restrictive for %s %s (public.is_admin())',c,t,c,
     case when c='insert' then 'with check' else 'using' end);
  end loop;
 end loop;
 foreach c in array array['insert','update','delete'] loop
  execute format('drop policy if exists pi_img_lock_%s on storage.objects',c);
  execute format('create policy pi_img_lock_%s on storage.objects as restrictive for %s %s (bucket_id<>''product-images'' or public.is_admin())',c,c,
    case when c='insert' then 'with check' else 'using' end);
 end loop;
end $$;
drop policy if exists pi_img_admin on storage.objects;
create policy pi_img_admin on storage.objects for all to authenticated
 using (bucket_id='product-images' and public.is_admin()) with check (bucket_id='product-images' and public.is_admin());

create table if not exists public.orders(
 id bigint generated always as identity primary key,
 buyer_id uuid not null default auth.uid() references auth.users on delete cascade,
 buyer_email text, buyer_name text,
 product_id bigint not null, product_name text, product_image text,
 order_number text not null check (length(btrim(order_number))>0 and length(order_number)<=100),
 paypal_email text not null check (paypal_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
 screenshots text[] not null check (cardinality(screenshots) between 1 and 5),
 status text not null default 'Pending' check (status in ('Pending','Confirmed','Completed','Rejected')),
 rejection_reason text,
 refund_status text not null default 'Not started',
 created_at timestamptz not null default now(),
 unique (buyer_id,product_id,order_number));

-- Buyer and product details are filled in by the server, not trusted from the browser
create or replace function public.fill_order() returns trigger language plpgsql security definer set search_path=public as $$
begin
 new.created_at=now();
 select email, coalesce(raw_user_meta_data->>'full_name',split_part(email,'@',1)) into new.buyer_email,new.buyer_name from auth.users where id=new.buyer_id;
 select product_name,image_path into new.product_name,new.product_image from products where id=new.product_id;
 if not found then raise exception 'Product not found'; end if;
 return new;
end $$;
drop trigger if exists fill_order on public.orders;
create trigger fill_order before insert on public.orders for each row execute function public.fill_order();

alter table public.orders enable row level security;
drop policy if exists o_read on public.orders;
create policy o_read on public.orders for select to authenticated using (buyer_id=auth.uid() or public.is_admin());
drop policy if exists o_add on public.orders;
create policy o_add on public.orders for insert to authenticated with check (
 buyer_id=auth.uid() and status='Pending' and rejection_reason is null and refund_status='Not started'
 and not exists(select 1 from unnest(screenshots) p where p not like auth.uid()::text||'/%'));
drop policy if exists o_admin on public.orders;
create policy o_admin on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('order-screenshots','order-screenshots',false,5242880,array['image/jpeg','image/png','image/webp'])
 on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists os_add on storage.objects;
create policy os_add on storage.objects for insert to authenticated with check (bucket_id='order-screenshots' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists os_read on storage.objects;
create policy os_read on storage.objects for select to authenticated using (bucket_id='order-screenshots' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));
drop policy if exists os_clean on storage.objects;
create policy os_clean on storage.objects for delete to authenticated using (bucket_id='order-screenshots' and (storage.foldername(name))[1]=auth.uid()::text
 and not exists(select 1 from public.orders o where storage.objects.name=any(o.screenshots)));
commit;
