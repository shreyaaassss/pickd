-- Paying online with Razorpay.
-- An online order starts as "awaiting_payment" with its stock already taken. It becomes "placed" once
-- our server has confirmed the payment with Razorpay, or is cancelled and its stock put back.
-- A cancelled order whose payment_status is "paid" is owed a refund.

alter table public.orders
  add column pay_by               timestamptz,
  add column paid_at              timestamptz,
  add column razorpay_order_id    text unique,
  add column razorpay_payment_id  text unique,
  add column razorpay_refund_id   text;
alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('awaiting_payment', 'placed', 'packed', 'picked_up', 'delivered', 'cancelled'));
-- One unpaid order at a time, so nobody can tie up stock with many
create unique index orders_one_unpaid_idx on public.orders (user_id) where status = 'awaiting_payment';

-- ---------- Placing an order ----------
-- Same as before, except for how online orders start.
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

  insert into public.orders (user_id, idempotency_key, status, pay_by, payment_method, address, mrp_paise,
      subtotal_paise, coupon_code, coupon_paise, delivery_paise, cod_paise, total_paise, eta_minutes)
  values (p_user_id, p_idempotency_key,
      case when p_payment_method = 'cod' then 'placed' else 'awaiting_payment' end,
      case when p_payment_method <> 'cod' then clock_timestamp() + interval '15 minutes' end,
      p_payment_method, v_address, v_mrp,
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

  insert into public.order_events (order_id, status, actor_id) values (v_order.id, v_order.status, p_user_id);
  -- Paying online: the bag stays until the money arrives, so a failed payment loses nothing
  if p_payment_method = 'cod' then
    delete from public.bag_items where user_id = p_user_id;
  end if;
  return v_order;
end;
$$;

-- ---------- Payment arrived ----------
-- Safe to repeat. An order that was cancelled in the meantime stays cancelled, and is then owed a refund.
create function public.confirm_payment(
  p_order_id uuid, p_payment_id text, p_amount_paise integer, p_method text
) returns public.orders
language plpgsql security invoker set search_path = '' as $$
declare
  v_order  public.orders;
begin
  select * into strict v_order from public.orders where id = p_order_id for update;
  if v_order.razorpay_payment_id is not null then
    return v_order;
  end if;
  if coalesce(p_payment_id, '') = '' or p_amount_paise is distinct from v_order.total_paise then
    raise exception 'WRONG_PAYMENT';
  end if;

  if v_order.status = 'awaiting_payment' then
    -- The delivery time counts from the payment
    update public.orders set status = 'placed', placed_at = clock_timestamp() where id = p_order_id;
    insert into public.order_events (order_id, status, note, actor_id) values (p_order_id, 'placed', 'Paid online', v_order.user_id);
    -- Take what was bought out of the bag, keeping anything added while paying
    perform 1 from public.bag_items where user_id = v_order.user_id order by variant_id for update;
    delete from public.bag_items b using public.order_items i
     where i.order_id = p_order_id and b.user_id = v_order.user_id and b.variant_id = i.variant_id and b.quantity <= i.quantity;
    update public.bag_items b set quantity = b.quantity - i.quantity from public.order_items i
     where i.order_id = p_order_id and b.user_id = v_order.user_id and b.variant_id = i.variant_id and b.quantity > i.quantity;
  end if;
  update public.orders
     set razorpay_payment_id = p_payment_id, payment_status = 'paid', paid_at = clock_timestamp(),
         payment_method = case when p_method in ('upi', 'card') then p_method else payment_method end
   where id = p_order_id returning * into v_order;
  return v_order;
end;
$$;

create function public.record_refund(p_order_id uuid, p_refund_id text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.orders set payment_status = 'refunded', razorpay_refund_id = p_refund_id
   where id = p_order_id and payment_status = 'paid';
  if found then
    insert into public.order_events (order_id, status, note) values (p_order_id, 'refunded', p_refund_id);
  end if;
end;
$$;

-- ---------- Cancelling ----------
-- Cancels those of the given orders that are still in one of the given states, and puts their stock back.
create function public.close_orders(p_ids uuid[], p_from text[], p_note text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_ids  uuid[];
begin
  select array_agg(id) into v_ids from (
    select o.id from public.orders o where o.id = any (p_ids) and o.status = any (p_from) order by o.id for update) locked;
  if v_ids is null then
    return 0;
  end if;
  -- Sizes in id order, like everywhere else, so nothing deadlocks
  perform 1 from public.product_variants v
    where v.id in (select i.variant_id from public.order_items i where i.order_id = any (v_ids))
    order by v.id for update;
  update public.product_variants v set stock = v.stock + back.quantity
    from (select i.variant_id, sum(i.quantity)::integer as quantity from public.order_items i
           where i.order_id = any (v_ids) group by i.variant_id) back
   where v.id = back.variant_id;
  update public.orders
     set payment_status = case when status = 'awaiting_payment' then 'failed' else payment_status end, status = 'cancelled'
   where id = any (v_ids);
  insert into public.order_events (order_id, status, note) select unnest(v_ids), 'cancelled', p_note;
  return cardinality(v_ids);
end;
$$;

-- Runs every minute for shoppers who never finished paying
create function public.cancel_unpaid_orders() returns integer
language sql security invoker set search_path = '' as $$
  select public.close_orders(
    array(select id from public.orders where status = 'awaiting_payment' and pay_by <= clock_timestamp()),
    array['awaiting_payment'], 'Payment not completed in time');
$$;

-- ---------- Access rules ----------
revoke all on function public.confirm_payment(uuid, text, integer, text), public.record_refund(uuid, text),
  public.close_orders(uuid[], text[], text), public.cancel_unpaid_orders() from public, anon, authenticated;
grant execute on function public.confirm_payment(uuid, text, integer, text), public.record_refund(uuid, text),
  public.close_orders(uuid[], text[], text), public.cancel_unpaid_orders() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('cancel-unpaid-orders', '* * * * *', 'select public.cancel_unpaid_orders()');
  end if;
end;
$$;
