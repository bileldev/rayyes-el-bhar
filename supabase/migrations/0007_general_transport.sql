-- رَيِّس الطريق : transport général. رَيِّس البحار devient la partie pêche de la même app.
--
-- 1. Tarif unique : tout est gratuit jusqu'à settings.free_until, puis un mois gratuit par
--    transporteur, 18 DT par mois et 2 DT par publication.
-- 2. Inscription transporteur : WhatsApp, photo du camion, matricule fiscale.
-- 3. Le transporteur publie ses disponibilités ; le client cherche, appelle et donne un avis.
--
-- À appliquer AVANT de publier la version de l'app qui l'utilise.
-- Les apps déjà installées continuent de marcher.

-- ---------- 1. Tarifs ----------
insert into public.settings(key, value) values
  ('price_subscription','18'), ('price_request','2'), ('price_availability','2'),
  ('free_until','2027-02-28'), ('trial_days','30')
on conflict (key) do update set value = excluded.value;

-- Période gratuite pour tout le monde (dernier jour inclus, heure de Tunis).
create or replace function public.is_free_period() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((now() at time zone 'Africa/Tunis')::date
    <= (select nullif(value, '')::date from settings where key = 'free_until'), false);
$$;

-- Accès transporteur : période gratuite, mois d'essai après l'inscription, ou abonnement payé.
create or replace function public.has_paid_access(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_free_period()
    or exists (select 1 from profiles where id = uid
         and created_at + make_interval(days => coalesce((select value::int from settings where key = 'trial_days'), 0)) > now())
    or exists (select 1 from subscriptions where driver_id = uid and ends_at > now());
$$;

create or replace function public.has_active_subscription(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_paid_access(uid) and exists (select 1 from vehicles where driver_id = uid and validated);
$$;

-- Pendant la période gratuite, une demande de pêche est publiée sans paiement.
create or replace function public.guard_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.status := case when public.is_free_period() then 'open' else 'pending_payment' end;
  new.driver_id := null; new.accepted_at := null;
  new.patron_id := auth.uid();
  return new;
end $$;

-- Les demandes à venir qui attendaient un paiement deviennent visibles.
update public.transport_requests set status = 'open'
  where status = 'pending_payment' and pickup_at > now() and public.is_free_period();

-- ---------- 2. Inscription transporteur ----------
alter table public.profiles add column if not exists whatsapp text;
alter table public.vehicles
  add column if not exists photo_url text,
  add column if not exists tax_id text,
  alter column capacity_kg drop not null;
alter table public.vehicles
  drop constraint vehicles_type_check,
  add constraint vehicles_type_check check (type in
    ('tourisme','camionnette','poids_lourd','semi','frigo','isotherme','pickup','plateau'));

-- Photos des camions : chacun écrit seulement dans son propre dossier.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('vehicle-photos', 'vehicle-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
  on conflict (id) do nothing;
create policy vehicle_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- 3. Disponibilités ----------
create table public.availabilities (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('tourisme','camionnette','poids_lourd','semi','frigo')),
  -- ville = gouvernorat (nom français, traduit dans l'app) ; cité = texte libre
  from_city text not null, from_area text,
  to_city text not null, to_area text,
  day date not null,
  leave_at time,
  notes text,
  status text not null default 'pending_payment' check (status in ('pending_payment','published','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.availabilities (status, day);
create index on public.availabilities (driver_id);
alter table public.availabilities enable row level security;
-- Lecture directe : les siennes. Les clients passent par search_availabilities.
create policy availabilities_select on public.availabilities for select using (driver_id = auth.uid() or public.is_admin());

-- Un client a appelé ou écrit : c'est ce qui donne le droit de laisser un avis.
create table public.transporter_contacts (
  client_id uuid not null references public.profiles(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, driver_id)
);
alter table public.transporter_contacts enable row level security;

create table public.transporter_reviews (
  author_id uuid not null references public.profiles(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (author_id, driver_id)
);
alter table public.transporter_reviews enable row level security;

alter table public.payments add column if not exists availability_id uuid references public.availabilities(id) on delete set null;
alter table public.payments
  drop constraint payments_kind_check,
  add constraint payments_kind_check check (kind in ('subscription','request','availability'));

-- Publier (avail = null) ou mettre à jour une disponibilité.
create or replace function public.save_availability(dev text, avail uuid, p_category text,
  p_from_city text, p_from_area text, p_to_city text, p_to_area text,
  p_day date, p_leave_at time default null, p_notes text default null)
returns public.availabilities
language plpgsql security definer set search_path = public as $$
declare a availabilities; today date := (now() at time zone 'Africa/Tunis')::date;
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  if not exists (select 1 from vehicles v join profiles p on p.id = v.driver_id
                 where v.driver_id = auth.uid() and p.role = 'driver') then raise exception 'vehicle_required'; end if;
  if p_day < today then raise exception 'past_date'; end if;
  if avail is null then
    if not has_paid_access(auth.uid()) then raise exception 'subscription_required'; end if;
    insert into availabilities(driver_id, category, from_city, from_area, to_city, to_area, day, leave_at, notes, status)
      values (auth.uid(), p_category, p_from_city, nullif(trim(p_from_area), ''), p_to_city, nullif(trim(p_to_area), ''),
              p_day, p_leave_at, nullif(trim(p_notes), ''), case when is_free_period() then 'published' else 'pending_payment' end)
      returning * into a;
  else
    -- Une disponibilité passée ou retirée ne se réutilise pas : il faut en publier une nouvelle.
    update availabilities set category = p_category,
        from_city = p_from_city, from_area = nullif(trim(p_from_area), ''),
        to_city = p_to_city, to_area = nullif(trim(p_to_area), ''),
        day = p_day, leave_at = p_leave_at, notes = nullif(trim(p_notes), ''), updated_at = now()
      where id = avail and driver_id = auth.uid() and status <> 'cancelled' and day >= today
      returning * into a;
    if a.id is null then raise exception 'not_found'; end if;
  end if;
  return a;
end $$;

create or replace function public.cancel_availability(dev text, avail uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  update availabilities set status = 'cancelled', updated_at = now() where id = avail and driver_id = auth.uid();
end $$;

-- Recherche du client. La cité ne filtre pas (orthographes différentes) : elle remonte les plus proches.
create or replace function public.search_availabilities(p_category text default null,
  p_from_city text default null, p_from_area text default null,
  p_to_city text default null, p_to_area text default null,
  p_day date default null, p_time time default null)
returns table (id uuid, driver_id uuid, full_name text, phone text, whatsapp text,
  rating_avg numeric, rating_count int, photo_url text, category text,
  from_city text, from_area text, to_city text, to_area text,
  day date, leave_at time, notes text, contacted boolean, my_stars int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  return query
    select a.id, a.driver_id, p.full_name, p.phone, p.whatsapp, p.rating_avg, p.rating_count, v.photo_url,
      a.category, a.from_city, a.from_area, a.to_city, a.to_area, a.day, a.leave_at, a.notes,
      exists (select 1 from transporter_contacts c where c.client_id = auth.uid() and c.driver_id = a.driver_id),
      (select r.stars from transporter_reviews r where r.author_id = auth.uid() and r.driver_id = a.driver_id)
    from availabilities a
    join profiles p on p.id = a.driver_id
    join vehicles v on v.driver_id = a.driver_id and v.validated
    where a.status = 'published'
      and a.day >= (now() at time zone 'Africa/Tunis')::date
      and has_paid_access(a.driver_id)
      and (p_category is null or a.category = p_category)
      and (p_from_city is null or a.from_city = p_from_city)
      and (p_to_city is null or a.to_city = p_to_city)
      and (p_day is null or a.day = p_day)
      and (p_time is null or a.leave_at is null or a.leave_at >= p_time)
    order by
      (coalesce(p_from_area, '') <> '' and coalesce(a.from_area, '') ilike '%' || p_from_area || '%')::int
      + (coalesce(p_to_area, '') <> '' and coalesce(a.to_area, '') ilike '%' || p_to_area || '%')::int desc,
      a.day, a.leave_at nulls last, p.rating_avg desc nulls last
    limit 100;
end $$;

create or replace function public.contact_transporter(avail uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into transporter_contacts(client_id, driver_id)
    select auth.uid(), a.driver_id from availabilities a
    where a.id = avail and a.status = 'published' and a.driver_id <> auth.uid()
      and exists (select 1 from profiles where id = auth.uid() and role = 'patron')
  on conflict do nothing;
end $$;

-- Note moyenne : avis des clients et notes des courses de pêche ensemble.
create or replace function public.refresh_rating(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('rayyes.internal', '1', true);
  update profiles p set rating_count = s.n, rating_avg = s.a
    from (select count(*)::int n, round(avg(x.stars)::numeric, 2) a from (
            select rt.stars from ratings rt where rt.target_id = target
            union all select tr.stars from transporter_reviews tr where tr.driver_id = target) x) s
    where p.id = target;
  perform set_config('rayyes.internal', '0', true);
end $$;

create or replace function public.review_transporter(driver uuid, p_stars int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from transporter_contacts where client_id = auth.uid() and driver_id = driver) then
    raise exception 'contact_first';
  end if;
  insert into transporter_reviews(author_id, driver_id, stars) values (auth.uid(), driver, p_stars)
    on conflict (author_id, driver_id) do update set stars = excluded.stars, created_at = now();
  perform refresh_rating(driver);
end $$;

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
  perform refresh_rating(target);
end $$;

-- Paiement validé ou refusé (ajoute les disponibilités).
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
  elsif approve and p.kind = 'availability' and p.availability_id is not null then
    update availabilities set status = 'published'
      where id = p.availability_id and driver_id = p.user_id and status = 'pending_payment';
  end if;
  if approve then
    perform notify_user(p.user_id, 'payment_approved', p.request_id,
      'Paiement validé', case p.kind when 'subscription' then 'Ton abonnement de 30 jours est actif.'
        when 'availability' then 'Ta disponibilité est publiée pour les clients.' else 'Ta demande est publiée pour les chauffeurs.' end,
      'تم قبول الدفع', case p.kind when 'subscription' then 'اشتراكك لمدة 30 يوم مفعّل.'
        when 'availability' then 'التوفّر متاعك منشور للحرفاء.' else 'طلبك منشور للسواق.' end);
  else
    perform notify_user(p.user_id, 'payment_rejected', p.request_id,
      'Paiement refusé', 'Vérifie la référence et renvoie le paiement.',
      'تم رفض الدفع', 'ثبّت في المرجع وابعث الدفع من جديد.');
  end if;
  return p;
end $$;

-- ---------- Droits ----------
revoke execute on function public.guard_request(), public.refresh_rating(uuid) from public, anon, authenticated;
revoke execute on function public.is_free_period(), public.has_paid_access(uuid),
  public.save_availability(text, uuid, text, text, text, text, text, date, time, text),
  public.cancel_availability(text, uuid),
  public.search_availabilities(text, text, text, text, text, date, time),
  public.contact_transporter(uuid), public.review_transporter(uuid, int) from public, anon;
revoke execute on function public.has_paid_access(uuid) from authenticated;
grant execute on function public.is_free_period(),
  public.save_availability(text, uuid, text, text, text, text, text, date, time, text),
  public.cancel_availability(text, uuid),
  public.search_availabilities(text, text, text, text, text, date, time),
  public.contact_transporter(uuid), public.review_transporter(uuid, int) to authenticated;
