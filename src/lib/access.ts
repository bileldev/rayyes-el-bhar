import type { Profile, Settings, Subscription } from './types';

// Mêmes règles que is_free_period() et has_paid_access() dans la base.
const tunisToday = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10); // UTC+1 toute l'année

export const isFreePeriod = (s: Settings) => !!s.free_until && tunisToday() <= s.free_until;

/** Fin de l'accès du transporteur, ou null s'il doit payer. */
export function accessUntil(s: Settings, profile: Profile, sub: Subscription | null): { until: string; free: boolean } | null {
  const ends: { until: string; free: boolean }[] = [];
  if (s.free_until) ends.push({ until: `${s.free_until}T22:59:59Z`, free: true });
  if (profile.created_at) {
    ends.push({ until: new Date(new Date(profile.created_at).getTime() + s.trial_days * 86400000).toISOString(), free: true });
  }
  if (sub) ends.push({ until: sub.ends_at, free: false });
  const best = ends.sort((a, b) => new Date(b.until).getTime() - new Date(a.until).getTime())[0];
  return best && new Date(best.until).getTime() > Date.now() ? best : null;
}
