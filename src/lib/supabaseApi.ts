import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { storage } from './storage';
import { apiUrl } from './site';
import { deviceLabel, getDeviceId } from './device';
import type {
  Api, AppNotification, Profile, Vehicle, Location, TransportRequest, Payment, Subscription, Settings, AdminDriver,
  Availability, AvailabilityResult, CarteGrise,
} from './types';

// Doit rester identique à public.single_device_roles() dans la base.
export const SINGLE_DEVICE_ROLES = ['driver'];

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function createSupabaseApi(url: string, key: string): Api {
  const sb: SupabaseClient = createClient(url, key, {
    auth: { storage: storage as any, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  // Enregistrement de l'appareil en cours après une connexion : les vérifications l'attendent.
  let claiming: Promise<void> | null = null;

  const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? null;
  const requireUid = async () => {
    const id = await uid();
    if (!id) throw new Error('not_signed_in');
    return id;
  };

  return {
    mode: 'supabase',
    getUserId: uid,
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(s?.user.id ?? null));
      return () => data.subscription.unsubscribe();
    },
    async signUp(email, password) {
      const res = await sb.auth.signUp({ email, password });
      if (res.error) throw new Error(res.error.message);
      return { needsConfirmation: !res.data.session };
    },
    async signIn(email, password) {
      const res = await sb.auth.signInWithPassword({ email, password });
      if (res.error) throw new Error(res.error.message);
      claiming = this.claimDevice();
      await claiming;
    },
    async signOut() {
      await sb.auth.signOut({ scope: 'local' });
    },
    async claimDevice() {
      const me = await uid();
      if (!me) return;
      const prof = check(await sb.from('profiles').select('role').eq('id', me).maybeSingle()) as { role: string } | null;
      if (!prof) return; // pas encore de profil : on réservera l'appareil après l'inscription
      check(await sb.rpc('claim_device', { dev: await getDeviceId(), label: deviceLabel() }));
      // Comptes à un seul appareil : on coupe aussi les sessions ouvertes ailleurs.
      if (SINGLE_DEVICE_ROLES.includes(prof.role)) await sb.auth.signOut({ scope: 'others' }).catch(() => {});
    },
    async isCurrentDevice() {
      if (claiming) await claiming.catch(() => {});
      if (!(await uid())) return true;
      const res = await sb.rpc('is_current_device', { dev: await getDeviceId() });
      if (res.error) return true; // hors ligne : on ne déconnecte pas pour rien
      return res.data !== false;
    },

    async getMyProfile() {
      const id = await uid();
      if (!id) return null;
      return check(await sb.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile | null;
    },
    async saveMyProfile(p) {
      const id = await requireUid();
      return check(await sb.from('profiles').upsert({ id, ...p }).select().single()) as Profile;
    },
    async getProfile(id) {
      return check(await sb.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile | null;
    },

    async listLocations() {
      return check(await sb.from('locations').select('*').order('id')) as Location[];
    },
    async getSettings() {
      const rows = check(await sb.from('settings').select('*')) as { key: string; value: string }[];
      const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      return {
        price_subscription: Number(m.price_subscription ?? 18),
        price_request: Number(m.price_request ?? 2),
        price_availability: Number(m.price_availability ?? 2),
        free_until: m.free_until ?? '',
        trial_days: Number(m.trial_days ?? 0),
        d17_number: m.d17_number ?? '',
        flouci_number: m.flouci_number ?? '',
      } as Settings;
    },

    async getMyVehicle() {
      const id = await requireUid();
      return check(await sb.from('vehicles').select('*').eq('driver_id', id).maybeSingle()) as Vehicle | null;
    },
    async saveMyVehicle(v) {
      const id = await requireUid();
      return check(
        await sb.from('vehicles').upsert({ driver_id: id, ...v }, { onConflict: 'driver_id' }).select().single(),
      ) as Vehicle;
    },
    async scanCarteGrise(image, side) {
      const token = (await sb.auth.getSession()).data.session?.access_token;
      if (!token) throw new Error('not_signed_in');
      const res = await fetch(apiUrl(`/api/carte-grise?side=${side}`), {
        method: 'POST', body: image, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) throw new Error(body?.error ?? 'scan_failed');
      return body as CarteGrise;
    },
    async uploadPhoto(uri, mime) {
      const id = await requireUid();
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      const path = `${id}/${Date.now()}.${ext}`;
      const body = await (await fetch(uri)).arrayBuffer();
      check(await sb.storage.from('vehicle-photos').upload(path, body, { contentType: mime }));
      return sb.storage.from('vehicle-photos').getPublicUrl(path).data.publicUrl;
    },

    async listMyAvailabilities() {
      const id = await requireUid();
      return check(
        await sb.from('availabilities').select('*').eq('driver_id', id).neq('status', 'cancelled').order('day', { ascending: false }).limit(100),
      ) as Availability[];
    },
    async saveAvailability(a, id) {
      return check(await sb.rpc('save_availability', {
        dev: await getDeviceId(), avail: id ?? null, p_category: a.category,
        p_from_city: a.from_city, p_from_area: a.from_area, p_to_city: a.to_city, p_to_area: a.to_area,
        p_day: a.day, p_leave_at: a.leave_at, p_notes: a.notes,
      })) as Availability;
    },
    async cancelAvailability(id) {
      check(await sb.rpc('cancel_availability', { dev: await getDeviceId(), avail: id }));
    },
    async searchAvailabilities(f) {
      return check(await sb.rpc('search_transporters', {
        p_category: f.category, p_from_city: f.from_city, p_from_area: f.from_area,
        p_to_city: f.to_city, p_to_area: f.to_area, p_day: f.day, p_time: f.time,
      })) as AvailabilityResult[];
    },
    async contactTransporter(id) {
      check(await sb.rpc('contact_transporter', { avail: id }));
    },
    async reviewTransporter(driverId, stars) {
      check(await sb.rpc('review_transporter', { driver: driverId, p_stars: stars }));
    },

    async getMySubscription() {
      const id = await requireUid();
      return check(
        await sb.from('subscriptions').select('*').eq('driver_id', id).order('ends_at', { ascending: false }).limit(1).maybeSingle(),
      ) as Subscription | null;
    },
    async searchOpenRequests(f) {
      return check(await sb.rpc('driver_search', {
        dev: await getDeviceId(),
        p_from: f.from ?? null,
        p_to: f.to ?? null,
        p_day: f.date ?? null,
        p_cold: !!f.coldOnly,
      })) as TransportRequest[];
    },
    async listMyTrips() {
      const id = await requireUid();
      return check(
        await sb.from('transport_requests').select('*').eq('driver_id', id).order('pickup_at', { ascending: false }),
      ) as TransportRequest[];
    },
    async acceptRequest(id) {
      check(await sb.rpc('accept_request', { req: id, dev: await getDeviceId() }));
    },

    async createRequest(r) {
      const id = await requireUid();
      return check(await sb.from('transport_requests').insert({ ...r, patron_id: id }).select().single()) as TransportRequest;
    },
    async listMyRequests() {
      const id = await requireUid();
      return check(
        await sb.from('transport_requests').select('*').eq('patron_id', id).order('created_at', { ascending: false }),
      ) as TransportRequest[];
    },

    async getRequest(id) {
      const own = check(await sb.from('transport_requests').select('*').eq('id', id).maybeSingle()) as TransportRequest | null;
      if (own) return own;
      // Demande ouverte vue par un chauffeur abonné (vérifie l'appareil).
      const res = await sb.rpc('driver_open_request', { dev: await getDeviceId(), req: id });
      if (res.error) return null;
      return ((res.data as TransportRequest[]) ?? [])[0] ?? null;
    },
    async setRequestStatus(id, status) {
      check(await sb.rpc('set_request_status', { req: id, new_status: status, dev: await getDeviceId() }));
    },
    async confirmStatus(id, ok) {
      check(await sb.rpc('confirm_request_status', { req: id, ok }));
    },
    async rateTrip(id, stars, comment) {
      check(await sb.rpc('rate_trip', { req: id, stars, comment: comment ?? null }));
    },
    async hasRated(id) {
      const me = await requireUid();
      const rows = check(await sb.from('ratings').select('id').eq('request_id', id).eq('author_id', me)) as unknown[];
      return rows.length > 0;
    },

    async createPayment(p) {
      const id = await requireUid();
      const s = await this.getSettings();
      const amount = p.kind === 'subscription' ? s.price_subscription : p.kind === 'availability' ? s.price_availability : s.price_request;
      check(await sb.from('payments').insert({ user_id: id, amount, ...p }));
    },
    async listMyPayments() {
      const id = await requireUid();
      return check(
        await sb.from('payments').select('*').eq('user_id', id).order('created_at', { ascending: false }),
      ) as Payment[];
    },

    async listNotifications() {
      const me = await requireUid();
      return check(
        await sb.from('notifications').select('*').eq('user_id', me).order('created_at', { ascending: false }).limit(100),
      ) as AppNotification[];
    },
    async unreadCount() {
      const me = await uid();
      if (!me) return 0;
      const r = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', me).is('read_at', null);
      if (r.error) throw new Error(r.error.message);
      return r.count ?? 0;
    },
    async markNotificationsRead(ids) {
      check(await sb.rpc('mark_notifications_read', { ids: ids && ids.length ? ids : null }));
    },
    watchNotifications(cb) {
      let channel: ReturnType<SupabaseClient['channel']> | null = null;
      let stopped = false;
      (async () => {
        const me = await uid();
        if (!me || stopped) return;
        channel = sb
          .channel(`notifications:${me}`)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` },
            (payload) => cb(payload.new as AppNotification))
          .subscribe();
      })();
      return () => { stopped = true; if (channel) sb.removeChannel(channel); };
    },
    async registerPushToken(token, platform) {
      check(await sb.rpc('register_push_token', { tok: token, plat: platform, dev: await getDeviceId() }));
    },
    async registerWebPush(endpoint, p256dh, auth) {
      check(await sb.rpc('register_web_push', { endpoint, p256dh, auth, dev: await getDeviceId() }));
    },
    async unregisterPushToken(token) {
      check(await sb.rpc('unregister_push_token', { tok: token }));
    },

    async adminPendingPayments() {
      const pays = check(
        await sb.from('payments').select('*').eq('status', 'pending').order('created_at'),
      ) as Payment[];
      const ids = [...new Set(pays.map((p) => p.user_id))];
      const users = ids.length
        ? (check(await sb.from('profiles').select('*').in('id', ids)) as Profile[])
        : [];
      return pays.map((p) => ({ ...p, user: users.find((u) => u.id === p.user_id) ?? null }));
    },
    async adminReviewPayment(id, approve) {
      check(await sb.rpc('review_payment', { pay: id, approve }));
    },
    async adminDrivers() {
      const vehicles = check(await sb.from('vehicles').select('*').order('created_at')) as Vehicle[];
      const ids = vehicles.map((v) => v.driver_id);
      const users = ids.length
        ? (check(await sb.from('profiles').select('*').in('id', ids)) as Profile[])
        : [];
      return vehicles
        .map((v) => ({ vehicle: v, profile: users.find((u) => u.id === v.driver_id)! }))
        .filter((d) => d.profile) as AdminDriver[];
    },
    async adminValidateVehicle(id, ok) {
      check(await sb.rpc('validate_vehicle', { veh: id, ok }));
    },
    async adminAnnounceUpdate() {
      return check(await sb.rpc('announce_update')) as number;
    },
    async adminStats() {
      const count = async (table: string, col: string, val: string) => {
        const r = await sb.from(table).select('*', { count: 'exact', head: true }).eq(col, val);
        if (r.error) throw new Error(r.error.message);
        return r.count ?? 0;
      };
      const approved = check(await sb.from('payments').select('amount').eq('status', 'approved')) as { amount: number }[];
      return {
        drivers: await count('profiles', 'role', 'driver'),
        patrons: await count('profiles', 'role', 'patron'),
        open: await count('transport_requests', 'status', 'open'),
        delivered: await count('transport_requests', 'status', 'delivered'),
        revenue: approved.reduce((s, p) => s + Number(p.amount), 0),
      };
    },
  };
}
