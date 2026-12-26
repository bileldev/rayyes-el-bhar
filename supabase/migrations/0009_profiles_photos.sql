-- Photo de profil, plusieurs photos par véhicule, marque et modèle.
-- À appliquer AVANT de publier la version de l'app qui l'utilise.
-- Les apps déjà installées continuent de marcher.

alter table public.profiles add column if not exists avatar_url text;
alter table public.vehicles
  add column if not exists photos text[] not null default '{}' check (cardinality(photos) <= 6),
  add column if not exists model text;

-- photo_url reste la première photo, pour les apps pas encore mises à jour.
-- Une ancienne app ne connaît que photo_url : la nouvelle photo prend alors la première place.
create or replace function public.sync_vehicle_photos() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.photos is not distinct from old.photos then
    if new.photo_url is distinct from old.photo_url and new.photo_url is not null then
      new.photos := array[new.photo_url] || coalesce(old.photos[2:], '{}');
    end if;
  elsif cardinality(new.photos) > 0 then
    new.photo_url := new.photos[1];
  elsif new.photo_url is not null then
    new.photos := array[new.photo_url];
  end if;
  return new;
end $$;
revoke execute on function public.sync_vehicle_photos() from public, anon, authenticated;
drop trigger if exists vehicles_photos on public.vehicles;
create trigger vehicles_photos before insert or update on public.vehicles
  for each row execute function public.sync_vehicle_photos();

update public.vehicles set photos = array[photo_url] where photo_url is not null and photos = '{}';

-- Même recherche que search_availabilities, avec les photos et le modèle.
-- Une nouvelle fonction, car les anciennes apps utilisent encore l'autre.
create or replace function public.search_transporters(p_category text default null,
  p_from_city text default null, p_from_area text default null,
  p_to_city text default null, p_to_area text default null,
  p_day date default null, p_time time default null)
returns table (id uuid, driver_id uuid, full_name text, phone text, whatsapp text,
  rating_avg numeric, rating_count int, photo_url text, category text,
  from_city text, from_area text, to_city text, to_area text,
  day date, leave_at time, notes text, contacted boolean, my_stars int,
  avatar_url text, photos text[], model text)
language sql stable security definer set search_path = public as $$
  select s.id, s.driver_id, s.full_name, s.phone, s.whatsapp, s.rating_avg, s.rating_count, s.photo_url,
    s.category, s.from_city, s.from_area, s.to_city, s.to_area, s.day, s.leave_at, s.notes, s.contacted, s.my_stars,
    p.avatar_url, v.photos, v.model
  from search_availabilities(p_category, p_from_city, p_from_area, p_to_city, p_to_area, p_day, p_time)
    with ordinality as s(id, driver_id, full_name, phone, whatsapp, rating_avg, rating_count, photo_url, category,
      from_city, from_area, to_city, to_area, day, leave_at, notes, contacted, my_stars, n)
  join profiles p on p.id = s.driver_id
  join vehicles v on v.driver_id = s.driver_id
  order by s.n;
$$;
revoke execute on function public.search_transporters(text, text, text, text, text, date, time) from public, anon;
grant execute on function public.search_transporters(text, text, text, text, text, date, time) to authenticated;
