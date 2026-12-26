-- L'admin prévient les téléphones qu'une nouvelle version de l'app est prête.
-- Seulement les personnes qui ont l'app installée avec les notifications activées.
create or replace function public.announce_update() returns int
language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  if not coalesce(is_admin(), false) then raise exception 'forbidden'; end if;
  -- Évite un double envoi si le bouton est touché deux fois.
  if exists (select 1 from notifications where kind = 'app_update' and created_at > now() - interval '10 minutes') then
    raise exception 'update_too_soon';
  end if;
  for u in select distinct user_id from push_tokens where user_id is not null loop
    perform notify_user(u, 'app_update', null,
      'Nouvelle version disponible', 'Ouvre Rayyes Ettrik puis touche « Mettre à jour ».',
      'نسخة جديدة متوفّرة', 'حلّ رَيِّس الطريق واضغط على «حدّث».');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.announce_update() from public, anon;
grant execute on function public.announce_update() to authenticated;
