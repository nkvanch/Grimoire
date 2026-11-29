// The first-party content packs installed right now, and who to tell when that changes. Content reads it (rules reference,
// required packs, the official source); only the pack service (src/packs/officialPackService.ts) writes it, after a pack is
// verified and saved.
import type { InstalledPack } from './provider/contentProvider';

let installed: InstalledPack[] = [];
let listeners: (() => void)[] = [];

export const installedOfficialPacks = (): readonly InstalledPack[] => installed;

/** Calls back whenever the installed packs change (install, update, remove, boot). Returns the unsubscribe. */
export function onOfficialPacksChanged(fn: () => void): () => void {
  listeners = [...listeners, fn];
  return () => {
    listeners = listeners.filter(l => l !== fn);
  };
}

/** For the pack service only: the new installed list, then every listener is told. */
export function setInstalledOfficialPacks(packs: InstalledPack[]): void {
  installed = packs;
  listeners.forEach(l => l());
}

/** Test seam: forget the list and the listeners. */
export function resetInstalledPacks(): void {
  installed = [];
  listeners = [];
}
