-- Brands add their own products. New products wait for staff review, every licensed design is
-- reviewed, and anyone signed in can report a design that copies their work.

-- in_review: waiting for staff. rejected: sent back with a note; the brand can fix it and resubmit.
alter table public.products drop constraint products_status_check;
alter table public.products add constraint products_status_check
  check (status in ('draft', 'in_review', 'active', 'rejected', 'archived'));

-- Where the design came from, and the brand's promise that it may sell it (the "middle ground" check)
alter table public.products
  add column design_source  text check (design_source in ('own', 'freelancer', 'licensed', 'stock', 'ai', 'public_domain')),
  add column licence_doc    text check (licence_doc ~ '^licences/'),
  add column rights_by      text,
  add column rights_at      timestamptz,
  add column review_note    text check (char_length(review_note) between 3 and 500),
  add column submitted_at   timestamptz,
  add column reviewed_at    timestamptz;

-- Celestial's own tees predate this check: they are its in-house designs
update public.products set design_source = 'own', rights_at = created_at where design_source is null;
alter table public.products
  add constraint products_rights_given check (status in ('draft', 'archived') or design_source is not null),
  add constraint products_licence_given check (design_source is distinct from 'licensed' or licence_doc is not null),
  add constraint products_rejected_note check (status <> 'rejected' or review_note is not null);

create index products_review_idx on public.products (submitted_at) where status = 'in_review';

-- Reports from rights holders and shoppers
create table public.design_reports (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references public.products (id) on delete cascade,
  user_id     text not null,
  email       text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  owner_name  text not null check (char_length(owner_name) between 2 and 120),
  message     text not null check (char_length(message) between 10 and 2000),
  link        text check (link ~ '^https://' and char_length(link) <= 300),
  status      text not null default 'open' check (status in ('open', 'removed', 'kept')),
  staff_note  text check (char_length(staff_note) <= 500),
  created_at  timestamptz not null default now(),
  closed_at   timestamptz
);
create index design_reports_open_idx on public.design_reports (created_at) where status = 'open';
create index design_reports_user_idx on public.design_reports (user_id, created_at desc);
alter table public.design_reports enable row level security;
revoke all on public.design_reports from public, anon, authenticated;
grant all on public.design_reports to service_role;

-- Product photos are public once uploaded (they only show on the site after approval);
-- licences are private and only staff open them
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('product-photos', 'product-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    update storage.buckets set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png']
    where id = 'brand-documents';
  end if;
end $$;

-- Saves a brand's product, its sizes and photos in one step. A product already on sale can't be
-- changed here (only its stock, below). Errors: PRODUCT_NOT_FOUND, PRODUCT_LOCKED.
-- p: {slug, name, colour, print_side, details, price, mrp, status, design_source, licence_doc,
--     rights_by, sku_prefix, sizes: [{size, stock}], images: [{side, path}] | null (keep)}
create function public.save_brand_product(p_brand bigint, p_id bigint, p jsonb)
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_id     bigint := p_id;
  v_status text;
begin
  if v_id is null then
    insert into public.products (brand_id, slug, name, colour, print_side, details, price_paise, mrp_paise, status)
    values (p_brand, p->>'slug', p->>'name', p->>'colour', p->>'print_side', p->'details',
            (p->>'price')::int, (p->>'mrp')::int, 'draft')
    returning id into v_id;
  else
    select status into v_status from public.products where id = v_id and brand_id = p_brand for update;
    if v_status is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
    if v_status not in ('draft', 'in_review', 'rejected') then raise exception 'PRODUCT_LOCKED'; end if;
    update public.products set name = p->>'name', colour = p->>'colour', print_side = p->>'print_side',
      details = p->'details', price_paise = (p->>'price')::int, mrp_paise = (p->>'mrp')::int
    where id = v_id;
  end if;

  delete from public.product_variants
  where product_id = v_id and size not in (select s->>'size' from jsonb_array_elements(p->'sizes') s);
  insert into public.product_variants (product_id, sku, size, position, stock)
  select v_id, (p->>'sku_prefix') || '-' || v_id || '-' || (s->>'size'), s->>'size', n::int, (s->>'stock')::int
  from jsonb_array_elements(p->'sizes') with ordinality as t(s, n)
  on conflict (product_id, size) do update set stock = excluded.stock, position = excluded.position;

  if jsonb_typeof(p->'images') = 'array' then
    delete from public.product_images where product_id = v_id;
    insert into public.product_images (product_id, side, path, position)
    select v_id, i->>'side', i->>'path', n::int from jsonb_array_elements(p->'images') with ordinality as t(i, n);
  end if;

  update public.products set
    design_source = p->>'design_source',
    licence_doc = case when p->>'design_source' = 'licensed' then coalesce(p->>'licence_doc', licence_doc) end,
    rights_by = p->>'rights_by', rights_at = now(),
    status = p->>'status', review_note = null,
    submitted_at = case when p->>'status' = 'in_review' then now() else submitted_at end
  where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.save_brand_product(bigint, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.save_brand_product(bigint, bigint, jsonb) to service_role;
