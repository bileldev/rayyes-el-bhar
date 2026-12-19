import { Redirect } from 'expo-router';
import { useSession } from '@/lib/session';

export default function Index() {
  const { userId, profile } = useSession();
  if (!userId) return <Redirect href="/welcome" />;
  if (!profile) return <Redirect href="/onboarding" />;
  if (profile.role === 'admin') return <Redirect href="/admin" />;
  return <Redirect href={profile.role === 'driver' ? '/driver' : '/patron'} />;
}
