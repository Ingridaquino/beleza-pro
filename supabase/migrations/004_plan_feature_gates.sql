-- =====================================================================
-- 004 · Recursos por plano aplicados no banco
--   Grátis    : horários da semana, replicar, "sem atendimento"            (sempre liberado)
--   Essencial : + limite de atendimentos/dia, horários por data específica, iCal
--   Pro       : + Google Agenda (OAuth)
-- Ao voltar para o Grátis, o que já foi salvo CONTINUA valendo na agenda
-- (protege a profissional de receber agendamento acima do limite), mas não pode
-- ser criado nem alterado — só removido.
-- =====================================================================

alter table public.plans
  add column daily_limit   boolean not null default false,
  add column day_overrides boolean not null default false,
  add column google_oauth  boolean not null default false;

update public.plans set daily_limit = false, day_overrides = false, google_oauth = false where id = 'gratis';
update public.plans set daily_limit = true,  day_overrides = true,  google_oauth = false where id = 'essencial';
update public.plans set daily_limit = true,  day_overrides = true,  google_oauth = true  where id = 'pro';

-- Ajustes por data: criar/alterar exige plano com o recurso (DELETE sempre permitido)
create or replace function private.gate_day_overrides() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan public.plans := public.effective_plan(new.owner_id);
begin
  if not v_plan.day_overrides then raise exception 'plan_feature:day_overrides' using errcode = 'P0001'; end if;
  if new.max_bookings is not null and not v_plan.daily_limit then
    raise exception 'plan_feature:daily_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger day_overrides_gate before insert or update on public.day_overrides
  for each row execute function private.gate_day_overrides();

-- Limite diário na semana padrão: só pode manter igual ou remover sem o recurso
create or replace function private.gate_daily_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plans := public.effective_plan(new.owner_id);
  i int;
  v_new text;
  v_old text;
begin
  if v_plan.daily_limit then return new; end if;
  for i in 0..6 loop
    v_new := nullif(new.availability -> i ->> 'maxBookings', '');
    v_old := case when tg_op = 'UPDATE' then nullif(old.availability -> i ->> 'maxBookings', '') end;
    if v_new is not null and v_new is distinct from v_old then
      raise exception 'plan_feature:daily_limit' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
create trigger profiles_daily_limit_gate before insert or update of availability on public.profiles
  for each row execute function private.gate_daily_limit();

-- iCal e OAuth: a Edge Function confere o plano ANTES de gravar em private.calendar_credentials
--   select calendar_sync, google_oauth from public.effective_plan(auth.uid());
