-- Un seul appareil à la fois pour les comptes chauffeur (et plus tard ouvrier, pêcheur).
-- La dernière connexion gagne : l'appareil précédent est déconnecté.
-- Les patrons et l'admin ne sont pas concernés.

create table public.device_sessions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  device_id text not null,
  device_label text,
  claimed_at timestamptz not null default now()
);
alter table public.device_sessions enable row level security;
create policy device_select on public.device_sessions for select using (user_id = auth.uid() or public.is_admin());

-- Rôles limités à un seul appareil. Ajouter ici 'worker', 'fisher' quand ils existeront.
create or replace function public.single_device_roles() returns text[]
language sql immutable as $$ select array['driver']::text[] $$;

-- Appelée juste après une connexion : cet appareil devient le seul autorisé.
create or replace function public.claim_device(dev text, label text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(length(dev), 0) < 16 then raise exception 'forbidden'; end if;
  if not exists (select 1 from profiles where id = auth.uid()) then return; end if;
  insert into device_sessions(user_id, device_id, device_label, claimed_at)
    values (auth.uid(), dev, left(label, 80), now())
  on conflict (user_id) do update set device_id = excluded.device_id, device_label = excluded.device_label, claimed_at = now();
end $$;

-- Vrai si cet appareil a le droit d'utiliser le compte.
create or replace function public.is_current_device(dev text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when (select role from profiles where id = auth.uid()) = any (single_device_roles())
      then exists (select 1 from device_sessions where user_id = auth.uid() and device_id = dev)
    else true
  end;
$$;

-- Les chauffeurs ne lisent plus les demandes ouvertes directement : ils passent par
-- driver_search / driver_open_request, qui vérifient l'appareil.
alter policy requests_select on public.transport_requests using (
  patron_id = auth.uid() or driver_id = auth.uid() or public.is_admin()
);

create or replace function public.driver_search(dev text, p_from text default null, p_to text default null,
  p_day date default null, p_cold boolean default false)
returns setof public.transport_requests
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  if not has_active_subscription(auth.uid()) then return; end if;
  return query
    select * from transport_requests t
    where t.status = 'open'
      and (p_from is null or t.from_label ilike '%' || p_from || '%')
      and (p_to is null or t.to_label ilike '%' || p_to || '%')
      and (p_day is null or (t.pickup_at at time zone 'Africa/Tunis')::date = p_day)
      and (not coalesce(p_cold, false) or t.needs_cold)
    order by t.pickup_at
    limit 200;
end $$;

create or replace function public.driver_open_request(dev text, req uuid)
returns setof public.transport_requests
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  if not has_active_subscription(auth.uid()) then return; end if;
  return query select * from transport_requests where id = req and status = 'open';
end $$;

-- Accepter et changer le statut exigent aussi le bon appareil.
-- Les anciennes versions sans appareil ne sont plus appelables.
revoke execute on function public.accept_request(uuid), public.set_request_status(uuid, text) from authenticated;
create or replace function public.accept_request(req uuid, dev text) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests;
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  if not has_active_subscription(auth.uid()) then raise exception 'subscription_required'; end if;
  update transport_requests set status = 'accepted', driver_id = auth.uid(), accepted_at = now()
    where id = req and status = 'open'
    returning * into r;
  if r.id is null then raise exception 'already_taken'; end if;
  return r;
end $$;

create or replace function public.set_request_status(req uuid, new_status text, dev text default null) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests;
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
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

revoke execute on function public.claim_device(text, text), public.is_current_device(text),
  public.driver_search(text, text, text, date, boolean), public.driver_open_request(text, uuid),
  public.accept_request(uuid, text), public.set_request_status(uuid, text, text) from public, anon;
grant execute on function public.claim_device(text, text), public.is_current_device(text),
  public.driver_search(text, text, text, date, boolean), public.driver_open_request(text, uuid),
  public.accept_request(uuid, text), public.set_request_status(uuid, text, text) to authenticated;
