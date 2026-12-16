-- Brands apply to sell on pickd; staff check the details and approve or reject.
-- Bank details are not collected here: they come with payouts (see the progress report).

create table public.brand_applications (
  id              bigint generated always as identity primary key,
  user_id         text not null,
  status          text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  brand_name      text not null check (char_length(brand_name) between 2 and 60),
  legal_name      text not null check (char_length(legal_name) between 2 and 120),
  pan             text not null check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  -- The PAN sits inside the GSTIN; the check digit is checked by the app before saving
  gstin           text not null check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' and substr(gstin, 3, 10) = pan),
  contact_name    text not null check (char_length(contact_name) between 2 and 120),
  contact_phone   text not null check (contact_phone ~ '^[6-9][0-9]{9}$'),
  contact_email   text not null check (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  pickup_line1    text not null check (char_length(pickup_line1) between 3 and 200),
  pickup_line2    text not null check (char_length(pickup_line2) between 3 and 200),
  pickup_pincode  text not null references public.service_areas (pincode),
  trademark_no    text check (trademark_no ~ '^[0-9]{5,8}$'),
  about           text not null check (char_length(about) between 20 and 1000),
  link            text check (link ~ '^https://' and char_length(link) <= 200),
  gst_doc         text not null check (gst_doc ~ '^applications/'),
  trademark_doc   text check (trademark_doc ~ '^applications/'),
  authorised      boolean not null check (authorised),
  reject_reason   text check (char_length(reject_reason) between 3 and 500),
  brand_id        bigint references public.brands (id),
  reviewed_by     text,
  created_at      timestamptz not null default now(),
  reviewed_at     timestamptz,
  check ((status = 'rejected') = (reject_reason is not null)),
  check ((status = 'approved') = (brand_id is not null))
);
-- One application waiting per person, and one business can't be waiting or approved twice
create unique index brand_applications_one_open on public.brand_applications (user_id) where status = 'submitted';
create unique index brand_applications_one_gstin on public.brand_applications (gstin) where status in ('submitted', 'approved');
create index brand_applications_user_idx on public.brand_applications (user_id, created_at desc);
alter table public.brand_applications enable row level security;
create policy "applicants read their own" on public.brand_applications for select to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'));

-- Approves an application: makes the brand and its owner in one step. Errors: APPLICATION_NOT_WAITING,
-- BRAND_TAKEN (slug or SKU prefix already used).
create function public.approve_brand_application(p_id bigint, p_slug text, p_sku_prefix text, p_by text)
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_app   public.brand_applications;
  v_brand bigint;
begin
  select * into v_app from public.brand_applications where id = p_id for update;
  if v_app.id is null or v_app.status <> 'submitted' then raise exception 'APPLICATION_NOT_WAITING'; end if;
  if exists (select 1 from public.brands where slug = p_slug or sku_prefix = p_sku_prefix) then raise exception 'BRAND_TAKEN'; end if;
  insert into public.brands (slug, name, sku_prefix, status) values (p_slug, v_app.brand_name, p_sku_prefix, 'active')
  returning id into v_brand;
  insert into public.brand_members (brand_id, user_id, role) values (v_brand, v_app.user_id, 'owner');
  update public.brand_applications set status = 'approved', brand_id = v_brand, reviewed_by = p_by, reviewed_at = now()
  where id = p_id;
  return v_brand;
end;
$$;

revoke all on public.brand_applications from public, anon, authenticated;
grant select on public.brand_applications to authenticated;
grant all on public.brand_applications to service_role;
revoke all on function public.approve_brand_application(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.approve_brand_application(bigint, text, text, text) to service_role;

-- Private storage for GST and trademark certificates: no public links, only the server and staff
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('brand-documents', 'brand-documents', false, 4194304, array['application/pdf', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;
  end if;
end $$;
