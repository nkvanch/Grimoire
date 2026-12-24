// src/store/desktopRestore.ts
// The campaigns, prepared fights and house rule profiles of a backup: gathered for one made here, and kept here from one, made on either
// app (engine/desktopBackup.ts says how each is read and why nothing here is replaced). Called by the backup screen, on a restore after
// the characters and homebrew.
import { resolveMonsterById } from '../content/contentResolution';
import {
  type DesktopParts,
  desktopCampaignsIn,
  desktopPartCounts,
  desktopPartsOut,
  desktopPicturesIn,
  desktopRuleProfilesIn,
  fightsToAdd,
  looseFightsIn,
} from '../engine/desktopBackup';
import { newId } from '../engine/ids';
import type { PreparedEncounter } from '../engine/types';
import { campaignPicture } from '../content/recordPictures';
import { loadCampaignPicture, saveCampaignPicture } from '../db/campaignPictureRepo';
import { loadAllCampaigns, saveCampaign } from '../db/campaignRepo';
import { loadCustomRuleProfiles } from '../db/customRuleProfileRepo';
import { loadAllEncounters } from '../db/encounterRepo';
import { useCampaignStore } from './campaignStore';
import { useCustomRuleProfileStore } from './customRuleProfileStore';
import { useDeviceStore } from './deviceStore';
import { useEncounterStore } from './encounterStore';
import { useHomebrewStore } from './homebrewStore';

/** Everything a backup made here holds beside characters and homebrew. Read from the database, not from the lists in memory: one that could
 *  not be read must stop the backup, because a backup without it would pass for a whole one. */
export async function desktopPartsForBackup(): Promise<DesktopParts> {
  const read = <T>(what: string, list: Promise<T>): Promise<T> =>
    list.catch(e => {
      console.error(`[desktopRestore] ${what} for a backup:`, e);
      throw new Error(`Your ${what} could not be read, so no backup was made. Close the app, open it again and try once more.`);
    });
  const [campaigns, fights, profiles] = await Promise.all([
    read('campaigns', loadAllCampaigns()),
    read('prepared fights', loadAllEncounters()),
    read('house rule profiles', loadCustomRuleProfiles()),
  ]);
  const pictures = new Map<string, string>();
  for (const { picture } of campaigns.flatMap(c => c.pages ?? [])) {
    const uri = picture ? await read('pictures', loadCampaignPicture(picture)) : null;
    if (picture && uri) pictures.set(picture, uri);
  }
  const { monsters } = useHomebrewStore.getState();
  return desktopPartsOut(campaigns, fights, profiles, id => resolveMonsterById(id, monsters), pictures);
}

export async function restoreDesktopParts(
  pack: unknown,
): Promise<{ campaigns: number; fights: number; ruleProfiles: number; skipped: string[] }> {
  const counts = desktopPartCounts(pack);
  if (counts.campaigns + counts.fights + counts.ruleProfiles === 0) return { ...counts, skipped: [] }; // a backup from before 2026-12-24
  const profileStore = useCustomRuleProfileStore.getState();
  if (!profileStore.loaded) await profileStore.load(); // the import compares with what is kept, so it must all be read first
  const { profiles, skipped } = desktopRuleProfilesIn(pack);
  let ruleProfiles = 0;
  for (const p of profiles) {
    const before = useCustomRuleProfileStore.getState().profiles.find(x => x.id === p.id);
    // the same one already here is given back as it was, a different one with its id comes in as a copy
    if ((await useCustomRuleProfileStore.getState().importProfile(p)) !== before) ruleProfiles++;
  }

  await useCampaignStore.getState().loadCampaigns();
  await useEncounterStore.getState().loadEncounters();
  // unread, those here could not be told from the backup's, and would be written over
  if (useCampaignStore.getState().unreadable === 'all' || useEncounterStore.getState().unreadable === 'all')
    throw new Error(
      'The campaigns on this device could not be read, so those of the backup were not restored. Close the app and try again.',
    );
  const deviceId = useDeviceStore.getState().session?.deviceId ?? '';
  let fights = 0;
  const keepFights = async (list: PreparedEncounter[]) => {
    for (const f of fightsToAdd(list, useEncounterStore.getState().encounters, () => newId('enc'))) {
      await useEncounterStore.getState().saveEncounterDraft(f);
      fights++;
    }
  };
  const incoming = desktopCampaignsIn(pack, useCampaignStore.getState().campaigns, deviceId, () => newId('camp'));
  const used = new Set(incoming.flatMap(({ campaign }) => (campaign.pages ?? []).map(p => p.picture)));
  for (const { name, dataUri } of desktopPicturesIn(pack))
    if (used.has(name) && campaignPicture(dataUri)) await saveCampaignPicture(name, dataUri);
  for (const c of incoming) {
    if (!c.here) await saveCampaign(c.campaign);
    await keepFights(c.fights);
  }
  await keepFights(looseFightsIn(pack));
  const campaigns = incoming.filter(c => !c.here).length;
  if (campaigns > 0) await useCampaignStore.getState().loadCampaigns();
  return { campaigns, fights, ruleProfiles, skipped };
}
