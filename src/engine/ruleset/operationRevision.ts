// Whether a rule that a revision of an operation brought in applies to a character. What a character was resolved with is not changed under it
// (LIFE-004): a character pinned to an earlier revision keeps the earlier rule until it is upgraded; an unpinned one is at the current revision.
// Reads only the lock's operations, so the damage and rest code can ask without importing the rest of the pinning.
import { lockFromJson } from '../pinning/lock';
import type { Entity } from '../types';

export function ruleApplies(entity: Entity, operation: string, fromRevision: number): boolean {
  const pins = (entity as unknown as { pins?: unknown }).pins;
  if (pins === undefined) return true;
  const read = lockFromJson(pins);
  if ('error' in read) return true;
  const pinned = read.lock.operations[operation];
  return pinned === undefined || pinned >= fromRevision;
}

/** A test's character pinned to one revision of one operation (a lock that names only the ruleset and that operation). */
export function pinnedAt<T extends Entity>(entity: T, operation: string, revision: number): T {
  return { ...entity, pins: { ruleset: { id: 'dnd5e', revision: '1' }, operations: { [operation]: revision } } };
}
