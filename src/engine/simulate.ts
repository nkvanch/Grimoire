// src/engine/simulate.ts
// Generic before/after/diff preview primitive. Lets UI code show a player
// what a mutation (rest, feat grant, equip, ...) will actually do before
// they commit to it, reusing the engine's own pure recompute pipeline and
// the diffing utility already built for LAN sync (./diff.ts).
import { Entity, CampaignRules } from './types';
import { recomputeDerived } from './pipeline';
import { deepDiff } from './diff';
import { DEFAULT_RULES } from './defaults';

export type SimulationResult = {
  before: Entity;
  after:  Entity;
  diff:   unknown; // deepDiff(before, after) — whole entity, not just .derived
};

/**
 * Runs `mutator` against a scratch clone of `entity` and returns the
 * before/after entities plus a deep diff, without touching `entity` itself
 * or any store. `before`/`after` are both freshly recomputed so callers
 * never need to know whether `mutator` already recomputes internally.
 *
 * CAUTION: if `mutator` uses randomness (e.g. levelUp's rolled-HP mode),
 * the previewed `after` will NOT match what a second, real call to the
 * same mutator produces. Only use simulate() with deterministic mutators
 * until a seeded/fixed-roll variant exists for the random ones.
 */
export function simulate(
  entity:  Entity,
  mutator: (e: Entity) => Entity,
  rules:   CampaignRules = DEFAULT_RULES
): SimulationResult {
  const before = recomputeDerived(entity, rules);
  const after  = recomputeDerived(mutator(before), rules);
  MADE.set(after, { from: entity, mutator });
  return { before, after, diff: deepDiff(before, after) };
}

// What each preview result was worked out from, and by which change. Weak: an entry goes when its result does.
const MADE = new WeakMap<Entity, { from: Entity; mutator: (e: Entity) => Entity }>();

/**
 * What to install when a screen is handed `result` and the character is now `current`. A preview's result was worked out from the
 * character as it was when the pop-up opened; if the character changed since (a DM's damage accepted meanwhile), installing that
 * result would undo the change (audit 2026-12-08, 10). So for a preview that went stale, its own change is applied again to the
 * character as it is now. A preview that is still current is installed as shown, and so is anything no preview made.
 * shortcut: a change that uses randomness can then come out different from what the preview showed; it happens only when stale.
 */
export function onCurrent(result: Entity, current: Entity): Entity {
  const made = MADE.get(result);
  return made && made.from !== current ? made.mutator(current) : result;
}
