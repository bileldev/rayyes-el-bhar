-- Notifications du téléphone pour le site ajouté à l'écran d'accueil (iPhone, iOS 16.4 ou plus).
-- L'app Android continue de passer par Expo Push. Pour le site, la base prépare l'envoi (push_jobs)
-- et prévient le Worker du site, qui chiffre le message et l'envoie à Apple, Google ou Mozilla.

-- Clés de chiffrement d'un navigateur ; vides pour l'app Android. token = adresse d'envoi.
alter table public.push_tokens add column if not exists p256dh text;
alter table public.push_tokens add column if not exists auth text;

create or replace function public.register_web_push(endpoint text, p256dh text, auth text, dev text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- La même liste de services existe dans worker/push.js.
  if auth.uid() is null
     or register_web_push.endpoint is null or length(register_web_push.endpoint) > 1000
     or register_web_push.endpoint !~ '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'
     or coalesce(register_web_push.p256dh, '') !~ '^[A-Za-z0-9_-]{86,88}$'
     or coalesce(register_web_push.auth, '') !~ '^[A-Za-z0-9_-]{20,24}$' then
    raise exception 'forbidden';
  end if;
  insert into push_tokens as pt (token, user_id, device_id, platform, p256dh, auth, updated_at)
    values (register_web_push.endpoint, auth.uid(), left(dev, 64), 'web', register_web_push.p256dh, register_web_push.auth, now())
  on conflict (token) do update set user_id = excluded.user_id, device_id = excluded.device_id,
    p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
end $$;
revoke execute on function public.register_web_push(text, text, text, text) from public, anon;
grant execute on function public.register_web_push(text, text, text, text) to authenticated;

-- Un envoi à faire par le Worker. Personne ne peut lire la table : seul le numéro, impossible à deviner,
-- permet de prendre un envoi, une seule fois.
create table if not exists public.push_jobs (
  id uuid primary key default gen_random_uuid(),
  message jsonb not null,
  devices jsonb not null,
  taken_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.push_jobs enable row level security;
revoke all on public.push_jobs from anon, authenticated;

create or replace function public.take_push_job(job uuid) returns jsonb
language sql security definer set search_path = public as $$
  update push_jobs set taken_at = now()
    where id = job and taken_at is null and created_at > now() - interval '1 hour'
    returning jsonb_build_object('message', message, 'devices', devices);
$$;

-- Fin de l'envoi : oublie les appareils de cet envoi qui n'existent plus.
create or replace function public.finish_push_job(job uuid, gone text[] default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  delete from push_jobs where id = job and taken_at is not null returning devices into d;
  if d is null then return; end if;
  delete from push_tokens where token = any (gone) and p256dh is not null
    and token in (select x->>'endpoint' from jsonb_array_elements(d) x);
end $$;
revoke execute on function public.take_push_job(uuid), public.finish_push_job(uuid, text[]) from public;
grant execute on function public.take_push_job(uuid), public.finish_push_job(uuid, text[]) to anon, authenticated;

-- Même fonction que dans 0006, avec les navigateurs en plus.
create or replace function public.send_push_for_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; web jsonb; unread int; link text; job uuid;
begin
  select count(*) into unread from notifications where user_id = new.user_id and read_at is null;
  link := case when new.request_id is not null then '/request/' || new.request_id else '/notifications' end;
  -- Comptes à un seul appareil : seulement l'appareil autorisé.
  select
    jsonb_agg(jsonb_build_object(
      'to', pt.token,
      'title', new.title,
      'body', new.body,
      'sound', 'default',
      'priority', 'high',
      'channelId', 'default',
      'badge', unread,
      'data', jsonb_build_object('notification_id', new.id, 'request_id', new.request_id, 'url', link)))
      filter (where pt.p256dh is null),
    jsonb_agg(jsonb_build_object('endpoint', pt.token, 'p256dh', pt.p256dh, 'auth', pt.auth))
      filter (where pt.p256dh is not null)
    into msgs, web
  from push_tokens pt
  join profiles p on p.id = pt.user_id
  where pt.user_id = new.user_id
    and (not (p.role = any (single_device_roles()))
         or exists (select 1 from device_sessions ds where ds.user_id = pt.user_id and ds.device_id = pt.device_id));
  if msgs is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
  if web is not null then begin
    delete from push_jobs where created_at < now() - interval '1 day';
    insert into push_jobs(message, devices) values (
      jsonb_build_object('title', new.title, 'body', new.body, 'badge', unread,
        'notification_id', new.id, 'request_id', new.request_id, 'url', link), web)
      returning id into job;
    perform net.http_post(
      url := 'https://rayyes-el-bhar.tutorkoda.workers.dev/api/push/send',
      body := jsonb_build_object('job', job),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 15000
    );
  -- Un souci côté site n'annule pas l'envoi à l'app Android.
  exception when others then null;
  end; end if;
  return new;
exception when others then
  -- Un souci d'envoi ne doit jamais bloquer l'action (la notification reste dans l'app).
  return new;
end $$;
revoke execute on function public.send_push_for_notification() from public, anon, authenticated;
