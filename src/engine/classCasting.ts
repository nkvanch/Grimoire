// What a character's classes cast with: the style and slots each class's own record states (or its subclass's), and the slots they give
// together. Read from the records, so a class from an installed pack needs no table in the code.
import { installedClasses, classRecords } from '../content/runtimeRules';
import { getProgressionForClass } from '../content/classes/progressions';
import { getSubclassEntry } from '../content/subclasses/subclassBrowse';
import {
  MULTICLASS_SPELLCASTER_SLOTS,
  WARLOCK_SLOTS,
  multiclassCasterLevel,
  ownSlotCounts,
  pactSlotTableFor,
  progressionSlots,
  slotsForLevel,
  slotsFromCountArray,
  type CasterLevels,
} from '../content/classes/spellSlotTables';
import { getClassLevels } from './multiclass';
import { ruleApplies } from './ruleset/operationRevision';
import { HALF_CASTER_ROUND_UP_REVISION, SOLE_CASTER_OWN_TABLE_REVISION } from './ruleset/dnd5eOperations';
import type { CharClass, ClassLevelEntry, Entity, SpellSlotRow, SpellSlots } from './types';

type Caster = CasterLevels & { slots: SpellSlotRow['slots'] | null; subclassMissing: boolean };

/** One class of the character as a caster. Null when no record of it is at hand. The installed record answers where the version a pinned
 *  character keeps does not say, as one from an older pack does not. */
export function casterOf(c: ClassLevelEntry, classDefinitions: readonly CharClass[] = classRecords()): Caster | null {
  const records = [classDefinitions, installedClasses()].flatMap(list => list.find(d => d.id === c.classId) ?? []);
  if (records.length === 0) return null;
  const ownStyle = records.find(d => d.spellcastingStyle)?.spellcastingStyle;
  // shortcut: official subclasses and those of installed packs; a homebrew one cannot say it casts (its builder has no such field)
  const subclass = !ownStyle && c.subclassId ? getSubclassEntry(c.classId, c.subclassId)?.progression : undefined;
  const sources = subclass?.spellcastingStyle ? [subclass] : records.map(getProgressionForClass);
  const slotsAt = (level: number) => sources.map(p => progressionSlots(p, level)).find(s => s) ?? null;
  return {
    ...c,
    rulesetId: records[0].rulesetId,
    spellcastingStyle: ownStyle ?? subclass?.spellcastingStyle,
    subclassMissing: !ownStyle && !!c.subclassId && !subclass,
    slots: slotsAt(c.level),
    slotsAtFirstLevel: slotsAt(1)?.some(n => n > 0),
  };
}

/** The most slots the classes give together; `slots` is null when neither a table nor a record says. */
function slotMaximums(
  casters: Caster[],
  roundUp: boolean,
  soleCasterOwnTable: boolean,
): { slots: SpellSlots | null; pactSlots?: SpellSlots } {
  const own = (c: Caster) => ownSlotCounts(c) ?? c.slots;
  const pact = casters.find(c => c.spellcastingStyle === 'pact' || pactSlotTableFor(c.classId, c.subclassId ?? null));
  const pactSlots =
    pact &&
    (pact.slots
      ? slotsFromCountArray(pact.slots)
      : slotsForLevel(pactSlotTableFor(pact.classId, pact.subclassId ?? null) ?? WARLOCK_SLOTS, pact.level));
  if (casters.length === 1) {
    const counts = pact ? null : own(casters[0]);
    return { slots: counts || pact ? slotsFromCountArray(counts) : null, pactSlots };
  }
  // The shared table is for spellcasting from more than one class. With one, that class's own slots stand (audit 2026-12-08, 7).
  const spellcasters = casters.filter(c => multiclassCasterLevel([c], roundUp) > 0);
  if (soleCasterOwnTable && spellcasters.length === 1) {
    const counts = own(spellcasters[0]);
    return { slots: counts && slotsFromCountArray(counts), pactSlots };
  }
  const level = multiclassCasterLevel(casters, roundUp);
  if (level > 0) return { slots: slotsForLevel(MULTICLASS_SPELLCASTER_SLOTS, level), pactSlots };
  // no class here casts, but the record of a subclass that might is not installed: what the character has stands
  return { slots: casters.some(c => c.subclassMissing) ? null : slotsFromCountArray(null), pactSlots };
}

function preserveUsedSlots(prev: SpellSlots | undefined, next: SpellSlots): SpellSlots {
  const tiers = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
  const result = { ...prev } as SpellSlots; // a member of the map that is not a tier stays
  tiers.forEach(t => {
    const total = next[t]?.total ?? 0;
    const used = Math.max(0, Math.min(prev?.[t]?.used ?? 0, total));
    result[t] = { ...prev?.[t], total, used }; // spread: a member of the tier this build does not know of stays
  });
  return result;
}

/** Pact magic is one pool whose tier can change; carry its spent count across tiers. */
function preservePactUsedSlots(previous: SpellSlots | undefined, next: SpellSlots): SpellSlots {
  const spent = Object.values(previous ?? {}).reduce((sum, slot) => sum + Math.max(0, slot.used), 0);
  const result = { ...next };
  let remaining = spent;
  for (const tier of Object.keys(next) as (keyof SpellSlots)[]) {
    const used = Math.min(remaining, next[tier].total);
    result[tier] = { ...next[tier], used };
    remaining -= used;
  }
  return result;
}

/** The character with the slots its classes give now; what `before` had spent stays spent. Unchanged when it casts nothing, or when a
 *  class of it is not installed. */
export function withClassSlots(entity: Entity, before: Entity, classDefinitions: readonly CharClass[] = classRecords()): Entity {
  const casters = getClassLevels(entity)
    .filter(c => c.level > 0)
    .map(c => casterOf(c, classDefinitions));
  if (!entity.spellcasting || casters.length === 0 || casters.some(c => !c)) return entity;
  const since = (revision: number) => ruleApplies(entity, 'dnd5e.level_up', revision);
  const max = slotMaximums(casters as Caster[], since(HALF_CASTER_ROUND_UP_REVISION), since(SOLE_CASTER_OWN_TABLE_REVISION));
  // Compatibility with old single-pact saves whose pact pool occupied slots.
  const old = getClassLevels(before).filter(c => c.level > 0);
  const oldPactOnly =
    old.length === 1 &&
    !before.spellcasting?.pactSlots &&
    (pactSlotTableFor(old[0].classId, old[0].subclassId) || casterOf(old[0], classDefinitions)?.spellcastingStyle === 'pact');
  return {
    ...entity,
    spellcasting: {
      ...entity.spellcasting,
      slots: preserveUsedSlots(oldPactOnly ? undefined : before.spellcasting?.slots, max.slots ?? entity.spellcasting.slots),
      pactSlots:
        max.pactSlots &&
        preservePactUsedSlots(before.spellcasting?.pactSlots ?? (oldPactOnly ? before.spellcasting?.slots : undefined), max.pactSlots),
    },
  };
}

/** A character saved without any slot by an app that did not know its class's table gets them back when it is opened. */
export function repairSpellSlots(entity: Entity, classDefinitions: readonly CharClass[] = classRecords()): Entity {
  const hasSlots = (e: Entity) =>
    [e.spellcasting?.slots, e.spellcasting?.pactSlots].some(pool => Object.values(pool ?? {}).some(s => s.total > 0));
  if (!entity.spellcasting || hasSlots(entity)) return entity;
  const repaired = withClassSlots(entity, entity, classDefinitions);
  return hasSlots(repaired) ? repaired : entity;
}
