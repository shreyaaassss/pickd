-- pickd credits: money pickd gives a shopper, such as goodwill or, later, late-delivery credits.
-- Shoppers can't add money, so this is not a payment wallet. Credits are spent only by place_order,
-- given only by staff (give_credits) and returned when an order that used them is cancelled.
-- Every change is a row in wallet_entries; wallets keeps the running balance, which can't go below zero.

create table public.wallets (
  user_id        text primary key,
  balance_paise  integer not null default 0 check (balance_paise >= 0),
  updated_at     timestamptz not null default now()
);
create table public.wallet_entries (
  id                   bigint generated always as identity primary key,
  user_id              text not null references public.wallets (user_id),
  amount_paise         integer not null check (amount_paise <> 0),
  balance_after_paise  integer not null check (balance_after_paise >= 0),
  kind                 text not null check (kind in ('given', 'spent', 'returned')),
  note                 text not null check (length(note) between 1 and 200),
  order_id             uuid references public.orders (id),
  created_by           text,
  created_at           timestamptz not null default now()
);
create index wallet_entries_user_idx on public.wallet_entries (user_id, id desc);
create index wallet_entries_order_idx on public.wallet_entries (order_id) where order_id is not null;

-- How much of an order was paid with credits. The rest is paid online or in cash.
alter table public.orders add column credits_paise integer not null default 0;
alter table public.orders add constraint orders_credits_check check (credits_paise between 0 and total_paise);
alter table public.orders drop constraint orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('upi', 'card', 'cod', 'credits'));

-- ---------- Moving credits ----------
-- The one place balances change. Refuses to go below zero.
create function public.move_credits(
  p_user_id text, p_amount_paise integer, p_kind text, p_note text, p_order_id uuid, p_by text
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_balance integer;
begin
  insert into public.wallets (user_id) values (p_user_id) on conflict (user_id) do nothing;
  update public.wallets set balance_paise = balance_paise + p_amount_paise, updated_at = clock_timestamp()
   where user_id = p_user_id and balance_paise + p_amount_paise >= 0
  returning balance_paise into v_balance;
  if not found then
    raise exception 'NOT_ENOUGH_CREDITS';
  end if;
  insert into public.wallet_entries (user_id, amount_paise, balance_after_paise, kind, note, order_id, created_by)
  values (p_user_id, p_amount_paise, v_balance, p_kind, p_note, p_order_id, p_by);
  return v_balance;
end;
$$;

-- Staff give credits, at most ₹5,000 at a time, always with a reason the shopper will see
create function public.give_credits(p_user_id text, p_amount_paise integer, p_note text, p_by text) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(p_user_id, '') = '' or p_amount_paise is null or p_amount_paise not between 100 and 500000
     or length(trim(coalesce(p_note, ''))) not between 3 and 200 then
    raise exception 'CREDITS_NOT_VALID';
  end if;
  return public.move_credits(p_user_id, p_amount_paise, 'given', trim(p_note), null, p_by);
end;
$$;

-- ---------- Placing an order ----------
-- As before, with p_use_credits added. The old version goes, so the server can't call it by mistake.
drop function public.place_order(text, bigint, text, uuid, text);
create function public.place_order(
  p_user_id text, p_address_id bigint, p_payment_method text,
  p_idempotency_key uuid, p_coupon_code text default null, p_use_credits boolean default false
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
  v_goods     integer;
  v_credits   integer := 0;
  v_method    text;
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
  -- Credits pay first. When they cover everything, nothing else is charged, not even the cash fee.
  v_goods := v_subtotal - v_off + v_delivery;
  v_method := p_payment_method;
  if p_use_credits then
    select least(w.balance_paise, v_goods) into v_credits from public.wallets w where w.user_id = p_user_id for update;
    v_credits := coalesce(v_credits, 0);
    if v_credits > 0 and v_credits = v_goods then
      v_method := 'credits';
    end if;
  end if;
  if v_method = 'cod' then
    v_cod := v_cfg.cod_fee_paise;
  end if;

  insert into public.orders (user_id, idempotency_key, status, pay_by, payment_method, payment_status, paid_at, address, mrp_paise,
      subtotal_paise, coupon_code, coupon_paise, delivery_paise, cod_paise, total_paise, credits_paise, eta_minutes)
  values (p_user_id, p_idempotency_key,
      case when v_method in ('cod', 'credits') then 'placed' else 'awaiting_payment' end,
      case when v_method in ('upi', 'card') then clock_timestamp() + interval '15 minutes' end,
      v_method, case when v_method = 'credits' then 'paid' else 'pending' end,
      case when v_method = 'credits' then clock_timestamp() end,
      v_address, v_mrp,
      v_subtotal, v_coupon.code, v_off, v_delivery, v_cod,
      v_goods + v_cod, v_credits, least(59, v_base + round(v_km)::integer))
  returning * into v_order;

  if v_credits > 0 then
    perform public.move_credits(p_user_id, -v_credits, 'spent', 'Order PKD' || v_order.order_no, v_order.id, p_user_id);
  end if;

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
  if v_order.status = 'placed' then
    delete from public.bag_items where user_id = p_user_id;
  end if;
  return v_order;
end;
$$;

-- ---------- Payment arrived ----------
-- Online payments now cover only what credits didn't. Safe to repeat.
create or replace function public.confirm_payment(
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
  if coalesce(p_payment_id, '') = '' or p_amount_paise is distinct from v_order.total_paise - v_order.credits_paise then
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

-- ---------- Cancelling ----------
create or replace function public.close_orders(p_ids uuid[], p_from text[], p_note text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_ids  uuid[];
begin
  select array_agg(id) into v_ids from (
    -- An order is cancelled only once, so its stock and credits come back only once
    select o.id from public.orders o where o.id = any (p_ids) and o.status = any (p_from) and o.status <> 'cancelled'
     order by o.id for update) locked;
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
  -- Credits go straight back. An order paid only with credits then owes nothing more.
  perform 1 from public.wallets w
    where w.user_id in (select o.user_id from public.orders o where o.id = any (v_ids) and o.credits_paise > 0)
    order by w.user_id for update;
  perform public.move_credits(o.user_id, o.credits_paise, 'returned', 'Order PKD' || o.order_no || ' cancelled', o.id, null)
     from public.orders o where o.id = any (v_ids) and o.credits_paise > 0 order by o.id;
  update public.orders
     set payment_status = case when status = 'awaiting_payment' then 'failed'
                               when payment_method = 'credits' then 'refunded' else payment_status end,
         status = 'cancelled'
   where id = any (v_ids);
  insert into public.order_events (order_id, status, note) select unnest(v_ids), 'cancelled', p_note;
  return cardinality(v_ids);
end;
$$;

-- ---------- Access rules ----------
-- Shoppers read their own balance and history. Nobody but the server changes them.
revoke all on public.wallets, public.wallet_entries from public, anon, authenticated;
grant select on public.wallets, public.wallet_entries to authenticated;
grant select, insert, update, delete on public.wallets, public.wallet_entries to service_role;
alter table public.wallets        enable row level security;
alter table public.wallet_entries enable row level security;
create policy "own balance" on public.wallets for select to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'));
create policy "own credit history" on public.wallet_entries for select to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'));

revoke all on function public.move_credits(text, integer, text, text, uuid, text), public.give_credits(text, integer, text, text),
  public.place_order(text, bigint, text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.move_credits(text, integer, text, text, uuid, text), public.give_credits(text, integer, text, text),
  public.place_order(text, bigint, text, uuid, text, boolean) to service_role;
