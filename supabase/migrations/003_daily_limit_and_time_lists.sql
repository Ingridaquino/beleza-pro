-- =====================================================================
-- 003 · Horários fixos por dia, limite de atendimentos/dia e ajustes por data
-- profiles.availability (jsonb, índice = dia da semana 0..6):
--   [{ "weekday":0, "enabled":false, "times":[], "maxBookings":null }, ...]
-- =====================================================================

-- Ajuste de uma data específica (horários e/ou limite próprios)
create table public.day_overrides (
  owner_id     uuid not null references auth.users(id) on delete cascade,
  day          date not null,
  times        time[] not null check (cardinality(times) between 1 and 48),
  max_bookings int check (max_bookings between 1 and 50),
  note         text not null default '' check (char_length(note) <= 40),
  primary key (owner_id, day)
);
alter table public.day_overrides enable row level security;
create policy "overrides: dono gerencia" on public.day_overrides
  for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

-- Um dia não pode ser ao mesmo tempo "bloqueado" e "ajustado"
create or replace function private.override_xor_blocked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'day_overrides' then
    delete from public.blocked_dates where owner_id = new.owner_id and day = new.day;
  else
    delete from public.day_overrides where owner_id = new.owner_id and day = new.day;
  end if;
  return new;
end $$;
create trigger overrides_xor after insert or update on public.day_overrides
  for each row execute function private.override_xor_blocked();
create trigger blocked_xor after insert or update on public.blocked_dates
  for each row execute function private.override_xor_blocked();

-- Regra do dia (bloqueio > ajuste da data > padrão da semana) — usada pela RPC pública e pelo trigger
create or replace function public.day_rule(p_owner uuid, p_day date)
returns table (open boolean, times time[], max_bookings int, blocked_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare v_rule jsonb;
begin
  if exists (select 1 from public.blocked_dates b where b.owner_id = p_owner and b.day = p_day) then
    return query select false, '{}'::time[], null::int,
      (select reason from public.blocked_dates b where b.owner_id = p_owner and b.day = p_day);
    return;
  end if;
  if exists (select 1 from public.day_overrides o where o.owner_id = p_owner and o.day = p_day) then
    return query select true, o.times, o.max_bookings, null::text
      from public.day_overrides o where o.owner_id = p_owner and o.day = p_day;
    return;
  end if;
  select p.availability -> extract(dow from p_day)::int into v_rule from public.profiles p where p.owner_id = p_owner;
  return query select
    coalesce((v_rule->>'enabled')::boolean, false),
    coalesce(array(select jsonb_array_elements_text(v_rule->'times')::time), '{}'::time[]),
    nullif(v_rule->>'maxBookings', '')::int,
    null::text;
end $$;

-- Substitui o trigger da migração 002: agora valida horário da lista e limite diário
create or replace function private.enforce_booking_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan  public.plans := public.effective_plan(new.owner_id);
  v_local timestamp := new.starts_at at time zone 'America/Sao_Paulo';
  r record;
  v_count int;
begin
  -- Serializa agendamentos da mesma profissional no mesmo dia (evita corrida no limite diário)
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text || v_local::date::text, 0));

  select * into r from public.day_rule(new.owner_id, v_local::date);
  if r.blocked_reason is not null then raise exception 'day_blocked'; end if;
  if not r.open then raise exception 'day_closed'; end if;
  if not (v_local::time = any (r.times)) then raise exception 'time_not_offered'; end if;

  if r.max_bookings is not null then
    select count(*) into v_count from public.bookings b
    where b.owner_id = new.owner_id and b.status <> 'cancelled'
      and (b.starts_at at time zone 'America/Sao_Paulo')::date = v_local::date;
    if v_count >= r.max_bookings then raise exception 'daily_limit_reached'; end if;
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

-- Ocupação pública por dia (para o seletor mostrar "Lotado" sem expor dados de clientes)
create or replace function public.get_day_status(p_slug text, p_from date, p_to date)
returns table (day date, open boolean, times time[], max_bookings int, booked int, blocked_reason text)
language sql stable security definer set search_path = '' as $$
  select d::date, r.open, r.times, r.max_bookings,
    (select count(*)::int from public.bookings b
      where b.owner_id = p.owner_id and b.status <> 'cancelled'
        and (b.starts_at at time zone 'America/Sao_Paulo')::date = d::date),
    r.blocked_reason
  from public.profiles p
  cross join generate_series(p_from, least(p_to, p_from + 45), interval '1 day') d
  cross join lateral public.day_rule(p.owner_id, d::date) r
  where p.slug = p_slug;
$$;
grant execute on function public.get_day_status to anon, authenticated;
