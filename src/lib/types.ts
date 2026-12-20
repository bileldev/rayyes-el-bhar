export type Role = 'patron' | 'driver' | 'admin';
export type Lang = 'ar' | 'fr';
export type VehicleType = 'frigo' | 'isotherme' | 'pickup' | 'plateau';
export type CargoType = 'fresh_fish' | 'boxes' | 'nets' | 'engine' | 'ice' | 'other';
export type RequestStatus = 'pending_payment' | 'open' | 'accepted' | 'en_route' | 'delivered' | 'cancelled';
export type PaymentMethod = 'd17' | 'flouci' | 'cash';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  phone: string;
  lang: Lang;
  governorate: string | null;
  rating_avg: number | null;
  rating_count: number;
}

export interface Vehicle {
  id: string;
  driver_id: string;
  type: VehicleType;
  capacity_kg: number;
  plate: string;
  doc_note: string | null;
  validated: boolean;
}

export interface Location {
  id: number;
  name_ar: string;
  name_fr: string;
  governorate: string;
  kind: 'port' | 'market' | 'factory' | 'city';
}

export interface TransportRequest {
  id: string;
  patron_id: string;
  cargo_type: CargoType;
  weight_kg: number | null;
  needs_cold: boolean;
  from_label: string;
  to_label: string;
  pickup_at: string;
  proposed_price: number | null;
  notes: string | null;
  status: RequestStatus;
  driver_id: string | null;
  created_at: string;
  /** Statut proposé par le chauffeur, en attente de la confirmation du patron. */
  pending_status?: 'en_route' | 'delivered' | null;
  pending_at?: string | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  kind: string;
  request_id: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  user_id: string;
  kind: 'subscription' | 'request';
  request_id: string | null;
  amount: number;
  method: PaymentMethod;
  reference: string;
  status: PaymentStatus;
  created_at: string;
}

export interface Subscription {
  id: string;
  driver_id: string;
  starts_at: string;
  ends_at: string;
}

export interface NewRequest {
  cargo_type: CargoType;
  weight_kg: number | null;
  needs_cold: boolean;
  from_label: string;
  to_label: string;
  pickup_at: string;
  proposed_price: number | null;
  notes: string | null;
}

export interface RequestFilters {
  from?: string;
  to?: string;
  date?: string; // YYYY-MM-DD
  coldOnly?: boolean;
}

export interface Settings {
  price_subscription: number;
  price_request: number;
  d17_number: string;
  flouci_number: string;
}

export interface AdminDriver {
  profile: Profile;
  vehicle: Vehicle;
}

export interface Api {
  mode: 'supabase' | 'demo';
  // auth
  getUserId(): Promise<string | null>;
  onAuthChange(cb: (uid: string | null) => void): () => void;
  signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Après une connexion : cet appareil devient le seul autorisé (comptes chauffeur). */
  claimDevice(): Promise<void>;
  /** Faux si le compte a été ouvert sur un autre appareil depuis. */
  isCurrentDevice(): Promise<boolean>;
  // profile
  getMyProfile(): Promise<Profile | null>;
  saveMyProfile(p: Pick<Profile, 'role' | 'full_name' | 'phone' | 'lang' | 'governorate'>): Promise<Profile>;
  getProfile(id: string): Promise<Profile | null>;
  // reference data
  listLocations(): Promise<Location[]>;
  getSettings(): Promise<Settings>;
  // driver
  getMyVehicle(): Promise<Vehicle | null>;
  saveMyVehicle(v: Pick<Vehicle, 'type' | 'capacity_kg' | 'plate' | 'doc_note'>): Promise<Vehicle>;
  getMySubscription(): Promise<Subscription | null>;
  searchOpenRequests(f: RequestFilters): Promise<TransportRequest[]>;
  listMyTrips(): Promise<TransportRequest[]>;
  acceptRequest(id: string): Promise<void>;
  // patron
  createRequest(r: NewRequest): Promise<TransportRequest>;
  listMyRequests(): Promise<TransportRequest[]>;
  // shared
  getRequest(id: string): Promise<TransportRequest | null>;
  setRequestStatus(id: string, status: RequestStatus): Promise<void>;
  /** Patron : confirme (ok) ou refuse le statut proposé par le chauffeur. */
  confirmStatus(id: string, ok: boolean): Promise<void>;
  rateTrip(id: string, stars: number, comment?: string): Promise<void>;
  hasRated(id: string): Promise<boolean>;
  // payments
  createPayment(p: { kind: Payment['kind']; request_id?: string | null; method: PaymentMethod; reference: string }): Promise<void>;
  listMyPayments(): Promise<Payment[]>;
  // notifications
  listNotifications(): Promise<AppNotification[]>;
  unreadCount(): Promise<number>;
  markNotificationsRead(ids?: string[]): Promise<void>;
  /** Appelle cb dès qu'une notification arrive pour l'utilisateur connecté. Renvoie la fonction d'arrêt. */
  watchNotifications(cb: (n: AppNotification) => void): () => void;
  registerPushToken(token: string, platform: string): Promise<void>;
  unregisterPushToken(token: string): Promise<void>;
  // admin
  adminPendingPayments(): Promise<(Payment & { user: Profile | null })[]>;
  adminReviewPayment(id: string, approve: boolean): Promise<void>;
  adminDrivers(): Promise<AdminDriver[]>;
  adminValidateVehicle(id: string, ok: boolean): Promise<void>;
  adminStats(): Promise<{ drivers: number; patrons: number; open: number; delivered: number; revenue: number }>;
}
