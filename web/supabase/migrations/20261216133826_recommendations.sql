-- Recommendations: every tee gets one score from what shoppers view, buy and rate, and what is
-- still in stock. The same order is used for "Trending now" and to break ties in "You may also like".

-- Views per tee per day (India time). One row a day keeps this small, however busy the site gets.
create table public.product_views (
  product_id  bigint not null references public.products (id) on delete cascade,
  day         date not null,
  views       integer not null default 0 check (views >= 0),
  primary key (product_id, day)
);
alter table public.product_views enable row level security;

-- Counts one view. Called by the app's server only, after the browser has counted a tee at most
-- once a day, so a shopper reloading a page doesn't push a tee up.
create function public.record_view(p_slug text) returns void
language sql security invoker set search_path = '' as $$
  insert into public.product_views (product_id, day, views)
  select p.id, (now() at time zone 'Asia/Kolkata')::date, 1
    from public.products p where p.slug = p_slug and p.status = 'active'
  on conflict (product_id, day) do update set views = public.product_views.views + 1;
$$;

-- The score, between 0 and 1, from four parts:
--   40% sales: units in the last 30 days, not counting cancelled or unpaid orders
--   25% views: the last 14 days
--   20% rating: approved reviews, pulled towards 4 stars while a tee has few of them
--   15% stock: the share of its sizes that can still be bought
-- Sales and views are compared with the best tee on a log scale, so one hit can't hide the rest.
-- A tee with no size left to buy scores 0 and goes last.
create function public.ranked_products(p_now timestamptz default now())
returns table (slug text, score numeric, views integer, sold integer, rating numeric, reviews integer,
               sizes_in_stock integer, sizes integer)
language sql stable security invoker set search_path = '' as $$
  with p as (
    select id, slug from public.products where status = 'active'
  ), v as (
    select product_id, sum(views)::int n from public.product_views
     where day > (p_now at time zone 'Asia/Kolkata')::date - 14 group by product_id
  ), s as (
    select pv.product_id, sum(oi.quantity)::int n
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      join public.product_variants pv on pv.id = oi.variant_id
     where o.status not in ('cancelled', 'awaiting_payment') and o.placed_at > p_now - interval '30 days'
     group by pv.product_id
  ), r as (
    select product_id, count(*)::int n, sum(rating)::numeric total
      from public.reviews where status = 'approved' group by product_id
  ), st as (
    select product_id, count(*)::int sizes, (count(*) filter (where stock - held > 0))::int open
      from public.product_variants group by product_id
  ), parts as (
    select p.slug, coalesce(v.n, 0) views, coalesce(s.n, 0) sold, coalesce(r.n, 0) reviews,
           -- as if every tee also had three 4-star reviews
           round((12 + coalesce(r.total, 0)) / (3 + coalesce(r.n, 0)), 2) rating,
           coalesce(st.open, 0) open, coalesce(st.sizes, 0) sizes
      from p left join v on v.product_id = p.id left join s on s.product_id = p.id
             left join r on r.product_id = p.id left join st on st.product_id = p.id
  ), top as (
    select greatest(max(views), 1) views, greatest(max(sold), 1) sold from parts
  ), scored as (
    select parts.*, case when parts.open = 0 then 0::numeric else round((
             0.40 * ln(1 + parts.sold)  / ln(1 + top.sold)
           + 0.25 * ln(1 + parts.views) / ln(1 + top.views)
           + 0.20 * (parts.rating - 1) / 4
           + 0.15 * parts.open::numeric / parts.sizes)::numeric, 4) end score
      from parts, top
  )
  select slug, score, views, sold, rating, reviews, open, sizes
    from scored
   order by score desc, sold desc, views desc, slug;
$$;

-- Only the app's server counts views and reads the ranking. Shoppers never see the numbers.
revoke all on public.product_views from public, anon, authenticated;
grant all on public.product_views to service_role;
revoke all on function public.record_view(text) from public, anon, authenticated;
revoke all on function public.ranked_products(timestamptz) from public, anon, authenticated;
grant execute on function public.record_view(text), public.ranked_products(timestamptz) to service_role;
