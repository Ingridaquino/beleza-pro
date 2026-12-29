-- =====================================================================
-- Beleza Pro · Schema inicial + Row Level Security (multi-tenant)
-- Regra de ouro: owner_id SEMPRE comparado com auth.uid() no banco.
-- O front envia ownerId, mas quem decide é a política RLS (anti-IDOR).
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null unique references auth.users(id) on delete cascade,
  slug          text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  display_name  text not null check (char_length(display_name) between 2 and 60),
  profession    text not null check (char_length(profession) between 2 and 40),
  bio           text not null default '' check (char_length(bio) <= 280),
  city          text not null check (char_length(city) <= 60),
  neighborhood  text not null default '' check (char_length(neighborhood) <= 60),
  whatsapp      text not null check (whatsapp ~ '^[1-9][0-9]{7,14}$'),
  instagram     text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  avatar_path   text,   -- caminho no Storage, nunca URL arbitrária
  cover_path    text,
  availability  jsonb not null,
  active_promo  jsonb,
  booking_lead_time_min int not null default 120 check (booking_lead_time_min between 0 and 10080),
  slot_step_min int not null default 30 check (slot_step_min in (15, 30, 60)),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.services (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  name         text not null check (char_length(name) between 2 and 60),
  description  text not null default '' check (char_length(description) <= 240),
  category     text not null check (char_length(category) between 2 and 24),
  duration_min int  not null check (duration_min between 5 and 480),
  price_cents  int  not null check (price_cents between 0 and 1000000),
  price_from   boolean not null default false
);

create table public.portfolio_items (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 60),
  category    text not null check (char_length(category) between 2 and 24),
  image_path  text not null,
  created_at  timestamptz not null default now()
);

create table public.bookings (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  service_id   uuid not null references public.services(id) on delete restrict,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  client_name  text not null check (char_length(client_name) between 2 and 60),
  client_phone text not null check (client_phone ~ '^[1-9][0-9]{7,14}$'),
  notes        text not null default '' check (char_length(notes) <= 300),
  status       text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  created_at   timestamptz not null default now(),
  check (ends_at > starts_at)
);
-- Impede dois agendamentos sobrepostos da mesma profissional (anti race-condition)
alter table public.bookings add constraint bookings_no_overlap
  exclude using gist (owner_id with =, tstzrange(starts_at, ends_at) with &&)
  where (status <> 'cancelled');

-- Segredos de integração: NUNCA legíveis pelo cliente (nem pelo próprio dono via API)
create table private.calendar_credentials (
  owner_id       uuid primary key references auth.users(id) on delete cascade,
  provider       text not null check (provider in ('google','outlook','icloud')),
  ical_url_enc   bytea,           -- criptografado (Supabase Vault / pgsodium)
  refresh_token_enc bytea,
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.services        enable row level security;
alter table public.portfolio_items enable row level security;
alter table public.bookings        enable row level security;
alter table public.profiles        force row level security;
alter table public.bookings        force row level security;

-- Leitura pública da vitrine (somente colunas expostas pela view abaixo)
create policy "profiles: dono lê/escreve" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "services: público lê" on public.services for select to anon, authenticated using (true);
create policy "services: dono escreve" on public.services
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.profiles p where p.id = profile_id and p.owner_id = (select auth.uid()))
  );

create policy "portfolio: público lê" on public.portfolio_items for select to anon, authenticated using (true);
create policy "portfolio: dono escreve" on public.portfolio_items
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- Bookings: cliente anônimo NÃO faz INSERT direto. Só via RPC (abaixo) ou Edge Function.
create policy "bookings: dono lê" on public.bookings for select to authenticated using ((select auth.uid()) = owner_id);
create policy "bookings: dono atualiza status" on public.bookings for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

-- View pública: expõe a vitrine SEM owner_id e sem colunas internas
create view public.public_profiles with (security_invoker = false) as
  select id, slug, display_name, profession, bio, city, neighborhood, whatsapp, instagram,
         avatar_path, cover_path, availability, active_promo
  from public.profiles;
grant select on public.public_profiles to anon, authenticated;

-- Ocupação pública: só intervalos, nenhum dado de cliente
create or replace function public.get_busy(p_slug text, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.starts_at, b.ends_at
  from public.bookings b join public.profiles p on p.owner_id = b.owner_id
  where p.slug = p_slug and b.status <> 'cancelled'
    and b.starts_at < p_to and b.ends_at > p_from
    and p_to - p_from <= interval '31 days';
$$;
revoke all on function public.get_busy from public;
grant execute on function public.get_busy to anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC de agendamento público (security definer + validações + rate limit)
-- ---------------------------------------------------------------------
create table private.booking_attempts (
  phone text not null, ip inet, created_at timestamptz not null default now()
);

create or replace function public.request_booking(
  p_slug text, p_service_id uuid, p_starts_at timestamptz,
  p_client_name text, p_client_phone text, p_notes text default ''
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid; v_duration int; v_id uuid;
  v_ip inet := nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1)), '')::inet;
begin
  select owner_id into v_owner from public.profiles where slug = p_slug;
  if v_owner is null then raise exception 'not_found'; end if;

  select duration_min into v_duration from public.services
   where id = p_service_id and owner_id = v_owner;          -- serviço tem que ser DESSE perfil
  if v_duration is null then raise exception 'invalid_service'; end if;

  if p_starts_at < now() + interval '30 minutes' then raise exception 'too_soon'; end if;

  -- Rate limit server-side: 3 pedidos/hora por telefone e 10/hora por IP
  if (select count(*) from private.booking_attempts
       where phone = p_client_phone and created_at > now() - interval '1 hour') >= 3
     or (v_ip is not null and (select count(*) from private.booking_attempts
       where ip = v_ip and created_at > now() - interval '1 hour') >= 10)
  then raise exception 'rate_limited'; end if;
  insert into private.booking_attempts(phone, ip) values (p_client_phone, v_ip);

  insert into public.bookings(owner_id, service_id, starts_at, ends_at, client_name, client_phone, notes)
  values (v_owner, p_service_id, p_starts_at, p_starts_at + make_interval(mins => v_duration),
          p_client_name, p_client_phone, coalesce(p_notes, ''))
  returning id into v_id;     -- constraints CHECK + EXCLUDE validam formato e conflito
  return v_id;
end $$;

revoke all on function public.request_booking from public;
grant execute on function public.request_booking to anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage (bucket "portfolio"): cada usuária só escreve em /<auth.uid()>/...
-- ---------------------------------------------------------------------
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values ('portfolio', 'portfolio', true, 2097152, array['image/webp','image/jpeg']);

create policy "storage: dono envia na própria pasta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "storage: dono apaga/atualiza a própria pasta" on storage.objects
  for update to authenticated
  using (bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "storage: dono remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text);
