// Mode démo : toutes les données restent sur l'appareil (aucun serveur).
// Mêmes règles que la base Supabase, pour tester l'app sans compte.
import { storage } from './storage';
import { demoLocations } from './demoLocations';
import { accessUntil, isFreePeriod } from './access';
import { todayISO } from './format';
import type {
  Availability,
  Api, AppNotification, Profile, Vehicle, TransportRequest, Payment, Subscription, Settings,
} from './types';

interface Account { id: string; email: string; password: string }
interface Rating { request_id: string; author_id: string; target_id: string; stars: number }
interface State {
  accounts: Account[];
  session: string | null;
  profiles: Profile[];
  vehicles: Vehicle[];
  requests: TransportRequest[];
  payments: Payment[];
  subscriptions: Subscription[];
  ratings: Rating[];
  notifications?: AppNotification[];
  availabilities?: Availability[];
  contacts?: string[]; // client|transporteur
  reviews?: { author_id: string; driver_id: string; stars: number }[];
}

const KEY = 'rayyes-demo-v2';
const settings: Settings = {
  price_subscription: 18, price_request: 2, price_availability: 2, free_until: '2027-02-28', trial_days: 30, d17_number: '', flouci_number: '',
};
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0;
  return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
});

function seed(): State {
  const now = Date.now();
  const day = 86400000;
  const patron: Profile = {
    id: 'demo-patron', role: 'patron', full_name: 'Hédi Ben Salah', phone: '+216 20 000 001',
    lang: 'ar', governorate: 'Sfax', rating_avg: 4.8, rating_count: 12,
  };
  const admin: Profile = {
    id: 'demo-admin', role: 'admin', full_name: 'Admin', phone: '+216 20 000 000',
    lang: 'fr', governorate: null, rating_avg: null, rating_count: 0,
  };
  const driver: Profile = {
    id: 'demo-driver', role: 'driver', full_name: 'Karim Trabelsi', phone: '+216 20 000 002', whatsapp: '+216 20 000 002',
    lang: 'fr', governorate: 'Sousse', rating_avg: 4.6, rating_count: 9, created_at: new Date(now).toISOString(),
  };
  const avail = (over: Partial<Availability>): Availability => ({
    id: uuid(), driver_id: driver.id, category: 'poids_lourd', from_city: 'Tunis', from_area: 'El Menzah', to_city: 'Sousse', to_area: null,
    day: todayISO(1), leave_at: '08:00', notes: null, status: 'published', created_at: new Date(now).toISOString(), ...over,
  });
  const req = (over: Partial<TransportRequest>): TransportRequest => ({
    id: uuid(), patron_id: patron.id, cargo_type: 'fresh_fish', weight_kg: 500, needs_cold: true,
    from_label: 'Port de Sfax', to_label: 'Marché de gros Bir El Kassaa', pickup_at: new Date(now + day).toISOString(),
    proposed_price: 350, notes: null, status: 'open', driver_id: null, created_at: new Date(now).toISOString(), ...over,
  });
  return {
    accounts: [
      { id: admin.id, email: 'admin@demo.tn', password: 'demo1234' },
      { id: patron.id, email: 'patron@demo.tn', password: 'demo1234' },
      { id: driver.id, email: 'chauffeur@demo.tn', password: 'demo1234' },
    ],
    session: null,
    profiles: [patron, admin, driver],
    vehicles: [{ id: 'demo-vehicle', driver_id: driver.id, type: 'poids_lourd', capacity_kg: 8000, plate: '200 TUN 1234', tax_id: '1234567A', photo_url: null, validated: true }],
    availabilities: [
      avail({}),
      avail({ category: 'frigo', from_city: 'Sfax', from_area: null, to_city: 'Tunis', to_area: 'Bir El Kassaa', leave_at: null, day: todayISO(2), notes: 'Retour à vide, prix à discuter.' }),
    ],
    requests: [
      req({}),
      req({ cargo_type: 'nets', needs_cold: false, weight_kg: 300, from_label: 'Port de Mahdia', to_label: 'Port de Chebba', proposed_price: 120, pickup_at: new Date(now + 2 * day).toISOString() }),
      req({ cargo_type: 'ice', needs_cold: true, weight_kg: 1000, from_label: 'ميناء قليبية', to_label: 'ميناء الهوارية', proposed_price: 90, pickup_at: new Date(now + 3 * day).toISOString() }),
    ],
    payments: [],
    subscriptions: [],
    ratings: [],
  };
}

function pushNotif(s: State, userId: string | null, kind: string, requestId: string | null, title: string, body: string) {
  if (!userId) return;
  (s.notifications ??= []).push({
    id: uuid(), user_id: userId, kind, request_id: requestId, title, body, read_at: null, created_at: new Date().toISOString(),
  });
}

export function createDemoApi(): Api {
  let state: State | null = null;
  const listeners = new Set<(uid: string | null) => void>();

  const load = async (): Promise<State> => {
    if (state) return state;
    const raw = await storage.getItem(KEY);
    state = raw ? (JSON.parse(raw) as State) : seed();
    return state;
  };
  const save = async () => { if (state) await storage.setItem(KEY, JSON.stringify(state)); };
  const me = async () => (await load()).session;
  const requireMe = async () => {
    const id = await me();
    if (!id) throw new Error('not_signed_in');
    return id;
  };
  const profileOf = (s: State, id: string | null) => s.profiles.find((p) => p.id === id) ?? null;
  const isAdmin = (s: State, id: string | null) => profileOf(s, id)?.role === 'admin';
  const lastSub = (s: State, id: string) =>
    [...s.subscriptions].filter((x) => x.driver_id === id).sort((a, b) => b.ends_at.localeCompare(a.ends_at))[0] ?? null;
  const access = (s: State, id: string) => { const p = profileOf(s, id); return !!p && !!accessUntil(settings, p, lastSub(s, id)); };
  const activeSub = (s: State, id: string) =>
    access(s, id) &&
    s.vehicles.some((v) => v.driver_id === id && v.validated);
  const notify = (id: string | null) => listeners.forEach((l) => l(id));

  const api: Api = {
    mode: 'demo',
    getUserId: me,
    onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async signUp(email, password) {
      const s = await load();
      const e = email.trim().toLowerCase();
      if (s.accounts.some((a) => a.email === e)) throw new Error('User already registered');
      if (password.length < 6) throw new Error('Password should be at least 6 characters');
      const id = uuid();
      s.accounts.push({ id, email: e, password });
      s.session = id;
      await save(); notify(id);
      return { needsConfirmation: false };
    },
    async signIn(email, password) {
      const s = await load();
      const a = s.accounts.find((x) => x.email === email.trim().toLowerCase() && x.password === password);
      if (!a) throw new Error('Invalid login credentials');
      s.session = a.id;
      await save(); notify(a.id);
    },
    async signOut() {
      const s = await load(); s.session = null; await save(); notify(null);
    },
    // En démo, tout reste sur cet appareil : il est toujours le bon.
    async claimDevice() {},
    async isCurrentDevice() { return true; },

    async getMyProfile() { const s = await load(); const p = profileOf(s, s.session); return p && { ...p }; },
    async saveMyProfile(p) {
      const s = await load(); const id = await requireMe();
      const existing = profileOf(s, id);
      if (existing) {
        Object.assign(existing, { ...p, role: existing.role });
        await save(); return existing;
      }
      if (p.role === 'admin') throw new Error('forbidden role');
      const prof: Profile = { id, rating_avg: null, rating_count: 0, created_at: new Date().toISOString(), ...p };
      s.profiles.push(prof); await save(); return prof;
    },
    async getProfile(id) {
      const s = await load(); const uid = s.session;
      if (id === uid || isAdmin(s, uid)) return profileOf(s, id);
      const linked = s.requests.some((t) => t.driver_id && (
        (t.patron_id === uid && t.driver_id === id) || (t.driver_id === uid && t.patron_id === id)));
      return linked ? profileOf(s, id) : null;
    },

    async listLocations() { return demoLocations; },
    async getSettings() { return settings; },

    async getMyVehicle() { const s = await load(); const id = await requireMe(); return s.vehicles.find((v) => v.driver_id === id) ?? null; },
    async saveMyVehicle(v) {
      const s = await load(); const id = await requireMe();
      let veh = s.vehicles.find((x) => x.driver_id === id);
      if (veh) Object.assign(veh, v, { validated: false });
      else { veh = { id: uuid(), driver_id: id, validated: false, ...v }; s.vehicles.push(veh); }
      await save(); return veh;
    },
    async scanCarteGrise(_image, side) {
      return side === 'front'
        ? { plate: '185 TUN 4321', type: 'camionnette', model: 'ISUZU NPR', capacity_kg: null, tax_id: '1234567A' }
        : { plate: null, type: null, model: null, capacity_kg: 3850, tax_id: null };
    },
    async uploadPhoto(uri) { return uri; },

    async listMyAvailabilities() {
      const s = await load(); const id = await requireMe();
      return (s.availabilities ?? []).filter((a) => a.driver_id === id && a.status !== 'cancelled').sort((a, b) => b.day.localeCompare(a.day));
    },
    async saveAvailability(n, aid) {
      const s = await load(); const id = await requireMe();
      if (!s.vehicles.some((v) => v.driver_id === id)) throw new Error('vehicle_required');
      if (n.day < todayISO(0)) throw new Error('past_date');
      s.availabilities ??= [];
      let a = s.availabilities.find((x) => x.id === aid && x.driver_id === id);
      if (a) Object.assign(a, n);
      else {
        if (!access(s, id)) throw new Error('subscription_required');
        a = { id: uuid(), driver_id: id, status: isFreePeriod(settings) ? 'published' : 'pending_payment', created_at: new Date().toISOString(), ...n };
        s.availabilities.push(a);
      }
      await save(); return a;
    },
    async cancelAvailability(aid) {
      const s = await load(); const id = await requireMe();
      const a = s.availabilities?.find((x) => x.id === aid && x.driver_id === id);
      if (a) a.status = 'cancelled';
      await save();
    },
    async searchAvailabilities(f) {
      const s = await load(); const id = await requireMe();
      return (s.availabilities ?? [])
        .filter((a) => a.status === 'published' && a.day >= todayISO(0) && activeSub(s, a.driver_id)
          && (!f.category || a.category === f.category) && (!f.from_city || a.from_city === f.from_city) && (!f.to_city || a.to_city === f.to_city)
          && (!f.day || a.day === f.day) && (!f.time || !a.leave_at || a.leave_at >= f.time))
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((a) => {
          const p = profileOf(s, a.driver_id)!;
          return {
            ...a, full_name: p.full_name, phone: p.phone, whatsapp: p.whatsapp ?? null, rating_avg: p.rating_avg, rating_count: p.rating_count,
            photo_url: s.vehicles.find((v) => v.driver_id === a.driver_id)?.photo_url ?? null,
            avatar_url: p.avatar_url ?? null,
            photos: s.vehicles.find((v) => v.driver_id === a.driver_id)?.photos ?? [],
            model: s.vehicles.find((v) => v.driver_id === a.driver_id)?.model ?? null,
            contacted: !!s.contacts?.includes(`${id}|${a.driver_id}`),
            my_stars: s.reviews?.find((r) => r.author_id === id && r.driver_id === a.driver_id)?.stars ?? null,
          };
        });
    },
    async contactTransporter(aid) {
      const s = await load(); const id = await requireMe();
      const a = s.availabilities?.find((x) => x.id === aid);
      if (a) (s.contacts ??= []).push(`${id}|${a.driver_id}`);
      await save();
    },
    async reviewTransporter(driverId, stars) {
      const s = await load(); const id = await requireMe();
      if (!s.contacts?.includes(`${id}|${driverId}`)) throw new Error('contact_first');
      s.reviews = [...(s.reviews ?? []).filter((r) => r.author_id !== id || r.driver_id !== driverId), { author_id: id, driver_id: driverId, stars }];
      await save();
    },

    async getMySubscription() {
      const s = await load(); const id = await requireMe();
      return lastSub(s, id);
    },
    async searchOpenRequests(f) {
      const s = await load(); const id = await requireMe();
      if (!activeSub(s, id) && !isAdmin(s, id)) return [];
      const has = (v: string, q?: string) => !q || v.toLowerCase().includes(q.toLowerCase());
      return s.requests
        .filter((r) => r.status === 'open' && has(r.from_label, f.from) && has(r.to_label, f.to)
          && (!f.coldOnly || r.needs_cold) && (!f.date || r.pickup_at.slice(0, 10) === f.date))
        .sort((a, b) => a.pickup_at.localeCompare(b.pickup_at));
    },
    async listMyTrips() {
      const s = await load(); const id = await requireMe();
      return s.requests.filter((r) => r.driver_id === id).sort((a, b) => b.pickup_at.localeCompare(a.pickup_at));
    },
    async acceptRequest(rid) {
      const s = await load(); const id = await requireMe();
      if (!activeSub(s, id)) throw new Error('subscription_required');
      const r = s.requests.find((x) => x.id === rid);
      if (!r || r.status !== 'open') throw new Error('already_taken');
      r.status = 'accepted'; r.driver_id = id;
      pushNotif(s, r.patron_id, 'accepted', r.id, 'Course acceptée', `${profileOf(s, id)?.full_name ?? ''} · ${r.from_label} → ${r.to_label}`);
      await save();
    },

    async createRequest(n) {
      const s = await load(); const id = await requireMe();
      if (profileOf(s, id)?.role !== 'patron') throw new Error('forbidden');
      const r: TransportRequest = { id: uuid(), patron_id: id, status: isFreePeriod(settings) ? 'open' : 'pending_payment', driver_id: null, created_at: new Date().toISOString(), ...n };
      s.requests.push(r); await save(); return r;
    },
    async listMyRequests() {
      const s = await load(); const id = await requireMe();
      return s.requests.filter((r) => r.patron_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async getRequest(rid) {
      const s = await load(); const id = s.session;
      const r = s.requests.find((x) => x.id === rid) ?? null;
      if (!r || !id) return null;
      if (r.patron_id === id || r.driver_id === id || isAdmin(s, id) || (r.status === 'open' && activeSub(s, id))) return r;
      return null;
    },
    async setRequestStatus(rid, st) {
      const s = await load(); const id = await requireMe();
      const r = s.requests.find((x) => x.id === rid);
      if (!r) throw new Error('not_found');
      const ok =
        (r.driver_id === id && ((st === 'en_route' && r.status === 'accepted') || (st === 'delivered' && ['accepted', 'en_route'].includes(r.status)))) ||
        (r.patron_id === id && st === 'cancelled' && ['pending_payment', 'open'].includes(r.status)) ||
        isAdmin(s, id);
      if (!ok) throw new Error('forbidden');
      if (r.driver_id === id && (st === 'en_route' || st === 'delivered') && !isAdmin(s, id)) {
        // Le chauffeur propose, le patron confirme.
        if (r.pending_status === st) return;
        r.pending_status = st; r.pending_at = new Date().toISOString();
        const name = profileOf(s, id)?.full_name ?? '';
        pushNotif(s, r.patron_id, `confirm_${st}`, r.id,
          st === 'en_route' ? 'À confirmer : chauffeur en route' : 'À confirmer : marchandise livrée',
          `${name} · ${r.from_label} → ${r.to_label}`);
      } else {
        r.status = st; r.pending_status = null; r.pending_at = null;
      }
      await save();
    },
    async confirmStatus(rid, okay) {
      const s = await load(); const id = await requireMe();
      const r = s.requests.find((x) => x.id === rid);
      if (!r) throw new Error('not_found');
      if (r.patron_id !== id && !isAdmin(s, id)) throw new Error('forbidden');
      if (!r.pending_status) throw new Error('nothing_to_confirm');
      const st = r.pending_status;
      if (okay) r.status = st;
      r.pending_status = null; r.pending_at = null;
      pushNotif(s, r.driver_id, okay ? 'status_confirmed' : 'status_refused', r.id,
        okay ? 'Statut confirmé' : 'Statut refusé', `${r.from_label} → ${r.to_label}`);
      await save();
    },
    async listNotifications() {
      const s = await load(); const id = await requireMe();
      return (s.notifications ?? []).filter((n) => n.user_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    async unreadCount() {
      const s = await load();
      return (s.notifications ?? []).filter((n) => n.user_id === s.session && !n.read_at).length;
    },
    async markNotificationsRead(ids) {
      const s = await load();
      for (const n of s.notifications ?? []) {
        if (n.user_id === s.session && !n.read_at && (!ids || !ids.length || ids.includes(n.id))) n.read_at = new Date().toISOString();
      }
      await save();
    },
    watchNotifications() { return () => {}; },
    async registerPushToken() {},
    async registerWebPush() {},
    async unregisterPushToken() {},
    async rateTrip(rid, stars) {
      const s = await load(); const id = await requireMe();
      const r = s.requests.find((x) => x.id === rid);
      if (!r || r.status !== 'delivered') throw new Error('not_delivered');
      const target = id === r.patron_id ? r.driver_id : id === r.driver_id ? r.patron_id : null;
      if (!target) throw new Error('forbidden');
      if (s.ratings.some((x) => x.request_id === rid && x.author_id === id)) throw new Error('already_rated');
      s.ratings.push({ request_id: rid, author_id: id, target_id: target, stars });
      const mine = s.ratings.filter((x) => x.target_id === target);
      const p = profileOf(s, target);
      if (p) { p.rating_count = mine.length; p.rating_avg = Math.round((mine.reduce((a, b) => a + b.stars, 0) / mine.length) * 100) / 100; }
      await save();
    },
    async hasRated(rid) { const s = await load(); return s.ratings.some((x) => x.request_id === rid && x.author_id === s.session); },

    async createPayment(p) {
      const s = await load(); const id = await requireMe();
      s.payments.push({
        id: uuid(), user_id: id, kind: p.kind, request_id: p.request_id ?? null, availability_id: p.availability_id ?? null,
        amount: p.kind === 'subscription' ? settings.price_subscription : p.kind === 'availability' ? settings.price_availability : settings.price_request,
        method: p.method, reference: p.reference, status: 'pending', created_at: new Date().toISOString(),
      });
      await save();
    },
    async listMyPayments() {
      const s = await load(); const id = await requireMe();
      return s.payments.filter((p) => p.user_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async adminPendingPayments() {
      const s = await load();
      if (!isAdmin(s, s.session)) throw new Error('forbidden');
      return s.payments.filter((p) => p.status === 'pending').map((p) => ({ ...p, user: profileOf(s, p.user_id) }));
    },
    async adminReviewPayment(pid, approve) {
      const s = await load();
      if (!isAdmin(s, s.session)) throw new Error('forbidden');
      const p = s.payments.find((x) => x.id === pid);
      if (!p || p.status !== 'pending') throw new Error('not_pending');
      p.status = approve ? 'approved' : 'rejected';
      if (approve && p.kind === 'subscription') {
        const last = s.subscriptions.filter((x) => x.driver_id === p.user_id).map((x) => new Date(x.ends_at).getTime());
        const start = Math.max(Date.now(), ...last);
        s.subscriptions.push({ id: uuid(), driver_id: p.user_id, starts_at: new Date(start).toISOString(), ends_at: new Date(start + 30 * 86400000).toISOString() });
      } else if (approve && p.kind === 'availability') {
        const a = s.availabilities?.find((x) => x.id === p.availability_id);
        if (a && a.status === 'pending_payment') a.status = 'published';
      } else if (approve && p.request_id) {
        const r = s.requests.find((x) => x.id === p.request_id);
        if (r && r.status === 'pending_payment') r.status = 'open';
      }
      await save();
    },
    async adminDrivers() {
      const s = await load();
      if (!isAdmin(s, s.session)) throw new Error('forbidden');
      return s.vehicles.map((v) => ({ vehicle: v, profile: profileOf(s, v.driver_id)! })).filter((d) => d.profile);
    },
    async adminValidateVehicle(vid, ok) {
      const s = await load();
      if (!isAdmin(s, s.session)) throw new Error('forbidden');
      const v = s.vehicles.find((x) => x.id === vid); if (v) v.validated = ok; await save();
    },
    async adminAnnounceUpdate() { return 0; },
    async adminStats() {
      const s = await load();
      return {
        drivers: s.profiles.filter((p) => p.role === 'driver').length,
        patrons: s.profiles.filter((p) => p.role === 'patron').length,
        open: s.requests.filter((r) => r.status === 'open').length,
        delivered: s.requests.filter((r) => r.status === 'delivered').length,
        revenue: s.payments.filter((p) => p.status === 'approved').reduce((a, b) => a + b.amount, 0),
      };
    },
  };
  return api;
}
