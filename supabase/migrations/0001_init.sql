-- رَيِّس البحار — schéma initial (MVP)
-- Rôles : patron, driver, admin. Paiement manuel validé par l'admin.

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('patron','driver','admin')),
  full_name text not null,
  phone text not null,
  lang text not null default 'ar' check (lang in ('ar','fr')),
  governorate text,
  rating_avg numeric(3,2),
  rating_count int not null default 0,
  created_at timestamptz not null default now()
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null unique references public.profiles(id) on delete cascade,
  type text not null check (type in ('frigo','isotherme','pickup','plateau')),
  capacity_kg int not null check (capacity_kg > 0),
  plate text not null,
  doc_note text,
  validated boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.locations (
  id serial primary key,
  name_ar text not null,
  name_fr text not null,
  governorate text not null,
  kind text not null check (kind in ('port','market','factory','city')),
  lat double precision,
  lng double precision
);

create table public.transport_requests (
  id uuid primary key default gen_random_uuid(),
  patron_id uuid not null references public.profiles(id) on delete cascade,
  service_type text not null default 'goods' check (service_type in ('goods','boat','crew')),
  cargo_type text not null check (cargo_type in ('fresh_fish','boxes','nets','engine','ice','other')),
  weight_kg int check (weight_kg > 0),
  needs_cold boolean not null default false,
  from_label text not null,
  to_label text not null,
  pickup_at timestamptz not null,
  proposed_price numeric(10,2),
  notes text,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','open','accepted','en_route','delivered','cancelled')),
  driver_id uuid references public.profiles(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.transport_requests (status, pickup_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('subscription','request')),
  request_id uuid references public.transport_requests(id) on delete set null,
  amount numeric(10,2) not null,
  method text not null check (method in ('d17','flouci','cash','konnect')),
  reference text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  payment_id uuid references public.payments(id),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on public.subscriptions (driver_id, ends_at);

create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.transport_requests(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (request_id, author_id)
);

create table public.settings (
  key text primary key,
  value text not null
);
insert into public.settings(key, value) values
  ('price_subscription','10'),
  ('price_request','10'),
  ('d17_number',''),
  ('flouci_number','');

-- ---------- Helpers ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.has_active_subscription(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from subscriptions where driver_id = uid and ends_at > now())
     and exists (select 1 from vehicles where driver_id = uid and validated);
$$;

-- Empêche un utilisateur de se donner le rôle admin ou de changer ses notes.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.role = 'admin' then raise exception 'forbidden role'; end if;
    new.rating_avg := null; new.rating_count := 0;
  else
    new.role := old.role; new.rating_avg := old.rating_avg; new.rating_count := old.rating_count;
  end if;
  return new;
end $$;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.guard_profile();

-- Un chauffeur ne valide pas lui-même son véhicule.
create or replace function public.guard_vehicle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  -- toute création ou modification par le chauffeur repasse en validation
  new.validated := false;
  return new;
end $$;
create trigger vehicles_guard before insert or update on public.vehicles
  for each row execute function public.guard_vehicle();

-- Une demande créée par un patron commence toujours en attente de paiement.
create or replace function public.guard_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  new.status := 'pending_payment'; new.driver_id := null; new.accepted_at := null;
  new.patron_id := auth.uid();
  return new;
end $$;
create trigger requests_guard before insert on public.transport_requests
  for each row execute function public.guard_request();

-- ---------- RPC ----------
-- Accepter une course : un seul chauffeur, abonné et validé.
create or replace function public.accept_request(req uuid) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests;
begin
  if not has_active_subscription(auth.uid()) then raise exception 'subscription_required'; end if;
  update transport_requests set status = 'accepted', driver_id = auth.uid(), accepted_at = now()
    where id = req and status = 'open'
    returning * into r;
  if r.id is null then raise exception 'already_taken'; end if;
  return r;
end $$;

-- Changer le statut d'une course (chauffeur : en route / livrée ; patron : annuler).
create or replace function public.set_request_status(req uuid, new_status text) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests;
begin
  select * into r from transport_requests where id = req for update;
  if r.id is null then raise exception 'not_found'; end if;
  if new_status in ('en_route','delivered') and r.driver_id = auth.uid()
     and ((new_status = 'en_route' and r.status = 'accepted') or (new_status = 'delivered' and r.status in ('accepted','en_route'))) then
    update transport_requests set status = new_status where id = req returning * into r;
  elsif new_status = 'cancelled' and r.patron_id = auth.uid() and r.status in ('pending_payment','open') then
    update transport_requests set status = 'cancelled' where id = req returning * into r;
  elsif is_admin() then
    update transport_requests set status = new_status where id = req returning * into r;
  else
    raise exception 'forbidden';
  end if;
  return r;
end $$;

-- L'admin valide ou refuse un paiement.
create or replace function public.review_payment(pay uuid, approve boolean) returns public.payments
language plpgsql security definer set search_path = public as $$
declare p payments; last_end timestamptz;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update payments set status = case when approve then 'approved' else 'rejected' end, reviewed_at = now()
    where id = pay and status = 'pending' returning * into p;
  if p.id is null then raise exception 'not_pending'; end if;
  if approve and p.kind = 'subscription' then
    select max(ends_at) into last_end from subscriptions where driver_id = p.user_id;
    insert into subscriptions(driver_id, payment_id, starts_at, ends_at)
      values (p.user_id, p.id, greatest(now(), coalesce(last_end, now())),
              greatest(now(), coalesce(last_end, now())) + interval '30 days');
  elsif approve and p.kind = 'request' and p.request_id is not null then
    update transport_requests set status = 'open' where id = p.request_id and status = 'pending_payment';
  end if;
  return p;
end $$;

-- L'admin valide le véhicule d'un chauffeur.
create or replace function public.validate_vehicle(veh uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update vehicles set validated = ok where id = veh;
end $$;

-- Noter l'autre partie après livraison.
create or replace function public.rate_trip(req uuid, stars int, comment text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r transport_requests; target uuid;
begin
  select * into r from transport_requests where id = req;
  if r.status <> 'delivered' then raise exception 'not_delivered'; end if;
  if auth.uid() = r.patron_id then target := r.driver_id;
  elsif auth.uid() = r.driver_id then target := r.patron_id;
  else raise exception 'forbidden'; end if;
  insert into ratings(request_id, author_id, target_id, stars, comment) values (req, auth.uid(), target, stars, comment);
  update profiles set
    rating_count = (select count(*) from ratings rt where rt.target_id = target),
    rating_avg = (select round(avg(rt.stars)::numeric, 2) from ratings rt where rt.target_id = target)
  where id = target;
end $$;

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.locations enable row level security;
alter table public.transport_requests enable row level security;
alter table public.payments enable row level security;
alter table public.subscriptions enable row level security;
alter table public.ratings enable row level security;
alter table public.settings enable row level security;

-- profiles : soi-même, l'admin, ou l'autre partie d'une course acceptée.
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or public.is_admin() or exists (
    select 1 from public.transport_requests t
    where t.driver_id is not null
      and ((t.patron_id = auth.uid() and t.driver_id = profiles.id)
        or (t.driver_id = auth.uid() and t.patron_id = profiles.id))
  )
);
create policy profiles_insert on public.profiles for insert with check (id = auth.uid());
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_admin());

create policy vehicles_select on public.vehicles for select using (driver_id = auth.uid() or public.is_admin());
create policy vehicles_insert on public.vehicles for insert with check (driver_id = auth.uid());
create policy vehicles_update on public.vehicles for update using (driver_id = auth.uid() or public.is_admin());

create policy locations_read on public.locations for select using (true);
create policy locations_admin on public.locations for all using (public.is_admin()) with check (public.is_admin());

-- demandes : le patron voit les siennes ; un chauffeur abonné voit les ouvertes et celles qu'il a acceptées.
create policy requests_select on public.transport_requests for select using (
  patron_id = auth.uid()
  or driver_id = auth.uid()
  or (status = 'open' and public.has_active_subscription(auth.uid()))
  or public.is_admin()
);
create policy requests_insert on public.transport_requests for insert with check (
  patron_id = auth.uid()
  and exists (select 1 from public.profiles where id = auth.uid() and role = 'patron')
);
-- les mises à jour passent par les fonctions RPC ; l'admin peut tout corriger.
create policy requests_admin_update on public.transport_requests for update using (public.is_admin());

create policy payments_select on public.payments for select using (user_id = auth.uid() or public.is_admin());
create policy payments_insert on public.payments for insert with check (user_id = auth.uid() and status = 'pending');

create policy subs_select on public.subscriptions for select using (driver_id = auth.uid() or public.is_admin());

create policy ratings_select on public.ratings for select using (true);

create policy settings_read on public.settings for select using (true);
create policy settings_admin on public.settings for update using (public.is_admin());

-- Les fonctions sont appelables seulement par les utilisateurs connectés.
revoke execute on function public.accept_request(uuid), public.set_request_status(uuid, text),
  public.review_payment(uuid, boolean), public.validate_vehicle(uuid, boolean),
  public.rate_trip(uuid, int, text) from public, anon;
grant execute on function public.accept_request(uuid), public.set_request_status(uuid, text),
  public.review_payment(uuid, boolean), public.validate_vehicle(uuid, boolean),
  public.rate_trip(uuid, int, text) to authenticated;
