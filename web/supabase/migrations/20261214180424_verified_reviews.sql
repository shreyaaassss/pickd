-- Reviews from verified buyers. Only someone whose order was delivered can review a tee,
-- each review carries its brand, and nothing is public until staff approve it.

create table public.reviews (
  id           bigint generated always as identity primary key,
  user_id      text not null,
  product_id   bigint not null references public.products (id) on delete cascade,
  brand_id     bigint not null references public.brands (id),
  size         text not null,
  rating       smallint not null check (rating between 1 and 5),
  body         text check (char_length(body) between 1 and 1000),
  author_name  text not null check (char_length(author_name) between 1 and 40),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at   timestamptz not null default now(),
  unique (user_id, product_id)
);
create index reviews_product_idx on public.reviews (product_id, created_at desc) where status = 'approved';
create index reviews_brand_idx on public.reviews (brand_id);
create index reviews_pending_idx on public.reviews (created_at) where status = 'pending';

-- Saves a review, or replaces the shopper's earlier one. A change gets a new id and waits for
-- approval again, so staff can never approve words they have not read.
create function public.submit_review(p_user_id text, p_slug text, p_rating integer, p_body text, p_name text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_product  bigint;
  v_brand    bigint;
  v_size     text;
begin
  select v.product_id, i.brand_id, i.size into v_product, v_brand, v_size
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join public.product_variants v on v.id = i.variant_id
    join public.products p on p.id = v.product_id
   where o.user_id = p_user_id and o.status = 'delivered' and p.slug = p_slug
   order by o.placed_at desc, i.id limit 1;
  if not found then
    raise exception 'NOT_A_BUYER';
  end if;
  -- Two taps at once: the second waits, then replaces the first
  perform pg_advisory_xact_lock(hashtextextended('review:' || p_user_id || ':' || v_product, 0));
  delete from public.reviews where user_id = p_user_id and product_id = v_product;
  insert into public.reviews (user_id, product_id, brand_id, size, rating, body, author_name)
  values (p_user_id, v_product, v_brand, v_size, p_rating, nullif(trim(p_body), ''), trim(p_name));
end;
$$;

-- ---------- Access rules ----------
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select, insert, update, delete on public.reviews to service_role;
-- Visitors can read approved reviews, but never the account id or the approval status
grant select (id, product_id, brand_id, size, rating, body, author_name, created_at) on public.reviews to anon, authenticated;
create policy "approved reviews are public" on public.reviews
  for select to anon, authenticated
  using (status = 'approved' and product_id in (select id from public.products));
revoke all on function public.submit_review(text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.submit_review(text, text, integer, text, text) to service_role;

-- Average and number of reviews per tee. It follows the rules above for whoever asks.
create view public.product_ratings with (security_invoker = true) as
  select p.slug, round(avg(r.rating), 1) as average, count(r.id)::integer as total
    from public.reviews r join public.products p on p.id = r.product_id
   group by p.slug;
revoke all on public.product_ratings from anon, authenticated;
grant select on public.product_ratings to anon, authenticated;
