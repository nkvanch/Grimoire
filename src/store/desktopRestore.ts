// src/store/desktopRestore.ts
// Restores a desktop backup's campaigns (with their saved fights) and rule profiles here (engine/desktopBackup.ts says how each is read
// and why nothing here is replaced). Called by the backup screen after the characters and homebrew.
import { desktopCampaignsIn, desktopPartCounts, desktopRuleProfilesIn } from '../engine/desktopBackup';
import { newId } from '../engine/ids';
import { saveCampaign } from '../db/campaignRepo';
import { useCampaignStore } from './campaignStore';
import { useCustomRuleProfileStore } from './customRuleProfileStore';
import { useDeviceStore } from './deviceStore';
import { useEncounterStore } from './encounterStore';

export async function restoreDesktopParts(pack: unknown): Promise<{ campaigns: number; ruleProfiles: number; skipped: string[] }> {
  const counts = desktopPartCounts(pack);
  if (counts.campaigns + counts.ruleProfiles === 0) return { campaigns: 0, ruleProfiles: 0, skipped: [] }; // a phone backup
  const profileStore = useCustomRuleProfileStore.getState();
  if (!profileStore.loaded) await profileStore.load(); // the import compares with what is kept, so it must all be read first
  const { profiles, skipped } = desktopRuleProfilesIn(pack);
  let ruleProfiles = 0;
  for (const p of profiles) {
    const before = useCustomRuleProfileStore.getState().profiles.find(x => x.id === p.id);
    // the same one already here is given back as it was, a different one with its id comes in as a copy
    if ((await useCustomRuleProfileStore.getState().importProfile(p)) !== before) ruleProfiles++;
  }

  const campaignStore = useCampaignStore.getState();
  await campaignStore.loadCampaigns();
  const deviceId = useDeviceStore.getState().session?.deviceId ?? '';
  const incoming = desktopCampaignsIn(pack, useCampaignStore.getState().campaigns, deviceId, () => newId('camp'));
  for (const { campaign, fights } of incoming) {
    await saveCampaign(campaign);
    // fresh fight ids, as a received prep's: a backup's never takes the place of a fight already here
    for (const f of fights) await useEncounterStore.getState().saveEncounterDraft({ ...f, id: newId('enc') });
  }
  if (incoming.length > 0) await useCampaignStore.getState().loadCampaigns();
  return { campaigns: incoming.length, ruleProfiles, skipped };
}
