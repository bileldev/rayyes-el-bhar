-- Les fonctions de trigger ne sont jamais appelées directement.
revoke execute on function public.guard_profile(), public.guard_request(), public.guard_vehicle()
  from public, anon, authenticated;
-- Les helpers servent aux règles d'accès : seulement pour les utilisateurs connectés.
revoke execute on function public.is_admin(), public.has_active_subscription(uuid) from public, anon;
grant execute on function public.is_admin(), public.has_active_subscription(uuid) to authenticated;
