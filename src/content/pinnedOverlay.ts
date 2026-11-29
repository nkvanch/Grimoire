// src/content/pinnedOverlay.ts
// A pinned character worked out from the versions it was pinned with (MIG-018; the desktop's ContentService::resolveFor): while its numbers
// are computed (recomputeDerived), the definitions its lock keeps that differ from what is installed are laid over the catalog, for that
// The installed catalog is never changed. The lookups that read content by id (the item and spell repositories, the class and species
// lists) ask here first. A kept version that cannot be had is not here: the installed one is used, and the Versions panel says so.
// The store registers how a character's kept versions are found (store/pinningService.ts); nothing is laid over until it has.
import type { Entity } from '../engine/types';

type Kept = ReadonlyMap<string, unknown>;
let resolver: ((entity: Entity) => Kept | null) | null = null;
let active: Kept | null = null;

export function registerPinnedResolver(r: ((entity: Entity) => Kept | null) | null): void {
  resolver = r;
}

/** Runs `run` with this character's kept versions laid over the catalog (none for a character that is not pinned, or pinned to what is
 *  installed), then puts back what was laid over before: a recompute of another character inside it sees only its own. */
export function withPinned<T>(entity: Entity, run: () => T): T {
  const kept = resolver?.(entity) ?? null;
  const before = active;
  active = kept && kept.size > 0 ? kept : null;
  try {
    return run();
  } finally {
    active = before;
  }
}

/** The kept version of a definition ("item", "spell", "class", "race", ...) for the character being computed, or undefined. */
export const pinnedRecord = <T>(type: string, id: string): T | undefined => active?.get(`${type}:${id}`) as T | undefined;

/** A list of definitions with the character's kept versions in place of the installed ones (and any it keeps that are gone added). */
export function withPinnedList<T extends { id: string }>(type: string, list: readonly T[]): readonly T[] {
  if (!active) return list;
  const prefix = `${type}:`;
  const kept = [...active.keys()].filter(k => k.startsWith(prefix));
  if (kept.length === 0) return list;
  const ids = new Set(list.map(d => d.id));
  const gone = kept.map(k => k.slice(prefix.length)).filter(id => !ids.has(id));
  return [...list.map(d => pinnedRecord<T>(type, d.id) ?? d), ...gone.map(id => pinnedRecord<T>(type, id)!)];
}
