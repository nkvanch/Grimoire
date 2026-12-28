// ============================================================================
// FILE: src/session/entityAdapter.ts
// What a DM change request does to a character, and the revision it depends on. The adapter that connects this to the real
// character store is src/store/sessionEntityAdapter.ts. "Revision" here is deliberately the *material* state a DM change
// request depends on (max HP, ability scores, exhaustion, level): it advances
// only when one of those actually changes, so ordinary play (spending a slot,
// taking damage) does not make a DM's pending request stale, but a real change
// to what the request targets does.
// ============================================================================
import { Entity } from '../engine/types';
import { recomputeDerived } from '../engine/pipeline';
import { applyCondition, removeCondition } from '../engine/conditions';
import { applyHealing } from '../engine/combatDamage';
import { dmDamageMutation } from '../engine/dmCharacterDamage';
import { gainHeroicInspiration } from '../engine/heroicInspiration';
import { CharacterChange } from './types';
import type { Feature } from '../engine/types';

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export function materialFingerprint(e: Entity): string {
  return JSON.stringify([
    e.resources.hp.maximum, e.identity.level, e.conditionMonitor.exhaustion,
    ABILITIES.map(a => e.stats[a]),
  ]);
}

/** The features a condition attaches, from the content the character's ruleset sees (the caller's lookup: the session layer reads no store). */
export type ConditionFeatures = (rulesetId: Entity['rulesetId'], conditionId: string) => Feature[] | undefined;

/** Pure: applies persistent changes to an entity. Exhaustion is 0..6; scores never drop below 1; max HP never below 1. */
export function applyChangesToEntity(entity: Entity, changes: CharacterChange[], rules: Parameters<typeof recomputeDerived>[1], conditionFeatures?: ConditionFeatures): Entity {
  let next: Entity = entity;
  for (const c of changes) {
    if (c.kind === 'exhaustion') {
      next = { ...next, conditionMonitor: { ...next.conditionMonitor, exhaustion: Math.min(6, Math.max(0, next.conditionMonitor.exhaustion + c.delta)) } };
    } else if (c.kind === 'max_hp') {
      const maximum = Math.max(1, next.resources.hp.maximum + c.delta);
      next = { ...next, resources: { ...next.resources, hp: { ...next.resources.hp, maximum, current: Math.min(next.resources.hp.current, maximum) } } };
    } else if (c.kind === 'hp') {
      // a hit or a heal as anywhere else: temporary hit points and a beast form go first, healing ends the death saves. No damage type: what
      // the defenses take off is already off, the DM saw it in the preview.
      next = c.delta < 0 ? dmDamageMutation(next, rules, -c.delta) : applyHealing(next, c.delta, rules);
    } else if (c.kind === 'temp_hp') {
      // 5e temp HP doesn't stack — take the higher of what's already there, never add.
      const temp = Math.max(next.resources.hp.temp, c.amount);
      next = { ...next, resources: { ...next.resources, hp: { ...next.resources.hp, temp } } };
    } else if (c.kind === 'condition_add') {
      // Same primitive and content lookup the character sheet's own condition toggle uses
      // (app/sheet/[id].tsx) — mechanical features attach exactly as they would locally.
      next = applyCondition(next, c.conditionId, 'dm', rules, conditionFeatures?.(next.rulesetId, c.conditionId));
    } else if (c.kind === 'condition_remove') {
      next = removeCondition(next, c.conditionId, rules);
    } else if (c.kind === 'concentration_break') {
      if (next.spellcasting) {
        next = { ...next, spellcasting: { ...next.spellcasting, concentrating: null, concentratingDuration: undefined } };
      }
    } else if (c.kind === 'heroic_inspiration') {
      next = gainHeroicInspiration(next).entity;
    } else if (c.kind === 'stabilize') {
      next = { ...next, resources: { ...next.resources, deathSaves: { successes: 0, failures: 0, stable: true } } };
    } else {
      next = { ...next, stats: { ...next.stats, [c.ability]: Math.max(1, next.stats[c.ability] + c.delta) } };
    }
  }
  return recomputeDerived(next, rules);
}
