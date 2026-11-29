// src/store/campaignPackPolicy.ts
// A campaign's package policy is a notice, never a refusal (decision 8 of 2026-11-25, as the desktop does it): held content a campaign
// the character is in does not allow is shown (the sheet's note, the DM dashboard's party card), can still be taken, and when a change
// takes some, that campaign's session log gets the desktop's line. This file keeps this device's installed packs at hand for that, and
// watches the characters for such a change.
import { useMemo } from 'react';
import { create } from 'zustand';
import type { Entity } from '../engine/types';
import type { InstalledPack, PackItemRef } from '../engine/contentRecords';
import {
  campaignRefusal,
  campaignsFor,
  hasPackageRules,
  newlyNotAllowed,
  notAllowedByCampaign,
  tookNotAllowedLine,
  type CampaignNotAllowed,
} from '../engine/campaignCompatibility';
import { resolveRef } from '../engine/packDiagnostics';
import { loadInstalledPacks } from '../db/packRegistryRepo';
import { useCampaignStore } from './campaignStore';
import { useCharacterStore } from './characterStore';
import { useHomebrewStore } from './homebrewStore';

/** This device's installed packs, read again whenever the homebrew library changes (a pack installed or removed). */
export const useInstalledPacks = create<{ packs: InstalledPack[] }>(() => ({ packs: [] }));
const refreshPacks = () =>
  void loadInstalledPacks().then(
    packs => useInstalledPacks.setState({ packs }),
    () => undefined,
  );

/** A record's name as this device knows it (an installed pack's records are homebrew here). */
const nameOf = (type: string, id: string): string | undefined =>
  (resolveRef({ type, id } as PackItemRef, useHomebrewStore.getState()) as { name?: string } | undefined)?.name;

/** For each campaign the character is in, what it holds that the campaign does not allow. */
export function campaignNotAllowed(entity: Entity, packs: readonly InstalledPack[]): CampaignNotAllowed[] {
  return notAllowedByCampaign(entity, useCampaignStore.getState().campaigns, packs, nameOf);
}

/**
 * For a picker (decision 8 of 2026-11-25, as the desktop marks options before they are taken): why an option may not be taken under
 * the package rules of the campaigns the character is in, or null. A notice only: the option can still be taken.
 */
export function useCampaignRefusal(characterId: string | null | undefined): (type: string, id: string) => string | null {
  const campaigns = useCampaignStore(s => s.campaigns);
  const packs = useInstalledPacks(s => s.packs);
  return useMemo(() => {
    const apply = characterId ? campaignsFor(characterId, campaigns) : [];
    return (type: string, id: string) => (apply.length > 0 ? campaignRefusal(type, id, apply, packs) : null);
  }, [characterId, campaigns, packs]);
}

/** A changed character that took content a campaign it is in does not allow: that campaign's session log is told. */
function onCharactersChanged(next: readonly Entity[], prev: readonly Entity[]): void {
  if (next === prev) return;
  const campaigns = useCampaignStore.getState().campaigns.filter(hasPackageRules);
  if (campaigns.length === 0) return;
  const before = new Map(prev.map(e => [e.id, e]));
  const packs = useInstalledPacks.getState().packs;
  for (const after of next) {
    const was = before.get(after.id);
    if (!was || was === after) continue;
    for (const taken of newlyNotAllowed(was, after, campaigns, packs, nameOf)) {
      const now = Date.now();
      const lines = taken.rows.map((r, i) => ({
        id: `log_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        summary: tookNotAllowedLine(after.identity.name || 'Unnamed', r.name),
        date: now,
        kind: 'note', // as the desktop writes the line
      }));
      void useCampaignStore
        .getState()
        .updateCampaign(taken.campaignId, c => ({ ...c, sessionLog: [...lines, ...(c.sessionLog ?? [])] }))
        .catch(() => undefined);
    }
  }
}

refreshPacks();
useHomebrewStore.subscribe(refreshPacks);
useCharacterStore.subscribe((state, prev) => onCharactersChanged(state.characters, prev.characters));
