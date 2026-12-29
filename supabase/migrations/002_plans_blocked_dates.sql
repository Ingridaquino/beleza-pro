-- =====================================================================
-- 002 · Planos/assinaturas, limites aplicados no BANCO e datas sem atendimento
-- =====================================================================

-- ---------------------------------------------------------------------
-- Datas sem atendimento (folga, feriado, curso)
-- ---------------------------------------------------------------------
create table public.blocked_dates (
  owner_id  uuid not null references auth.users(id) on delete cascade,
  day       date not null,
  reason    text not null default '' check (char_length(reason) <= 40),
  primary key (owner_id, day)
);
alter table public.blocked_dates enable row level security;
create policy "blocked: dono gerencia" on public.blocked_dates
  for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
-- Público vê apenas data + motivo, via RPC (sem owner_id)
create or replace function public.get_blocked_dates(p_slug text)
returns table (day date, reason text)
language sql stable security definer set search_path = '' as $$
  select b.day, b.reason from public.blocked_dates b
  join public.profiles p on p.owner_id = b.owner_id
  where p.slug = p_slug and b.day >= current_date and b.day < current_date + 60;
$$;
grant execute on function public.get_blocked_dates to anon, authenticated;

-- ---------------------------------------------------------------------
-- Planos (catálogo controlado pelo servidor — preços e limites NUNCA vêm do cliente)
-- ---------------------------------------------------------------------
create table public.plans (
  id                  text primary key check (id in ('gratis','essencial','pro')),
  price_monthly_cents int not null,
  price_yearly_cents  int not null,
  trial_days          int not null default 0,
  max_services        int not null,
  max_portfolio       int not null,
  promos_per_week     int,          -- null = ilimitado
  bookings_per_month  int,          -- null = ilimitado
  calendar_sync       boolean not null,
  stripe_price_monthly text,        -- ou id do plano no Mercado Pago
  stripe_price_yearly  text
);
insert into public.plans values
  ('gratis',    0,    0,     0,  5,  6, 2,    30,   false, null, null),
  ('essencial', 2490, 24900, 14, 20, 30, null, null, true,  null, null),
  ('pro',       4990, 49900, 14, 50, 30, null, null, true,  null, null);
alter table public.plans enable row level security;
create policy "plans: leitura pública" on public.plans for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------
-- Assinaturas: escritas SOMENTE pelo webhook (service_role). Sem policy de insert/update.
-- ---------------------------------------------------------------------
create table public.subscriptions (
  owner_id                 uuid primary key references auth.users(id) on delete cascade,
  plan_id                  text not null references public.plans(id) default 'gratis',
  cycle                    text not null default 'mensal' check (cycle in ('mensal','anual')),
  status                   text not null default 'active' check (status in ('active','trialing','past_due','canceled')),
  trial_ends_at            timestamptz,
  current_period_end       timestamptz,
  provider                 text check (provider in ('stripe','mercadopago')),
  provider_customer_id     text unique,
  provider_subscription_id text unique,
  updated_at               timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
alter table public.subscriptions force row level security;
create policy "subs: dono só lê" on public.subscriptions for select to authenticated using ((select auth.uid()) = owner_id);

-- Eventos de webhook já processados (idempotência: o gateway reenvia eventos)
create table private.billing_events (
  provider_event_id text primary key,
  received_at timestamptz not null default now()
);

-- Toda conta nova nasce no Grátis
create or replace function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subscriptions(owner_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.on_auth_user_created();

-- Plano que vale agora (assinatura vencida/cancelada → Grátis)
create or replace function public.effective_plan(p_owner uuid) returns public.plans
language sql stable security definer set search_path = '' as $$
  select pl.* from public.plans pl
  where pl.id = coalesce((
    select s.plan_id from public.subscriptions s
    where s.owner_id = p_owner
      and ( (s.status = 'trialing' and s.trial_ends_at > now())
         or (s.status = 'active' and (s.current_period_end is null or s.current_period_end > now())) )
  ), 'gratis');
$$;

-- ---------------------------------------------------------------------
-- Limites aplicados no banco (o front só mostra; aqui é onde de fato bloqueia)
-- ---------------------------------------------------------------------
create or replace function private.enforce_portfolio_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_max int := (public.effective_plan(new.owner_id)).max_portfolio;
begin
  if (select count(*) from public.portfolio_items where owner_id = new.owner_id) >= v_max then
    raise exception 'plan_limit:portfolio' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger portfolio_limit before insert on public.portfolio_items
  for each row execute function private.enforce_portfolio_limit();

create or replace function private.enforce_services_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_max int := (public.effective_plan(new.owner_id)).max_services;
begin
  if (select count(*) from public.services where owner_id = new.owner_id) >= v_max then
    raise exception 'plan_limit:services' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger services_limit before insert on public.services
  for each row execute function private.enforce_services_limit();

-- Agendamentos: data bloqueada, dia da semana fechado e cota mensal do plano
create or replace function private.enforce_booking_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plans := public.effective_plan(new.owner_id);
  v_local date := (new.starts_at at time zone 'America/Sao_Paulo')::date;
  v_dow int := extract(dow from new.starts_at at time zone 'America/Sao_Paulo');
  v_rule jsonb;
begin
  if exists (select 1 from public.blocked_dates where owner_id = new.owner_id and day = v_local) then
    raise exception 'day_blocked';
  end if;
  select p.availability -> v_dow into v_rule from public.profiles p where p.owner_id = new.owner_id;
  if v_rule is null or not coalesce((v_rule->>'enabled')::boolean, false) then
    raise exception 'day_closed';
  end if;
  if (new.starts_at at time zone 'America/Sao_Paulo')::time < (v_rule->>'start')::time
     or (new.ends_at at time zone 'America/Sao_Paulo')::time > (v_rule->>'end')::time then
    raise exception 'outside_hours';
  end if;
  if v_plan.bookings_per_month is not null and (
    select count(*) from public.bookings
    where owner_id = new.owner_id and status <> 'cancelled'
      and created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
  ) >= v_plan.bookings_per_month then
    raise exception 'plan_limit:bookings';
  end if;
  return new;
end $$;
create trigger booking_rules before insert on public.bookings
  for each row execute function private.enforce_booking_rules();
-- (conflito de horário já é bloqueado pela constraint EXCLUDE da migração 001)
