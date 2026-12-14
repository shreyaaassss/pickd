-- Live stock, and holding sizes while someone pays.
-- What a shopper can buy = stock - held. "held" is the sum of current holds, kept by a trigger,
-- so a change reaches every open page through Realtime without showing who holds what.

alter table public.product_variants add column held integer not null default 0 check (held >= 0);

create table public.stock_holds (
  user_id     text not null,
  variant_id  bigint not null references public.product_variants (id) on delete cascade,
  quantity    integer not null check (quantity between 1 and 5),
  expires_at  timestamptz not null,
  primary key (user_id, variant_id)
);
create index stock_holds_variant_idx on public.stock_holds (variant_id);
create index stock_holds_expires_idx on public.stock_holds (expires_at);

create function public.count_held() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    update public.product_variants set held = held - old.quantity where id = old.variant_id;
  end if;
  if tg_op <> 'DELETE' then
    update public.product_variants set held = held + new.quantity where id = new.variant_id;
  end if;
  return null;
end;
$$;
create trigger stock_holds_count after insert or update or delete on public.stock_holds
  for each row execute function public.count_held();

-- ---------- Holding a bag ----------
-- Every function below locks sizes in id order before touching holds, so they never deadlock.

-- Holds everything in the shopper's bag, or nothing. Calling it again starts the time afresh.
create function public.hold_stock(p_user_id text, p_minutes integer default 10) returns timestamptz
language plpgsql security invoker set search_path = '' as $$
declare
  v_expires  timestamptz;
  v_count    integer;
  v_short    text;
begin
  if coalesce(p_user_id, '') = '' then
    raise exception 'SIGN_IN_REQUIRED';
  end if;
  -- The same lock as place_order: one thing at a time per shopper
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || p_user_id, 0));
  perform 1 from public.bag_items where user_id = p_user_id order by variant_id for update;
  perform 1 from public.product_variants v
    where v.id in (select b.variant_id from public.bag_items b where b.user_id = p_user_id
                   union select h.variant_id from public.stock_holds h where h.user_id = p_user_id)
    order by v.id for update;

  delete from public.stock_holds h
   where h.user_id = p_user_id
      or (h.expires_at <= clock_timestamp()
          and h.variant_id in (select b.variant_id from public.bag_items b where b.user_id = p_user_id));

  select count(*), string_agg(v.sku, ', ' order by v.sku)
           filter (where v.stock - v.held < b.quantity or p.status <> 'active' or br.status <> 'active')
    into v_count, v_short
    from public.bag_items b
    join public.product_variants v on v.id = b.variant_id
    join public.products p on p.id = v.product_id
    join public.brands br on br.id = p.brand_id
   where b.user_id = p_user_id;
  if v_count = 0 then
    raise exception 'BAG_EMPTY';
  end if;
  if v_short is not null then
    raise exception 'OUT_OF_STOCK' using detail = v_short;
  end if;

  v_expires := clock_timestamp() + make_interval(mins => least(greatest(p_minutes, 1), 30));
  insert into public.stock_holds (user_id, variant_id, quantity, expires_at)
  select p_user_id, b.variant_id, b.quantity, v_expires
    from public.bag_items b where b.user_id = p_user_id order by b.variant_id;
  return v_expires;
end;
$$;

-- The shopper left the payment step
create function public.release_hold(p_user_id text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || p_user_id, 0));
  perform 1 from public.product_variants v
    where v.id in (select h.variant_id from public.stock_holds h where h.user_id = p_user_id)
    order by v.id for update;
  delete from public.stock_holds where user_id = p_user_id;
end;
$$;

-- Runs every minute for shoppers who closed the page. Sizes busy in an order wait for the next run.
create function public.release_expired_holds() returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_ids    bigint[];
  v_count  integer;
begin
  select array_agg(id) into v_ids from (
    select v.id from public.product_variants v
     where v.id in (select h.variant_id from public.stock_holds h where h.expires_at <= clock_timestamp())
     order by v.id for update skip locked) busy_skipped;
  delete from public.stock_holds where variant_id = any (v_ids) and expires_at <= clock_timestamp();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- Placing an order ----------
-- Same as before, except that sizes held by other shoppers are not for sale.
create or replace function public.place_order(
  p_user_id text, p_address_id bigint, p_payment_method text,
  p_idempotency_key uuid, p_coupon_code text default null
) returns public.orders
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order     public.orders;
  v_address   jsonb;
  v_km        numeric;
  v_cfg       public.store_settings;
  v_coupon    public.coupons;
  v_mrp       integer;
  v_subtotal  integer;
  v_base      integer;
  v_off       integer := 0;
  v_delivery  integer := 0;
  v_cod       integer := 0;
  v_short     text;
begin
  if coalesce(p_user_id, '') = '' then
    raise exception 'SIGN_IN_REQUIRED';
  end if;

  -- One order at a time per shopper: a double tap waits, then gets the same order back
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || p_user_id, 0));
  select * into v_order from public.orders
   where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return v_order;
  end if;

  select * into strict v_cfg from public.store_settings;
  if p_payment_method is null or p_payment_method not in ('upi', 'card', 'cod')
     or (p_payment_method = 'cod' and not v_cfg.cod_enabled) then
    raise exception 'PAYMENT_METHOD_UNAVAILABLE';
  end if;

  select jsonb_build_object('full_name', a.full_name, 'phone', a.phone, 'line1', a.line1,
           'line2', a.line2, 'landmark', a.landmark, 'pincode', a.pincode,
           'area', s.name, 'city', 'Pune', 'label', a.label), s.distance_km
    into v_address, v_km
    from public.addresses a
    join public.service_areas s on s.pincode = a.pincode and s.active
   where a.id = p_address_id and a.user_id = p_user_id;
  if not found then
    raise exception 'ADDRESS_NOT_SERVED';
  end if;

  -- Lock the bag, then its products and sizes, in a fixed order so shoppers never deadlock
  perform 1 from public.bag_items where user_id = p_user_id order by variant_id for update;
  perform 1 from public.products p
    where p.id in (select v.product_id from public.bag_items b
                     join public.product_variants v on v.id = b.variant_id
                    where b.user_id = p_user_id)
    order by p.id for share;
  perform 1 from public.product_variants v
    where v.id in (select b.variant_id from public.bag_items b where b.user_id = p_user_id
                   union select h.variant_id from public.stock_holds h where h.user_id = p_user_id)
    order by v.id for update;

  -- This shopper's own hold turns into the order; anyone else's still counts against them
  delete from public.stock_holds h
   where h.user_id = p_user_id
      or (h.expires_at <= clock_timestamp()
          and h.variant_id in (select b.variant_id from public.bag_items b where b.user_id = p_user_id));

  select sum(p.mrp_paise * b.quantity), sum(p.price_paise * b.quantity), max(p.base_minutes),
         string_agg(v.sku, ', ' order by v.sku)
           filter (where v.stock - v.held < b.quantity or p.status <> 'active' or br.status <> 'active')
    into v_mrp, v_subtotal, v_base, v_short
    from public.bag_items b
    join public.product_variants v on v.id = b.variant_id
    join public.products p on p.id = v.product_id
    join public.brands br on br.id = p.brand_id
   where b.user_id = p_user_id;

  if v_subtotal is null then
    raise exception 'BAG_EMPTY';
  end if;
  if v_short is not null then
    raise exception 'OUT_OF_STOCK' using detail = v_short;
  end if;

  if nullif(trim(p_coupon_code), '') is not null then
    select * into v_coupon from public.coupons
     where code = upper(trim(p_coupon_code)) and active;
    if not found or v_subtotal < v_coupon.min_subtotal_paise
       or (v_coupon.first_order_only and exists (
             select 1 from public.orders where user_id = p_user_id and status <> 'cancelled')) then
      raise exception 'COUPON_NOT_VALID';
    end if;
    -- Percentage discounts round to whole rupees, as the site shows them
    v_off := least(v_subtotal, coalesce(v_coupon.flat_off_paise,
      least((round(v_subtotal * v_coupon.percent_off / 10000.0) * 100)::integer,
            coalesce(v_coupon.max_off_paise, v_subtotal))));
  end if;

  if v_subtotal - v_off < v_cfg.free_delivery_min_paise then
    v_delivery := v_cfg.delivery_fee_paise;
  end if;
  if p_payment_method = 'cod' then
    v_cod := v_cfg.cod_fee_paise;
  end if;

  insert into public.orders (user_id, idempotency_key, payment_method, address, mrp_paise,
      subtotal_paise, coupon_code, coupon_paise, delivery_paise, cod_paise, total_paise, eta_minutes)
  values (p_user_id, p_idempotency_key, p_payment_method, v_address, v_mrp,
      v_subtotal, v_coupon.code, v_off, v_delivery, v_cod,
      v_subtotal - v_off + v_delivery + v_cod, least(59, v_base + round(v_km)::integer))
  returning * into v_order;

  insert into public.order_items (order_id, brand_id, variant_id, sku, product_name, size,
      quantity, unit_price_paise, unit_mrp_paise)
  select v_order.id, p.brand_id, v.id, v.sku, p.name, v.size, b.quantity, p.price_paise, p.mrp_paise
    from public.bag_items b
    join public.product_variants v on v.id = b.variant_id
    join public.products p on p.id = v.product_id
   where b.user_id = p_user_id;

  update public.product_variants v set stock = v.stock - b.quantity
    from public.bag_items b
   where b.user_id = p_user_id and b.variant_id = v.id;

  insert into public.order_events (order_id, status, actor_id) values (v_order.id, 'placed', p_user_id);
  delete from public.bag_items where user_id = p_user_id;
  return v_order;
end;
$$;

-- ---------- Access rules ----------
-- Holds are server only. "held" on product_variants is public, like the stock count.
alter table public.stock_holds enable row level security;
revoke all on public.stock_holds from anon, authenticated;
grant select, insert, update, delete on public.stock_holds to service_role;
revoke all on function public.count_held(), public.hold_stock(text, integer), public.release_hold(text),
  public.release_expired_holds() from public, anon, authenticated;
grant execute on function public.count_held(), public.hold_stock(text, integer), public.release_hold(text),
  public.release_expired_holds() to service_role;

-- ---------- Supabase services ----------
-- Skipped where they don't exist, such as the in-memory test database
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.product_variants;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('release-expired-holds', '* * * * *', 'select public.release_expired_holds()');
  end if;
end;
$$;
