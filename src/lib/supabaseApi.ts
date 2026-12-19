import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { storage } from './storage';
import type {
  Api, Profile, Vehicle, Location, TransportRequest, Payment, Subscription, Settings, AdminDriver,
} from './types';

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function createSupabaseApi(url: string, key: string): Api {
  const sb: SupabaseClient = createClient(url, key, {
    auth: { storage: storage as any, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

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
    },
    async signOut() {
      await sb.auth.signOut();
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
        price_subscription: Number(m.price_subscription ?? 10),
        price_request: Number(m.price_request ?? 10),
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
    async getMySubscription() {
      const id = await requireUid();
      return check(
        await sb.from('subscriptions').select('*').eq('driver_id', id).order('ends_at', { ascending: false }).limit(1).maybeSingle(),
      ) as Subscription | null;
    },
    async searchOpenRequests(f) {
      let q = sb.from('transport_requests').select('*').eq('status', 'open').order('pickup_at');
      if (f.from) q = q.ilike('from_label', `%${f.from}%`);
      if (f.to) q = q.ilike('to_label', `%${f.to}%`);
      if (f.coldOnly) q = q.eq('needs_cold', true);
      if (f.date) {
        const start = new Date(f.date + 'T00:00:00');
        const end = new Date(start.getTime() + 86400000);
        q = q.gte('pickup_at', start.toISOString()).lt('pickup_at', end.toISOString());
      }
      return check(await q) as TransportRequest[];
    },
    async listMyTrips() {
      const id = await requireUid();
      return check(
        await sb.from('transport_requests').select('*').eq('driver_id', id).order('pickup_at', { ascending: false }),
      ) as TransportRequest[];
    },
    async acceptRequest(id) {
      check(await sb.rpc('accept_request', { req: id }));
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
      return check(await sb.from('transport_requests').select('*').eq('id', id).maybeSingle()) as TransportRequest | null;
    },
    async setRequestStatus(id, status) {
      check(await sb.rpc('set_request_status', { req: id, new_status: status }));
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
      const amount = p.kind === 'subscription' ? s.price_subscription : s.price_request;
      check(await sb.from('payments').insert({ user_id: id, amount, ...p }));
    },
    async listMyPayments() {
      const id = await requireUid();
      return check(
        await sb.from('payments').select('*').eq('user_id', id).order('created_at', { ascending: false }),
      ) as Payment[];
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
