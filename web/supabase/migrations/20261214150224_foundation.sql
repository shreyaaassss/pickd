-- pickd foundation: catalogue, stock, delivery area, accounts, bag and orders.
-- Money is whole paise (₹1 = 100) so GST and refunds never hit rounding errors.
-- User ids are Clerk ids (text such as user_abc), read from the token's "sub" claim.

-- ---------- Brands and people ----------
create table public.brands (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  name        text not null,
  sku_prefix  text not null unique check (sku_prefix ~ '^[A-Z]{2,5}$'),
  status      text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  created_at  timestamptz not null default now()
);

create table public.profiles (
  user_id     text primary key default (auth.jwt() ->> 'sub'),
  full_name   text check (char_length(full_name) <= 120),
  phone       text check (phone ~ '^[6-9][0-9]{9}$'),
  created_at  timestamptz not null default now()
);

-- Everyone signed in is a customer; only extra powers are listed here.
-- Only the server can write to it.
create table public.user_roles (
  user_id     text not null,
  role        text not null check (role in ('admin', 'staff', 'rider')),
  created_at  timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.brand_members (
  brand_id    bigint not null references public.brands (id) on delete cascade,
  user_id     text not null,
  role        text not null default 'editor' check (role in ('owner', 'editor')),
  primary key (brand_id, user_id)
);
create index brand_members_user_idx on public.brand_members (user_id);

-- ---------- Catalogue and stock ----------
create table public.products (
  id            bigint generated always as identity primary key,
  brand_id      bigint not null references public.brands (id),
  slug          text not null unique,
  name          text not null,
  colour        text not null,
  print_side    text check (print_side in ('front', 'back')),
  details       jsonb not null default '{}'::jsonb,
  price_paise   integer not null check (price_paise > 0),
  mrp_paise     integer not null,
  base_minutes  integer not null default 30 check (base_minutes between 1 and 59),
  status        text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  created_at    timestamptz not null default now(),
  check (mrp_paise >= price_paise)
);
create index products_brand_idx on public.products (brand_id);

create table public.product_images (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references public.products (id) on delete cascade,
  side        text not null check (side in ('front', 'back', 'detail')),
  path        text not null,
  position    integer not null default 0,
  unique (product_id, position)
);

create table public.product_variants (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references public.products (id) on delete cascade,
  sku         text not null unique check (sku ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'),
  size        text not null,
  position    integer not null default 0,
  stock       integer not null default 0 check (stock >= 0),
  unique (product_id, size)
);

-- ---------- Delivery area and coupons ----------
create table public.service_areas (
  pincode      text primary key check (pincode ~ '^[1-9][0-9]{5}$'),
  name         text not null,
  distance_km  numeric(5, 1) not null check (distance_km >= 0),
  active       boolean not null default true
);

create table public.coupons (
  code                text primary key check (code = upper(code)),
  description         text not null,
  min_subtotal_paise  integer not null default 0 check (min_subtotal_paise >= 0),
  percent_off         integer check (percent_off between 1 and 100),
  max_off_paise       integer check (max_off_paise > 0),
  flat_off_paise      integer check (flat_off_paise > 0),
  first_order_only    boolean not null default false,
  active              boolean not null default true,
  check (num_nonnulls(percent_off, flat_off_paise) = 1)
);

-- One row of fees, so staff can change them without a code change
create table public.store_settings (
  id                        boolean primary key default true check (id),
  free_delivery_min_paise   integer not null,
  delivery_fee_paise        integer not null,
  cod_fee_paise             integer not null,
  cod_enabled               boolean not null
);

-- ---------- Shopper data ----------
create table public.addresses (
  id          bigint generated always as identity primary key,
  user_id     text not null default (auth.jwt() ->> 'sub'),
  full_name   text not null check (char_length(full_name) between 1 and 120),
  phone       text not null check (phone ~ '^[6-9][0-9]{9}$'),
  line1       text not null check (char_length(line1) between 1 and 200),
  line2       text not null check (char_length(line2) between 1 and 200),
  landmark    text check (char_length(landmark) <= 200),
  pincode     text not null references public.service_areas (pincode),
  label       text not null default 'Home' check (char_length(label) <= 30),
  created_at  timestamptz not null default now()
);
create index addresses_user_idx on public.addresses (user_id);
create index addresses_pincode_idx on public.addresses (pincode);

create table public.bag_items (
  user_id     text not null default (auth.jwt() ->> 'sub'),
  variant_id  bigint not null references public.product_variants (id) on delete cascade,
  quantity    integer not null default 1 check (quantity between 1 and 5),
  added_at    timestamptz not null default now(),
  primary key (user_id, variant_id)
);
create index bag_items_variant_idx on public.bag_items (variant_id);

create table public.wishlist_items (
  user_id     text not null default (auth.jwt() ->> 'sub'),
  product_id  bigint not null references public.products (id) on delete cascade,
  added_at    timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index wishlist_items_product_idx on public.wishlist_items (product_id);

-- ---------- Orders ----------
-- Names, prices and the address are copied in, so later edits never change an old order.
create table public.orders (
  id                uuid primary key default gen_random_uuid(),
  order_no          bigint generated always as identity (start with 10001) unique,
  user_id           text not null,
  idempotency_key   uuid not null,
  status            text not null default 'placed'
                    check (status in ('placed', 'packed', 'picked_up', 'delivered', 'cancelled')),
  payment_method    text not null check (payment_method in ('upi', 'card', 'cod')),
  payment_status    text not null default 'pending'
                    check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  address           jsonb not null,
  mrp_paise         integer not null,
  subtotal_paise    integer not null,
  coupon_code       text,
  coupon_paise      integer not null default 0,
  delivery_paise    integer not null default 0,
  cod_paise         integer not null default 0,
  total_paise       integer not null check (total_paise >= 0),
  eta_minutes       integer not null,
  placed_at         timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index orders_user_idx on public.orders (user_id, placed_at desc);
create index orders_status_idx on public.orders (status, placed_at desc);

create table public.order_items (
  id                bigint generated always as identity primary key,
  order_id          uuid not null references public.orders (id) on delete cascade,
  brand_id          bigint not null references public.brands (id),
  variant_id        bigint references public.product_variants (id) on delete set null,
  sku               text not null,
  product_name      text not null,
  size              text not null,
  quantity          integer not null check (quantity > 0),
  unit_price_paise  integer not null,
  unit_mrp_paise    integer not null
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_brand_idx on public.order_items (brand_id);
create index order_items_variant_idx on public.order_items (variant_id);

create table public.order_events (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders (id) on delete cascade,
  status      text not null,
  note        text,
  actor_id    text,
  created_at  timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

-- ---------- Placing an order ----------
-- Prices, discounts and stock all come from the database; the caller only says who,
-- where and how they pay. Everything succeeds together or nothing changes.
-- Only the server may call it (see grants), after checking the Clerk session.
create function public.place_order(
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
    where v.id in (select b.variant_id from public.bag_items b where b.user_id = p_user_id)
    order by v.id for update;

  select sum(p.mrp_paise * b.quantity), sum(p.price_paise * b.quantity), max(p.base_minutes),
         string_agg(v.sku, ', ' order by v.sku)
           filter (where v.stock < b.quantity or p.status <> 'active' or br.status <> 'active')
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
-- Start from nothing, then open only what each kind of visitor needs.
revoke all on all tables in schema public from anon, authenticated;
revoke all on function public.place_order(text, bigint, text, uuid, text) from public, anon, authenticated;
grant execute on function public.place_order(text, bigint, text, uuid, text) to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter table public.brands            enable row level security;
alter table public.profiles          enable row level security;
alter table public.user_roles        enable row level security;
alter table public.brand_members     enable row level security;
alter table public.products          enable row level security;
alter table public.product_images    enable row level security;
alter table public.product_variants  enable row level security;
alter table public.service_areas     enable row level security;
alter table public.coupons           enable row level security;
alter table public.store_settings    enable row level security;
alter table public.addresses         enable row level security;
alter table public.bag_items         enable row level security;
alter table public.wishlist_items    enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;
alter table public.order_events      enable row level security;

-- Anyone can browse what is on sale
grant select on public.brands, public.products, public.product_images, public.product_variants,
  public.service_areas, public.store_settings to anon, authenticated;
create policy "active brands are public" on public.brands
  for select to anon, authenticated using (status = 'active');
create policy "active products are public" on public.products
  for select to anon, authenticated
  using (status = 'active' and brand_id in (select id from public.brands));
create policy "images of visible products are public" on public.product_images
  for select to anon, authenticated using (product_id in (select id from public.products));
create policy "sizes of visible products are public" on public.product_variants
  for select to anon, authenticated using (product_id in (select id from public.products));
create policy "served pincodes are public" on public.service_areas
  for select to anon, authenticated using (active);
create policy "store fees are public" on public.store_settings
  for select to anon, authenticated using (true);

-- Signed-in shoppers manage their own details, and nobody else's
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.addresses, public.bag_items to authenticated;
grant select, insert, delete on public.wishlist_items to authenticated;
create policy "own profile" on public.profiles for all to authenticated
  using (user_id = (select auth.jwt() ->> 'sub')) with check (user_id = (select auth.jwt() ->> 'sub'));
create policy "own addresses" on public.addresses for all to authenticated
  using (user_id = (select auth.jwt() ->> 'sub')) with check (user_id = (select auth.jwt() ->> 'sub'));
create policy "own bag" on public.bag_items for all to authenticated
  using (user_id = (select auth.jwt() ->> 'sub')) with check (user_id = (select auth.jwt() ->> 'sub'));
create policy "own wishlist" on public.wishlist_items for all to authenticated
  using (user_id = (select auth.jwt() ->> 'sub')) with check (user_id = (select auth.jwt() ->> 'sub'));

-- Orders are read-only for shoppers; only the server creates or changes them
grant select on public.orders, public.order_items, public.order_events to authenticated;
create policy "own orders" on public.orders for select to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'));
create policy "items of own orders" on public.order_items for select to authenticated
  using (order_id in (select id from public.orders));
create policy "events of own orders" on public.order_events for select to authenticated
  using (order_id in (select id from public.orders));

-- user_roles, brand_members and coupons have no policies on purpose: server only.
