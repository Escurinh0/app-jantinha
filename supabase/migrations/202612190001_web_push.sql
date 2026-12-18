create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'waiter', 'kitchen')),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  notify_kitchen boolean not null default false,
  notify_waiter boolean not null default false,
  sector_filter text not null default 'Todos',
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_panel text,
  p_sector_filter text default null,
  p_user_agent text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_id uuid;
begin
  if v_user_id is null then raise exception 'Sessão autenticada obrigatória.' using errcode = '28000'; end if;
  if p_endpoint is null or p_endpoint = '' or p_p256dh is null or p_auth is null then
    raise exception 'Inscrição Push inválida.' using errcode = '22023';
  end if;
  if p_panel is null or p_panel not in ('kitchen', 'waiter') then raise exception 'Painel inválido.' using errcode = '22023'; end if;
  if p_sector_filter is not null and p_sector_filter not in ('Todos', 'Churrasqueira', 'Cozinha', 'Bebidas') then
    raise exception 'Filtro de setor inválido.' using errcode = '22023';
  end if;

  select sr.role into v_role from public.staff_roles sr where sr.user_id = v_user_id;
  if v_role is null or (p_panel = 'kitchen' and v_role not in ('admin', 'kitchen'))
     or (p_panel = 'waiter' and v_role not in ('admin', 'waiter')) then
    raise exception 'Este papel não pode receber notificações deste painel.' using errcode = '42501';
  end if;

  insert into public.push_subscriptions as current_subscription (
    user_id, role, endpoint, p256dh, auth, notify_kitchen, notify_waiter, sector_filter, user_agent
  ) values (
    v_user_id, v_role, p_endpoint, p_p256dh, p_auth,
    p_panel = 'kitchen', p_panel = 'waiter',
    case when p_panel = 'kitchen' then coalesce(nullif(p_sector_filter, ''), 'Todos') else 'Todos' end,
    p_user_agent
  )
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    role = excluded.role,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    notify_kitchen = case when current_subscription.user_id = excluded.user_id
      then current_subscription.notify_kitchen or excluded.notify_kitchen else excluded.notify_kitchen end,
    notify_waiter = case when current_subscription.user_id = excluded.user_id
      then current_subscription.notify_waiter or excluded.notify_waiter else excluded.notify_waiter end,
    sector_filter = case
      when current_subscription.user_id = excluded.user_id and p_panel = 'kitchen'
        then coalesce(nullif(p_sector_filter, ''), current_subscription.sector_filter)
      when current_subscription.user_id = excluded.user_id then current_subscription.sector_filter
      else excluded.sector_filter
    end,
    user_agent = excluded.user_agent,
    updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.upsert_push_subscription(text, text, text, text, text, text) from public, anon;
grant execute on function public.upsert_push_subscription(text, text, text, text, text, text) to authenticated;

create or replace function public.remove_push_subscription(p_endpoint text, p_panel text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_affected integer := 0;
begin
  if v_user_id is null then raise exception 'Sessão autenticada obrigatória.' using errcode = '28000'; end if;
  if p_panel is not null and p_panel not in ('kitchen', 'waiter') then raise exception 'Painel inválido.' using errcode = '22023'; end if;
  if p_panel is null then
    delete from public.push_subscriptions where user_id = v_user_id and endpoint = p_endpoint;
  elsif p_panel = 'kitchen' then
    update public.push_subscriptions set notify_kitchen = false, updated_at = now()
      where user_id = v_user_id and endpoint = p_endpoint;
    delete from public.push_subscriptions where user_id = v_user_id and endpoint = p_endpoint
      and not notify_kitchen and not notify_waiter;
  else
    update public.push_subscriptions set notify_waiter = false, updated_at = now()
      where user_id = v_user_id and endpoint = p_endpoint;
    delete from public.push_subscriptions where user_id = v_user_id and endpoint = p_endpoint
      and not notify_kitchen and not notify_waiter;
  end if;
  get diagnostics v_affected = row_count;
  return v_affected;
end;
$$;

revoke all on function public.remove_push_subscription(text, text) from public, anon;
grant execute on function public.remove_push_subscription(text, text) to authenticated;

create or replace function public.enqueue_order_web_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_payload jsonb;
begin
  if tg_op = 'INSERT' and new.status <> 'Novo' then return new; end if;
  if tg_op = 'UPDATE' and (old.status is not distinct from new.status or new.status <> 'Pronto') then return new; end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'PUSH_WEBHOOK_SECRET' limit 1;
  if v_secret is null or v_secret = '' then return new; end if;

  v_payload := jsonb_build_object('type', tg_op, 'record', to_jsonb(new));
  if tg_op = 'UPDATE' then v_payload := v_payload || jsonb_build_object('old_record', to_jsonb(old)); end if;
  perform net.http_post(
    url := 'https://odgcoizzjokqysccddxb.supabase.co/functions/v1/send-order-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    body := v_payload
  );
  return new;
end;
$$;

revoke all on function public.enqueue_order_web_push() from public, anon, authenticated;
drop trigger if exists trg_orders_web_push_insert on public.orders;
create trigger trg_orders_web_push_insert after insert on public.orders
  for each row execute function public.enqueue_order_web_push();
drop trigger if exists trg_orders_web_push_ready on public.orders;
create trigger trg_orders_web_push_ready after update of status on public.orders
  for each row when (old.status is distinct from new.status and new.status = 'Pronto')
  execute function public.enqueue_order_web_push();

