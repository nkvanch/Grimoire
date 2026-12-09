// Encounter ops: starting and ending an encounter, turn order, and the DM's edits to its combatants.
import {
  LiveEncounter,
  MONSTER_VISIBILITY_PRESETS,
  MonsterVisibility,
  OpResult,
  ParticipantId,
  STANDARD_MONSTER_VISIBILITY,
} from '../types';
import { publicCombatantName } from '../state';
import { int, isObj, str, validMonsterVisibility } from '../hostValidation';
import { Done, OpHost, OpOf } from './opHost';

export type EncounterHost = Pick<OpHost, 'state' | 'commit' | 'resyncAll'>;

export type EncounterOp = OpOf<
  | 'dm.activate_encounter'
  | 'dm.end_encounter'
  | 'dm.set_turn_order'
  | 'dm.next_turn'
  | 'dm.previous_turn'
  | 'dm.add_combatant'
  | 'dm.remove_combatant'
  | 'dm.set_combatant_hp'
  | 'dm.set_combatant_exact_hp'
  | 'dm.set_combatant_conditions'
  | 'dm.set_combatant_resources'
  | 'dm.set_combatant_visibility'
>;

export function encounterOp(h: EncounterHost, pid: ParticipantId, body: EncounterOp, done: Done): OpResult {
  switch (body.kind) {
    case 'dm.activate_encounter': {
      const e = body.encounter;
      if (!isObj(e) || !str(e.id) || !str(e.name) || !Array.isArray(e.combatants)) return done('rejected', 'malformed');
      if (h.state().encounters[e.id]) return done('rejected', 'encounter-exists');
      const enc: LiveEncounter = {
        id: e.id,
        name: e.name,
        active: true,
        // Respects the per-combatant visibility the input actually carries (CampaignPrep's
        // configurable "default for new monsters" — DM_SCREEN_SPEC.md item 11 — resolved on the
        // DM's device by prep.ts's toLiveEncounterInput) rather than silently forcing Standard
        // regardless of what was requested; a malformed visibility object still falls back
        // safely instead of rejecting the whole encounter over one bad field.
        combatants: e.combatants.map(c => ({
          id: String(c.id),
          name: String(c.name),
          hpState: c.hpState === 'down' || c.hpState === 'bloodied' ? c.hpState : 'healthy',
          visibility: validMonsterVisibility(c.visibility) ? c.visibility : { ...STANDARD_MONSTER_VISIBILITY },
          ...(typeof c.ac === 'number' ? { ac: c.ac } : {}),
        })),
        turnOrder: [],
        currentTurnIndex: null,
        round: 1,
      };
      h.commit({ t: 'encounter_activated', encounter: enc }, pid, {
        kind: 'encounter',
        text: `Encounter "${enc.name}" started`,
        scope: 'all',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.end_encounter': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      h.commit({ t: 'encounter_ended', encounterId: enc.id }, pid, {
        kind: 'encounter',
        text: `Encounter "${enc.name}" ended`,
        scope: 'all',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.set_turn_order': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const order = body.order;
      if (!Array.isArray(order) || order.length === 0 || !order.every((id: unknown) => typeof id === 'string')) {
        return done('rejected', 'malformed');
      }
      if (new Set(order).size !== order.length) return done('rejected', 'duplicate-entry');
      const combatantIds = new Set(enc.combatants.map(c => c.id));
      if (!order.every(id => combatantIds.has(id) || !!h.state().participants[id])) return done('rejected', 'unknown-entry');
      h.commit({ t: 'turn_order_set', encounterId: enc.id, order }, pid, {
        kind: 'encounter',
        text: `Turn order set for "${enc.name}"`,
        scope: 'all',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.next_turn':
    case 'dm.previous_turn': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      if (enc.turnOrder.length === 0) return done('rejected', 'no-turn-order');
      const forward = body.kind === 'dm.next_turn';
      let idx = enc.currentTurnIndex;
      let round = enc.round;
      if (idx === null) {
        idx = forward ? 0 : enc.turnOrder.length - 1;
      } else if (forward) {
        idx += 1;
        if (idx >= enc.turnOrder.length) {
          idx = 0;
          round += 1;
        }
      } else {
        idx -= 1;
        if (idx < 0) {
          idx = enc.turnOrder.length - 1;
          round = Math.max(1, round - 1);
        }
      }
      h.commit({ t: 'turn_advanced', encounterId: enc.id, currentTurnIndex: idx, round }, pid, {
        kind: 'encounter',
        text: `Round ${round}, turn ${idx + 1}/${enc.turnOrder.length} in "${enc.name}"`,
        scope: 'all',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.add_combatant': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const c = body.combatant;
      if (!isObj(c) || !str(c.id) || !str(c.name)) return done('rejected', 'malformed');
      if (enc.combatants.some(x => x.id === c.id)) return done('rejected', 'combatant-exists');
      // A monster added mid-encounter gets the campaign's configured default too (DM_SCREEN_
      // SPEC.md item 11), same as one present when the encounter activated.
      const defaultPreset = h.state().campaign?.monsterHpVisibilityDefault ?? 'standard';
      const combatant = {
        id: c.id,
        name: c.name,
        hpState: c.hpState === 'down' || c.hpState === 'bloodied' ? c.hpState : ('healthy' as const),
        visibility: { ...MONSTER_VISIBILITY_PRESETS[defaultPreset] },
        ...(typeof c.ac === 'number' ? { ac: c.ac } : {}),
      };
      h.commit({ t: 'combatant_added', encounterId: enc.id, combatant }, pid, {
        kind: 'encounter',
        text: `${publicCombatantName(combatant)} joined "${enc.name}"`,
        scope: 'all',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.remove_combatant': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const target = enc.combatants.find(c => c.id === body.combatantId);
      if (!target) return done('rejected', 'unknown-combatant');
      h.commit({ t: 'combatant_removed', encounterId: enc.id, combatantId: target.id }, pid, {
        kind: 'encounter',
        text: `${publicCombatantName(target)} left "${enc.name}"`,
        scope: 'all',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.set_combatant_hp': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const target = enc.combatants.find(c => c.id === body.combatantId);
      if (!target) return done('rejected', 'unknown-combatant');
      if (body.hpState !== 'healthy' && body.hpState !== 'bloodied' && body.hpState !== 'down') return done('rejected', 'malformed');
      h.commit({ t: 'combatant_hp_state_set', encounterId: enc.id, combatantId: target.id, hpState: body.hpState }, pid, {
        kind: 'encounter',
        text: `${publicCombatantName(target)} is now ${body.hpState}`,
        // a hidden HP state stays out of the players' log too: a resync sends them the log (audit 2026-12-08, 15)
        scope: target.visibility.hpState ? 'all' : 'dm',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.set_combatant_exact_hp': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const target = enc.combatants.find(c => c.id === body.combatantId);
      if (!target) return done('rejected', 'unknown-combatant');
      if (!int(body.current) || !int(body.max) || body.current < 0 || body.max < 1 || body.current > body.max)
        return done('rejected', 'malformed');
      h.commit({ t: 'combatant_exact_hp_set', encounterId: enc.id, combatantId: target.id, current: body.current, max: body.max }, pid, {
        kind: 'encounter',
        text: `${target.name}'s exact HP set to ${body.current}/${body.max}`,
        scope: 'dm',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.set_combatant_conditions': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const target = enc.combatants.find(c => c.id === body.combatantId);
      if (!target) return done('rejected', 'unknown-combatant');
      if (!Array.isArray(body.conditions) || body.conditions.length > 20 || !body.conditions.every(c => str(c)))
        return done('rejected', 'malformed');
      h.commit({ t: 'combatant_conditions_set', encounterId: enc.id, combatantId: target.id, conditions: body.conditions }, pid, {
        kind: 'encounter',
        text: `${target.name}'s conditions updated`,
        scope: 'dm',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.set_combatant_resources': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const target = enc.combatants.find(c => c.id === body.combatantId);
      if (!target) return done('rejected', 'unknown-combatant');
      if (
        !Array.isArray(body.resources) ||
        body.resources.length > 20 ||
        !body.resources.every(
          r =>
            isObj(r) &&
            str(r.id) &&
            str(r.name) &&
            int(r.current) &&
            int(r.maximum) &&
            r.current >= 0 &&
            r.maximum >= 1 &&
            r.current <= r.maximum,
        )
      ) {
        return done('rejected', 'malformed');
      }
      h.commit({ t: 'combatant_resources_set', encounterId: enc.id, combatantId: target.id, resources: body.resources }, pid, {
        kind: 'encounter',
        text: `${target.name}'s resources updated`,
        scope: 'dm',
        refId: enc.id,
      });
      return done('applied');
    }

    case 'dm.set_combatant_visibility': {
      const enc = h.state().encounters[body.encounterId];
      if (!enc || !enc.active) return done('rejected', 'no-active-encounter');
      const target = enc.combatants.find(c => c.id === body.combatantId);
      if (!target) return done('rejected', 'unknown-combatant');
      if (!validMonsterVisibility(body.visibility)) return done('rejected', 'malformed');
      const visibility: MonsterVisibility = { ...body.visibility };
      h.commit({ t: 'combatant_visibility_set', encounterId: enc.id, combatantId: target.id, visibility }, pid, {
        kind: 'encounter',
        text: `${target.name}'s visibility changed`,
        scope: 'dm',
        refId: enc.id,
      });
      // The event alone only carries the new flags, not whatever field values just became
      // newly visible (or need to stop being shown) — a Player's replica never stored a
      // gated field's value while it was hidden, and hiding it again doesn't erase a value
      // already known from before. A full resync brings every connected viewer back in line
      // with "what SHOULD currently be visible," correct in both directions.
      h.resyncAll();
      return done('applied');
    }
  }
}
