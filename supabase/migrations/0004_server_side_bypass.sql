-- Les triggers de protection ne s'appliquent qu'aux utilisateurs de l'app.
-- Depuis l'éditeur SQL de Supabase (aucun utilisateur connecté), l'admin peut tout faire,
-- par exemple : update profiles set role = 'admin' where id = '<ton id>';
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() or current_setting('rayyes.internal', true) = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if new.role = 'admin' then raise exception 'forbidden role'; end if;
    new.rating_avg := null; new.rating_count := 0;
  else
    new.role := old.role; new.rating_avg := old.rating_avg; new.rating_count := old.rating_count;
  end if;
  return new;
end $$;

create or replace function public.guard_vehicle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.validated := false;
  return new;
end $$;

create or replace function public.guard_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.status := 'pending_payment'; new.driver_id := null; new.accepted_at := null;
  new.patron_id := auth.uid();
  return new;
end $$;

revoke execute on function public.guard_profile(), public.guard_request(), public.guard_vehicle()
  from public, anon, authenticated;

-- rate_trip met à jour la note de l'autre personne : il se signale au trigger.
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
  perform set_config('rayyes.internal', '1', true);
  update profiles set
    rating_count = (select count(*) from ratings rt where rt.target_id = target),
    rating_avg = (select round(avg(rt.stars)::numeric, 2) from ratings rt where rt.target_id = target)
  where id = target;
  perform set_config('rayyes.internal', '0', true);
end $$;
