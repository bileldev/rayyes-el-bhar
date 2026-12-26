-- Bouton « Mettre à jour » sur la notification du téléphone (app Android et navigateurs qui l'acceptent).
-- Même fonction que dans 0010, avec la catégorie de la notification en plus.
create or replace function public.send_push_for_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; web jsonb; unread int; link text; job uuid; button jsonb;
begin
  select count(*) into unread from notifications where user_id = new.user_id and read_at is null;
  link := case when new.request_id is not null then '/request/' || new.request_id else '/notifications' end;
  -- Android affiche les boutons de la catégorie « app_update », enregistrée par l'app (src/lib/push.ts).
  button := case when new.kind = 'app_update' then '{"categoryId": "app_update"}'::jsonb else '{}'::jsonb end;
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
      'data', jsonb_build_object('notification_id', new.id, 'request_id', new.request_id, 'url', link)) || button)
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
      jsonb_build_object('title', new.title, 'body', new.body, 'badge', unread, 'kind', new.kind,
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
