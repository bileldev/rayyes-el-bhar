export type Role = 'patron' | 'driver' | 'admin';
export type Lang = 'ar' | 'fr';
/** Catégories proposées aux transporteurs et aux clients. */
export const categories = ['tourisme', 'camionnette', 'poids_lourd', 'semi', 'frigo'] as const;
export type Category = (typeof categories)[number];
// isotherme, pickup et plateau : véhicules enregistrés avant l'ajout des catégories.
export type VehicleType = Category | 'isotherme' | 'pickup' | 'plateau';
export type CargoType = 'fresh_fish' | 'boxes' | 'nets' | 'engine' | 'ice' | 'other';
export type RequestStatus = 'pending_payment' | 'open' | 'accepted' | 'en_route' | 'delivered' | 'cancelled';
export type PaymentMethod = 'd17' | 'flouci' | 'cash';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  phone: string;
  whatsapp?: string | null;
  lang: Lang;
  governorate: string | null;
  avatar_url?: string | null;
  rating_avg: number | null;
  rating_count: number;
  created_at?: string;
}

export interface Vehicle {
  id: string;
  driver_id: string;
  type: VehicleType;
  capacity_kg: number | null;
  plate: string;
  doc_note?: string | null;
  /** Première photo, gardée pour les anciennes versions de l'app. */
  photo_url?: string | null;
  photos?: string[];
  /** Marque et modèle. */
  model?: string | null;
  tax_id?: string | null;
  validated: boolean;
}

export const MAX_VEHICLE_PHOTOS = 6;
export const vehiclePhotos = (v: { photos?: string[] | null; photo_url?: string | null }): string[] =>
  v.photos?.length ? v.photos : v.photo_url ? [v.photo_url] : [];

/** Ce qui a été lu sur une carte grise ; null = pas lu. */
export interface CarteGrise {
  plate: string | null;
  type: Category | null;
  model: string | null;
  capacity_kg: number | null;
  /** Seulement si la carte est au nom d'une société. */
  tax_id: string | null;
}
export type CardSide = 'front' | 'back';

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
  kind: 'subscription' | 'request' | 'availability';
  request_id: string | null;
  availability_id?: string | null;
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

/** Transport général : trajet publié par un transporteur. */
export interface NewAvailability {
  category: Category;
  from_city: string;
  from_area: string | null;
  to_city: string;
  to_area: string | null;
  day: string; // YYYY-MM-DD
  leave_at: string | null; // HH:MM
  notes: string | null;
}

export interface Availability extends NewAvailability {
  id: string;
  driver_id: string;
  status: 'pending_payment' | 'published' | 'cancelled';
  created_at: string;
}

export interface AvailabilityFilters {
  category: Category | null;
  from_city: string | null;
  from_area: string | null;
  to_city: string | null;
  to_area: string | null;
  day: string | null;
  time: string | null;
}

/** Résultat de recherche : le trajet et le contact du transporteur. */
export interface AvailabilityResult extends NewAvailability {
  id: string;
  driver_id: string;
  full_name: string;
  phone: string;
  whatsapp: string | null;
  rating_avg: number | null;
  rating_count: number;
  photo_url: string | null;
  avatar_url: string | null;
  photos: string[];
  model: string | null;
  contacted: boolean;
  my_stars: number | null;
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
  price_availability: number;
  /** Dernier jour gratuit pour tous (YYYY-MM-DD), ou vide. */
  free_until: string;
  trial_days: number;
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
  saveMyProfile(p: Pick<Profile, 'role' | 'full_name' | 'phone' | 'whatsapp' | 'lang' | 'governorate' | 'avatar_url'>): Promise<Profile>;
  getProfile(id: string): Promise<Profile | null>;
  // reference data
  listLocations(): Promise<Location[]>;
  getSettings(): Promise<Settings>;
  // driver
  getMyVehicle(): Promise<Vehicle | null>;
  saveMyVehicle(v: Pick<Vehicle, 'type' | 'capacity_kg' | 'plate' | 'photo_url' | 'photos' | 'model' | 'tax_id'>): Promise<Vehicle>;
  /** Lit une carte grise (photo en data URI) pour remplir la fiche du véhicule. */
  scanCarteGrise(image: string, side: CardSide): Promise<CarteGrise>;
  /** Envoie une photo (véhicule ou profil) et renvoie son adresse. */
  uploadPhoto(uri: string, mime: string): Promise<string>;
  getMySubscription(): Promise<Subscription | null>;
  searchOpenRequests(f: RequestFilters): Promise<TransportRequest[]>;
  listMyTrips(): Promise<TransportRequest[]>;
  acceptRequest(id: string): Promise<void>;
  // transport général, côté transporteur
  listMyAvailabilities(): Promise<Availability[]>;
  /** Publie une disponibilité, ou met à jour celle dont l'id est donné. */
  saveAvailability(a: NewAvailability, id?: string): Promise<Availability>;
  cancelAvailability(id: string): Promise<void>;
  // transport général, côté client
  searchAvailabilities(f: AvailabilityFilters): Promise<AvailabilityResult[]>;
  contactTransporter(availabilityId: string): Promise<void>;
  reviewTransporter(driverId: string, stars: number): Promise<void>;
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
  createPayment(p: { kind: Payment['kind']; request_id?: string | null; availability_id?: string | null; method: PaymentMethod; reference: string }): Promise<void>;
  listMyPayments(): Promise<Payment[]>;
  // notifications
  listNotifications(): Promise<AppNotification[]>;
  unreadCount(): Promise<number>;
  markNotificationsRead(ids?: string[]): Promise<void>;
  /** Appelle cb dès qu'une notification arrive pour l'utilisateur connecté. Renvoie la fonction d'arrêt. */
  watchNotifications(cb: (n: AppNotification) => void): () => void;
  registerPushToken(token: string, platform: string): Promise<void>;
  /** Site installé sur l'écran d'accueil : adresse d'envoi et clés du navigateur. */
  registerWebPush(endpoint: string, p256dh: string, auth: string): Promise<void>;
  unregisterPushToken(token: string): Promise<void>;
  // admin
  adminPendingPayments(): Promise<(Payment & { user: Profile | null })[]>;
  adminReviewPayment(id: string, approve: boolean): Promise<void>;
  adminDrivers(): Promise<AdminDriver[]>;
  adminValidateVehicle(id: string, ok: boolean): Promise<void>;
  /** Prévient les téléphones qu'une mise à jour est prête. Renvoie le nombre de personnes prévenues. */
  adminAnnounceUpdate(): Promise<number>;
  adminStats(): Promise<{ drivers: number; patrons: number; open: number; delivered: number; revenue: number }>;
}
