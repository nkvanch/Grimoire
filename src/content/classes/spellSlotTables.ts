// ============================================================================
// FILE: src/content/classes/spellSlotTables.ts
// PHB spell slot progression tables.
// Row index = level - 1. Columns = slot tiers 1-9.
// ============================================================================
import { ClassProgression, SpellSlotRow, SpellSlots } from '../../engine/types';

/**
 * Converts a raw 9-slot count array (or null, for "no slots at all" — a
 * genuine zero, not a table lookup miss) into a SpellSlots object, preserving
 * `used` from a previous slots block where present (clamped to the new
 * total, same as every other slot-refresh site in this codebase). Shared by
 * levelUp()/levelUpClass() so both the direct and incremental leveling paths
 * build a slots object the identical way — re-audit A10 found them diverging
 * partly because each hand-rolled its own version of this loop.
 */
export function slotsFromCountArray(
  counts:   [number,number,number,number,number,number,number,number,number] | null,
  prevUsed?: SpellSlots,
): SpellSlots {
  const tiers = ['1','2','3','4','5','6','7','8','9'] as const;
  const result = {} as SpellSlots;
  tiers.forEach((t, i) => {
    const total = counts ? counts[i] : 0;
    const used  = Math.max(0, Math.min(prevUsed?.[t]?.used ?? 0, total));
    result[t] = { total, used };
  });
  return result;
}

/** Full caster (Wizard, Cleric, Druid, Bard, Sorcerer). */
export const FULL_CASTER_SLOTS: SpellSlotRow[] = [
  { level:  1, slots: [2,0,0,0,0,0,0,0,0] },
  { level:  2, slots: [3,0,0,0,0,0,0,0,0] },
  { level:  3, slots: [4,2,0,0,0,0,0,0,0] },
  { level:  4, slots: [4,3,0,0,0,0,0,0,0] },
  { level:  5, slots: [4,3,2,0,0,0,0,0,0] },
  { level:  6, slots: [4,3,3,0,0,0,0,0,0] },
  { level:  7, slots: [4,3,3,1,0,0,0,0,0] },
  { level:  8, slots: [4,3,3,2,0,0,0,0,0] },
  { level:  9, slots: [4,3,3,3,1,0,0,0,0] },
  { level: 10, slots: [4,3,3,3,2,0,0,0,0] },
  { level: 11, slots: [4,3,3,3,2,1,0,0,0] },
  { level: 12, slots: [4,3,3,3,2,1,0,0,0] },
  { level: 13, slots: [4,3,3,3,2,1,1,0,0] },
  { level: 14, slots: [4,3,3,3,2,1,1,0,0] },
  { level: 15, slots: [4,3,3,3,2,1,1,1,0] },
  { level: 16, slots: [4,3,3,3,2,1,1,1,0] },
  { level: 17, slots: [4,3,3,3,2,1,1,1,1] },
  { level: 18, slots: [4,3,3,3,3,1,1,1,1] },
  { level: 19, slots: [4,3,3,3,3,2,1,1,1] },
  { level: 20, slots: [4,3,3,3,3,2,2,1,1] },
];

/** Half caster (Paladin, Ranger). */
export const HALF_CASTER_SLOTS: SpellSlotRow[] = [
  { level:  1, slots: [0,0,0,0,0,0,0,0,0] },
  { level:  2, slots: [2,0,0,0,0,0,0,0,0] },
  { level:  3, slots: [3,0,0,0,0,0,0,0,0] },
  { level:  4, slots: [3,0,0,0,0,0,0,0,0] },
  { level:  5, slots: [4,2,0,0,0,0,0,0,0] },
  { level:  6, slots: [4,2,0,0,0,0,0,0,0] },
  { level:  7, slots: [4,3,0,0,0,0,0,0,0] },
  { level:  8, slots: [4,3,0,0,0,0,0,0,0] },
  { level:  9, slots: [4,3,2,0,0,0,0,0,0] },
  { level: 10, slots: [4,3,2,0,0,0,0,0,0] },
  { level: 11, slots: [4,3,3,0,0,0,0,0,0] },
  { level: 12, slots: [4,3,3,0,0,0,0,0,0] },
  { level: 13, slots: [4,3,3,1,0,0,0,0,0] },
  { level: 14, slots: [4,3,3,1,0,0,0,0,0] },
  { level: 15, slots: [4,3,3,2,0,0,0,0,0] },
  { level: 16, slots: [4,3,3,2,0,0,0,0,0] },
  { level: 17, slots: [4,3,3,3,1,0,0,0,0] },
  { level: 18, slots: [4,3,3,3,1,0,0,0,0] },
  { level: 19, slots: [4,3,3,3,2,0,0,0,0] },
  { level: 20, slots: [4,3,3,3,2,0,0,0,0] },
];

/** Half casters that cast from level 1 (the 2024 Paladin and Ranger): the half-caster table with its level 1 row filled in. */
export const HALF_CASTER_FROM_1ST_SLOTS: SpellSlotRow[] = HALF_CASTER_SLOTS.map(row =>
  row.level === 1 ? { level: 1, slots: HALF_CASTER_SLOTS[1].slots } : row
);

export const THIRD_CASTER_SLOTS: SpellSlotRow[] = [
  { level:  1, slots: [0,0,0,0,0,0,0,0,0] },
  { level:  2, slots: [0,0,0,0,0,0,0,0,0] },
  { level:  3, slots: [2,0,0,0,0,0,0,0,0] },
  { level:  4, slots: [3,0,0,0,0,0,0,0,0] },
  { level:  5, slots: [3,0,0,0,0,0,0,0,0] },
  { level:  6, slots: [3,0,0,0,0,0,0,0,0] },
  { level:  7, slots: [4,2,0,0,0,0,0,0,0] },
  { level:  8, slots: [4,2,0,0,0,0,0,0,0] },
  { level:  9, slots: [4,2,0,0,0,0,0,0,0] },
  { level: 10, slots: [4,3,0,0,0,0,0,0,0] },
  { level: 11, slots: [4,3,0,0,0,0,0,0,0] },
  { level: 12, slots: [4,3,0,0,0,0,0,0,0] },
  { level: 13, slots: [4,3,2,0,0,0,0,0,0] },
  { level: 14, slots: [4,3,2,0,0,0,0,0,0] },
  { level: 15, slots: [4,3,2,0,0,0,0,0,0] },
  { level: 16, slots: [4,3,3,0,0,0,0,0,0] },
  { level: 17, slots: [4,3,3,0,0,0,0,0,0] },
  { level: 18, slots: [4,3,3,0,0,0,0,0,0] },
  { level: 19, slots: [4,3,3,1,0,0,0,0,0] },
  { level: 20, slots: [4,3,3,1,0,0,0,0,0] },
];

/** Warlock (pact magic — all slots same tier, recharge short rest). */
export const WARLOCK_SLOTS: SpellSlotRow[] = [
  { level:  1, slots: [1,0,0,0,0,0,0,0,0] },
  { level:  2, slots: [2,0,0,0,0,0,0,0,0] },
  { level:  3, slots: [0,2,0,0,0,0,0,0,0] },
  { level:  4, slots: [0,2,0,0,0,0,0,0,0] },
  { level:  5, slots: [0,0,2,0,0,0,0,0,0] },
  { level:  6, slots: [0,0,2,0,0,0,0,0,0] },
  { level:  7, slots: [0,0,0,2,0,0,0,0,0] },
  { level:  8, slots: [0,0,0,2,0,0,0,0,0] },
  { level:  9, slots: [0,0,0,0,2,0,0,0,0] },
  { level: 10, slots: [0,0,0,0,2,0,0,0,0] },
  { level: 11, slots: [0,0,0,0,3,0,0,0,0] },
  { level: 12, slots: [0,0,0,0,3,0,0,0,0] },
  { level: 13, slots: [0,0,0,0,3,0,0,0,0] },
  { level: 14, slots: [0,0,0,0,3,0,0,0,0] },
  { level: 15, slots: [0,0,0,0,3,0,0,0,0] },
  { level: 16, slots: [0,0,0,0,3,0,0,0,0] },
  { level: 17, slots: [0,0,0,0,4,0,0,0,0] },
  { level: 18, slots: [0,0,0,0,4,0,0,0,0] },
  { level: 19, slots: [0,0,0,0,4,0,0,0,0] },
  { level: 20, slots: [0,0,0,0,4,0,0,0,0] },
];

/** Build a SpellSlots object from a SlotRow for a given level. */
export function slotsForLevel(
  table: SpellSlotRow[],
  level: number,
): import('../../engine/types').SpellSlots {
  const row = table.find(r => r.level === level) ?? table[0];
  const [s1,s2,s3,s4,s5,s6,s7,s8,s9] = row.slots;
  return {
    '1': { total: s1, used: 0 },
    '2': { total: s2, used: 0 },
    '3': { total: s3, used: 0 },
    '4': { total: s4, used: 0 },
    '5': { total: s5, used: 0 },
    '6': { total: s6, used: 0 },
    '7': { total: s7, used: 0 },
    '8': { total: s8, used: 0 },
    '9': { total: s9, used: 0 },
  };
}

/** Maps classId to its spell slot table. */
const SLOT_TABLES: Record<string, SpellSlotRow[]> = {
  wizard:   FULL_CASTER_SLOTS,
  cleric:   FULL_CASTER_SLOTS,
  druid:    FULL_CASTER_SLOTS,
  bard:     FULL_CASTER_SLOTS,
  sorcerer: FULL_CASTER_SLOTS,
  paladin:  HALF_CASTER_SLOTS,
  ranger:   HALF_CASTER_SLOTS,
  warlock:  WARLOCK_SLOTS,
};

/**
 * Returns the 9-element slot count array for a given classId and level.
 * Returns null for non-spellcasting classes (fighter, rogue, barbarian, monk).
 */
export function getSpellSlotsForClassLevel(
  classId: string,
  level:   number,
): [number,number,number,number,number,number,number,number,number] | null {
  const table = SLOT_TABLES[classId];
  if (!table) return null;
  const row = table.find(r => r.level === level);
  if (!row) return null;
  return row.slots;
}

// ── Multiclass spellcasting ─────────────────────────────────────────────────

/**
 * PHB "Multiclass Spellcaster" combined table — identical progression to the
 * full-caster table by RAW, but indexed by COMBINED caster level (see
 * multiclassCasterLevel), not any one class's own level. Warlock pact magic
 * is explicitly excluded from this table (PHB rule) — see WARLOCK_SLOTS for pact slots, tracked separately
 * on SpellcastingBlock.pactSlots.
 */
export const MULTICLASS_SPELLCASTER_SLOTS: SpellSlotRow[] = FULL_CASTER_SLOTS;

export type CasterType = 'full' | 'half' | 'third' | 'pact' | 'none';

/** Official fallback for definitions without caster metadata. Structured
 * spellcastingStyle takes precedence; a third caster's is its subclass's. */
export const CASTER_TYPE: Record<string, CasterType> = {
  wizard:   'full',
  cleric:   'full',
  druid:    'full',
  bard:     'full',
  sorcerer: 'full',
  paladin:  'half',
  ranger:   'half',
  warlock:  'pact',
};

/** classIds whose pact-magic table lives outside WARLOCK_SLOTS (order/patron-gated). */
const PACT_SLOT_TABLES: Record<string, SpellSlotRow[]> = {
  warlock:      WARLOCK_SLOTS,
  warlock_2024: WARLOCK_SLOTS,
};

export function pactSlotTableFor(classId: string, _subclassId: string | null): SpellSlotRow[] | null {
  return PACT_SLOT_TABLES[classId] ?? null;
}

/** What the combined caster level needs to know of one class; `spellcastingStyle` and `slotsAtFirstLevel` come from its record (engine/classCasting.ts). */
export type CasterLevels = {
  classId: string;
  level: number;
  subclassId?: string | null;
  rulesetId?: string;
  spellcastingStyle?: 'full' | 'half' | 'third' | 'pact';
  slotsAtFirstLevel?: boolean;
};

/** The slots a class with a table here gives at its own level. Null for one that states its style: its record gives its slots (progressionSlots). */
export function ownSlotCounts(c: CasterLevels): SpellSlotRow['slots'] | null {
  if (c.spellcastingStyle) return null;
  return SLOT_TABLES[c.classId]?.find(r => r.level === c.level)?.slots ?? null;
}

const NO_SLOTS: SpellSlotRow['slots'] = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/** The slots a progression's own `spell_slots` grants give at a level, none before the first; null when it carries no table. */
export function progressionSlots(progression: ClassProgression, level: number): SpellSlotRow['slots'] | null {
  let slots: SpellSlotRow['slots'] | null = null;
  for (const entry of progression.entries) {
    for (const grant of entry.grants) {
      if (grant.kind !== 'spell_slots') continue;
      const { level: from, slotsTable } = grant.value as { level: number; slotsTable?: SpellSlotRow[] };
      if (entry.level > level) slots ??= slotsTable ? NO_SLOTS : null;
      else slots = (slotsTable?.find(r => r.level === level) ?? slotsTable?.find(r => r.level === from))?.slots ?? slots;
    }
  }
  return slots;
}

/** The progression with its slots written into it: a `spell_slots` grant with its row at every level the table changes, so an app
 *  without this table reads them from the record. */
export function withSlotRows(progression: ClassProgression, table: readonly SpellSlotRow[]): ClassProgression {
  const row = (level: number) => table.find(r => r.level === level)?.slots;
  return { ...progression, entries: progression.entries.map(entry => {
    const slots = row(entry.level);
    const changed = slots?.some((n, i) => n !== (row(entry.level - 1)?.[i] ?? 0));
    const grants = entry.grants.filter(g => g.kind !== 'spell_slots');
    return { ...entry, grants: changed ? [...grants, { kind: 'spell_slots', value: { level: entry.level, slotsTable: [{ level: entry.level, slots }] } }] : grants };
  }) };
}

/**
 * Combined multiclass caster level per PHB: full casters count their whole level, half casters floor(level/2) (ceil for one that
 * casts from level 1), third casters floor(level/3); pact casters (Warlock) don't contribute at all, their slots are tracked
 * separately as pact slots. A class that states no style goes by CASTER_TYPE (the official 2014 classes).
 */
export function multiclassCasterLevel(
  classes: CasterLevels[],
  /** SRD 5.2.1 counts a 2024 half caster's levels half rounded up (level_up revision 4); SRD 5.1's round down. */
  halfRoundsUpIn2024 = true,
): number {
  let total = 0;
  for (const c of classes) {
    const type = c.spellcastingStyle ?? CASTER_TYPE[c.classId];
    const roundsUp = c.rulesetId === 'dnd5e-2024' ? halfRoundsUpIn2024
      : c.slotsAtFirstLevel ?? ownSlotCounts({ ...c, level: 1 })?.some(n => n > 0);

    if (type === 'full')       total += c.level;
    else if (type === 'half')  total += (roundsUp ? Math.ceil : Math.floor)(c.level / 2);
    else if (type === 'third') total += Math.floor(c.level / 3);
  }
  return total;
}
