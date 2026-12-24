// app/dm/_layout.tsx
// Shared DM-only route gate for every screen under app/dm/*.
//
// dashboard.tsx and encounter.tsx each had their own inline `if (!isDm)
// return <DM access only>` guard, but monsters.tsx, encounter-builder.tsx,
// encounters.tsx, and character/[id].tsx had none at all — since expo-router
// auto-generates a route for every file regardless of how a user normally
// reaches it, those four were reachable directly by URL (a web build, or a
// constructed deep link on native) with zero access control, exposing full
// DM override UI to a non-DM session (audit finding ROUTE-GUARD-1). One
// shared gate here covers every current and future screen in this route
// group instead of repeating the guard per-screen.
import { Stack } from 'expo-router';
import { PageNotice } from '../../src/components/PageNotice';
import { useCampaignStore } from '../../src/store/campaignStore';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';

export default function DmLayout() {
  const isDm = useCampaignStore(s => s.isDm);
  const safeGoBack = useSafeGoBack('/(tabs)');

  if (!isDm) {
    return <PageNotice text="DM access only." onBack={safeGoBack} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
