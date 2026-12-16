-- Call support: a shopper asks pickd to call them back, and staff work through the list.
-- Shoppers can read their own requests; only the app's server can add one or close it.

create table public.support_requests (
  id           bigint generated always as identity primary key,
  user_id      text not null,
  order_id     uuid references public.orders (id) on delete set null,
  phone        text not null check (phone ~ '^[6-9][0-9]{9}$'),
  topic        text not null check (topic in ('order', 'payment', 'return', 'size', 'other')),
  message      text not null check (char_length(message) between 3 and 1000),
  chat         jsonb check (chat is null or jsonb_typeof(chat) = 'array'),
  status       text not null default 'open' check (status in ('open', 'done')),
  staff_note   text check (char_length(staff_note) <= 500),
  created_at   timestamptz not null default now(),
  closed_at    timestamptz
);
create index support_requests_user_idx on public.support_requests (user_id, created_at desc);
create index support_requests_open_idx on public.support_requests (created_at) where status = 'open';
alter table public.support_requests enable row level security;
create policy "shoppers read their own requests" on public.support_requests for select to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'));

-- Adds a request after checking the order is the shopper's own. A shopper can have at most
-- 2 open requests, so the list can't be flooded. Errors: ORDER_NOT_FOUND, TOO_MANY_OPEN.
create function public.request_callback(p_user_id text, p_order_no bigint, p_phone text, p_topic text,
  p_message text, p_chat jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_order uuid;
  v_id    bigint;
begin
  -- One request at a time per shopper, so the open count below can't be raced
  perform pg_advisory_xact_lock(hashtext('support:' || p_user_id));
  if p_order_no is not null then
    select id into v_order from public.orders where order_no = p_order_no and user_id = p_user_id;
    if v_order is null then raise exception 'ORDER_NOT_FOUND'; end if;
  end if;
  if (select count(*) from public.support_requests where user_id = p_user_id and status = 'open') >= 2 then
    raise exception 'TOO_MANY_OPEN';
  end if;
  insert into public.support_requests (user_id, order_id, phone, topic, message, chat)
  values (p_user_id, v_order, p_phone, p_topic, btrim(p_message), p_chat)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on public.support_requests from public, anon, authenticated;
grant select on public.support_requests to authenticated;
grant all on public.support_requests to service_role;
revoke all on function public.request_callback(text, bigint, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.request_callback(text, bigint, text, text, text, jsonb) to service_role;
