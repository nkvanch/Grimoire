// ============================================================================
// FILE: src/session/characterVitals.ts
// What a player's device tells the DM of its character besides name, hit points and AC. The desktop app sends the same list
// (core/ruleset/dnd5e/live/CharacterVitals.cpp); the shared parity cases compare the two.
// ============================================================================
import type { Entity } from '../engine/types';
import { defenseSummary } from '../engine/defenses';
import type { CharacterVitals } from './types';

/** A room refuses a whole report over one list or text that is too long (validVitals), so they are cut to what it takes. */
const ROWS = 64;
const LETTERS = 80;

export function characterVitals(e: Entity): CharacterVitals {
  const { resistances, immunities, vulnerabilities, conditionImmunities, critsNegated } = defenseSummary(e);
  return {
    tempHp: e.resources.hp.temp,
    speed: e.derived.speed,
    exhaustion: e.conditionMonitor.exhaustion,
    conditions: e.conditionMonitor.active.map(c => c.id).slice(0, ROWS),
    concentration: e.spellcasting?.concentrating ?? null,
    deathSaves: { ...e.resources.deathSaves },
    resources: e.resources.custom.map(r => ({ id: r.id, name: r.name, current: r.current, maximum: r.maximum })).slice(0, ROWS),
    spellSlots: e.spellcasting ? Object.fromEntries(Object.entries(e.spellcasting.slots).filter(([, s]) => s.total > 0)) : null,
    passives: {
      perception: e.derived.passivePerception,
      investigation: e.derived.passiveInvestigation,
      insight: e.derived.passiveInsight,
    },
    defenses: { resistances, immunities, vulnerabilities, conditionImmunities, critsNegated },
    effects: [
      ...Object.entries(e.conditionMonitor.flags)
        .filter(([k, v]) => v === true && k !== 'concentrating')
        .map(([k]) => k.replace(/_active$/, '').replace(/_/g, ' ')),
      ...(e.trackedEffects ?? []).map(x => `${x.name}${x.targetName ? ` on ${x.targetName}` : ''}`),
      ...(e.receivedAuras ?? []).map(a => a.label),
    ]
      .map(text => text.slice(0, LETTERS))
      .slice(0, ROWS),
  };
}
