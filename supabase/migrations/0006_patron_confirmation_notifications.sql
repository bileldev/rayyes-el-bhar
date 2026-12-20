-- Le patron confirme « en route » et « livrée » ; notifications dans l'app et sur le téléphone.
--
-- 1. Le chauffeur ne change plus le statut lui-même : il le PROPOSE (pending_status).
--    Le patron reçoit une notification et confirme ou refuse.
-- 2. Table notifications : la boîte de réception dans l'app.
-- 3. Table push_tokens + envoi automatique au service Expo Push (via pg_net) à chaque notification.

create extension if not exists pg_net;

-- ---------- 1. Statut proposé par le chauffeur ----------
alter table public.transport_requests
  add column if not exists pending_status text check (pending_status in ('en_route','delivered')),
  add column if not exists pending_at timestamptz;

-- ---------- 2. Notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  request_id uuid references public.transport_requests(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notifications_select on public.notifications for select using (user_id = auth.uid());
-- Pas d'insert/update direct : tout passe par les fonctions ci-dessous.

-- Arrivée instantanée dans l'app (Supabase Realtime respecte la règle ci-dessus).
alter publication supabase_realtime add table public.notifications;

-- ---------- 3. Jetons push (un par appareil) ----------
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  device_id text,
  platform text,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
create policy push_tokens_select on public.push_tokens for select using (user_id = auth.uid());

-- L'app enregistre le jeton de ce téléphone pour l'utilisateur connecté.
create or replace function public.register_push_token(tok text, plat text default null, dev text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or tok is null or tok !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'forbidden'; end if;
  insert into push_tokens(token, user_id, device_id, platform, updated_at)
    values (tok, auth.uid(), left(dev, 64), left(plat, 16), now())
  on conflict (token) do update set user_id = excluded.user_id, device_id = excluded.device_id,
    platform = excluded.platform, updated_at = now();
end $$;

-- À la déconnexion : ce téléphone ne reçoit plus les notifications de ce compte.
create or replace function public.unregister_push_token(tok text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update push_tokens set user_id = null, updated_at = now() where token = tok and user_id = auth.uid();
end $$;

-- Marquer comme lues (toutes si ids est vide).
create or replace function public.mark_notifications_read(ids uuid[] default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update notifications set read_at = now()
    where user_id = auth.uid() and read_at is null and (ids is null or id = any(ids));
end $$;

-- Crée une notification dans la langue de la personne.
create or replace function public.notify_user(uid uuid, k text, req uuid,
  title_fr text, body_fr text, title_ar text, body_ar text) returns void
language plpgsql security definer set search_path = public as $$
declare l text;
begin
  if uid is null then return; end if;
  select lang into l from profiles where id = uid;
  insert into notifications(user_id, kind, request_id, title, body)
    values (uid, k, req,
      case when l = 'fr' then title_fr else title_ar end,
      case when l = 'fr' then body_fr else body_ar end);
end $$;

-- Envoie la notification sur les téléphones de la personne (service Expo Push, gratuit).
-- Comptes à un seul appareil : seulement le téléphone autorisé.
create or replace function public.send_push_for_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; unread int;
begin
  select count(*) into unread from notifications where user_id = new.user_id and read_at is null;
  select jsonb_agg(jsonb_build_object(
      'to', pt.token,
      'title', new.title,
      'body', new.body,
      'sound', 'default',
      'priority', 'high',
      'channelId', 'default',
      'badge', unread,
      'data', jsonb_build_object('notification_id', new.id, 'request_id', new.request_id,
                                 'url', case when new.request_id is not null then '/request/' || new.request_id else '/notifications' end)))
    into msgs
  from push_tokens pt
  join profiles p on p.id = pt.user_id
  where pt.user_id = new.user_id
    and (not (p.role = any (single_device_roles()))
         or exists (select 1 from device_sessions ds where ds.user_id = pt.user_id and ds.device_id = pt.device_id));
  if msgs is null then return new; end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := msgs,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
  );
  return new;
exception when others then
  -- Un souci d'envoi ne doit jamais bloquer l'action (la notification reste dans l'app).
  return new;
end $$;

create trigger notifications_push after insert on public.notifications
  for each row execute function public.send_push_for_notification();

-- ---------- Règles des courses ----------
-- Le chauffeur accepte : le patron est prévenu.
create or replace function public.accept_request(req uuid, dev text) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests; dname text;
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  if not has_active_subscription(auth.uid()) then raise exception 'subscription_required'; end if;
  update transport_requests set status = 'accepted', driver_id = auth.uid(), accepted_at = now()
    where id = req and status = 'open'
    returning * into r;
  if r.id is null then raise exception 'already_taken'; end if;
  select full_name into dname from profiles where id = auth.uid();
  perform notify_user(r.patron_id, 'accepted', r.id,
    'Course acceptée', dname || ' a accepté ta course ' || r.from_label || ' → ' || r.to_label || '.',
    'تم قبول الرحلة', dname || ' قبل رحلتك ' || r.from_label || ' ← ' || r.to_label || '.');
  return r;
end $$;

-- Chauffeur : PROPOSE « en route » ou « livrée » (le patron doit confirmer).
-- Patron : annule tant que la course n'est pas prise. Admin : peut tout corriger.
create or replace function public.set_request_status(req uuid, new_status text, dev text default null) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests; dname text;
begin
  if not is_current_device(dev) then raise exception 'other_device'; end if;
  select * into r from transport_requests where id = req for update;
  if r.id is null then raise exception 'not_found'; end if;
  if new_status in ('en_route','delivered') and r.driver_id = auth.uid()
     and ((new_status = 'en_route' and r.status = 'accepted') or (new_status = 'delivered' and r.status in ('accepted','en_route'))) then
    if r.pending_status = new_status then return r; end if; -- déjà demandé
    update transport_requests set pending_status = new_status, pending_at = now() where id = req returning * into r;
    select full_name into dname from profiles where id = auth.uid();
    if new_status = 'en_route' then
      perform notify_user(r.patron_id, 'confirm_en_route', r.id,
        'À confirmer : chauffeur en route', dname || ' dit être en route (' || r.from_label || ' → ' || r.to_label || '). Confirme ou refuse.',
        'للتأكيد: السائق في الطريق', dname || ' يقول إنه في الطريق (' || r.from_label || ' ← ' || r.to_label || '). أكّد أو ارفض.');
    else
      perform notify_user(r.patron_id, 'confirm_delivered', r.id,
        'À confirmer : marchandise livrée', dname || ' dit avoir livré (' || r.from_label || ' → ' || r.to_label || '). Confirme ou refuse.',
        'للتأكيد: تم التوصيل', dname || ' يقول إنه وصّل البضاعة (' || r.from_label || ' ← ' || r.to_label || '). أكّد أو ارفض.');
    end if;
  elsif new_status = 'cancelled' and r.patron_id = auth.uid() and r.status in ('pending_payment','open') then
    update transport_requests set status = 'cancelled', pending_status = null, pending_at = null where id = req returning * into r;
  elsif is_admin() then
    update transport_requests set status = new_status, pending_status = null, pending_at = null where id = req returning * into r;
  else
    raise exception 'forbidden';
  end if;
  return r;
end $$;

-- Patron : confirme ou refuse le statut proposé par le chauffeur.
create or replace function public.confirm_request_status(req uuid, ok boolean) returns public.transport_requests
language plpgsql security definer set search_path = public as $$
declare r transport_requests; st text; lbl_fr text; lbl_ar text;
begin
  select * into r from transport_requests where id = req for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.patron_id is distinct from auth.uid() and not is_admin() then raise exception 'forbidden'; end if;
  if r.pending_status is null then raise exception 'nothing_to_confirm'; end if;
  st := r.pending_status;
  lbl_fr := case st when 'en_route' then 'en route' else 'livrée' end;
  lbl_ar := case st when 'en_route' then 'في الطريق' else 'تم التوصيل' end;
  if ok then
    update transport_requests set status = st, pending_status = null, pending_at = null where id = req returning * into r;
    perform notify_user(r.driver_id, 'status_confirmed', r.id,
      'Statut confirmé', 'Le patron a confirmé : ' || lbl_fr || ' (' || r.from_label || ' → ' || r.to_label || ').',
      'تم التأكيد', 'الباترون أكّد: ' || lbl_ar || ' (' || r.from_label || ' ← ' || r.to_label || ').');
  else
    update transport_requests set pending_status = null, pending_at = null where id = req returning * into r;
    perform notify_user(r.driver_id, 'status_refused', r.id,
      'Statut refusé', 'Le patron a refusé : ' || lbl_fr || ' (' || r.from_label || ' → ' || r.to_label || '). Appelle-le.',
      'تم الرفض', 'الباترون رفض: ' || lbl_ar || ' (' || r.from_label || ' ← ' || r.to_label || '). اتصل به.');
  end if;
  return r;
end $$;

-- Paiement validé ou refusé : la personne est prévenue.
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
  if approve then
    perform notify_user(p.user_id, 'payment_approved', p.request_id,
      'Paiement validé', case when p.kind = 'subscription' then 'Ton abonnement de 30 jours est actif.' else 'Ta demande est publiée pour les chauffeurs.' end,
      'تم قبول الدفع', case when p.kind = 'subscription' then 'اشتراكك لمدة 30 يوم مفعّل.' else 'طلبك منشور للسواق.' end);
  else
    perform notify_user(p.user_id, 'payment_rejected', p.request_id,
      'Paiement refusé', 'Vérifie la référence et renvoie le paiement.',
      'تم رفض الدفع', 'ثبّت في المرجع وابعث الدفع من جديد.');
  end if;
  return p;
end $$;

-- ---------- Droits ----------
revoke execute on function public.notify_user(uuid, text, uuid, text, text, text, text),
  public.send_push_for_notification() from public, anon, authenticated;
revoke execute on function public.register_push_token(text, text, text), public.unregister_push_token(text),
  public.mark_notifications_read(uuid[]), public.confirm_request_status(uuid, boolean) from public, anon;
grant execute on function public.register_push_token(text, text, text), public.unregister_push_token(text),
  public.mark_notifications_read(uuid[]), public.confirm_request_status(uuid, boolean) to authenticated;
