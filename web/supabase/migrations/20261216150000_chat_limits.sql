-- The help chat costs money for every message, so each shopper gets a daily allowance.
-- Only the app's server can count or read it.

create table public.chat_usage (
  user_id   text not null,
  day       date not null,
  messages  integer not null default 0 check (messages >= 0),
  primary key (user_id, day)
);
alter table public.chat_usage enable row level security;

-- Uses one message of today's allowance (India time). Returns false, and uses nothing, once
-- p_limit messages have been sent today. Safe when several messages arrive at once.
create function public.use_chat_message(p_user_id text, p_limit integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  v_used integer;
begin
  insert into public.chat_usage (user_id, day, messages)
  values (p_user_id, (now() at time zone 'Asia/Kolkata')::date, 1)
  on conflict (user_id, day) do update set messages = public.chat_usage.messages + 1
    where public.chat_usage.messages < p_limit
  returning messages into v_used;
  return v_used is not null;
end;
$$;

revoke all on public.chat_usage from public, anon, authenticated;
grant all on public.chat_usage to service_role;
revoke all on function public.use_chat_message(text, integer) from public, anon, authenticated;
grant execute on function public.use_chat_message(text, integer) to service_role;
