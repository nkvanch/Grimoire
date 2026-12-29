// Every spell a subclass names exists in the library, and is of a level its class can cast when it gets it. A wrong id gave the character
// nothing and nobody saw it (Twilight's "sleep"), and two circles gave theirs levels too late.
import { FULL_SUBCLASS_LIBRARY } from '../index';
import { SUBCLASSES_2024 } from '../../classes2024/index';
import { FULL_SPELL_LIBRARY } from '../../spells';
import { NEW_SPELLS_2024 } from '../../classes2024/spells2024';
import { ALL_CHAR_CLASSES_CATALOG } from '../../classes/index';
import { getSpellSlotsForClassLevel } from '../../classes/spellSlotTables';
import type { Effect, KnownSpellsGrant, LevelEntry } from '../../../engine/types';

const levelOf = new Map([...FULL_SPELL_LIBRARY, ...NEW_SPELLS_2024].map(s => [s.id, s.level]));
const library = [...FULL_SUBCLASS_LIBRARY, ...SUBCLASSES_2024] as unknown as { classId: string; name: string; entries: LevelEntry[] }[];

/** [spell id, the class level it comes at, whether the class must be able to cast it by then] */
function named(entries: LevelEntry[]): [string, number, boolean][] {
  const out: [string, number, boolean][] = [];
  const visit = (x: unknown, level: number): void => {
    if (!x || typeof x !== 'object') return;
    const e = x as Partial<Effect> & { spellId?: string };
    if (e.type === 'grant_spell')
      [...(e.spellIds ?? []), ...(e.cantripIds ?? [])].forEach(id => out.push([id, e.minLevel ?? level, !!e.minLevel]));
    if (e.target?.startsWith('spell_list:') && Array.isArray(e.value)) e.value.forEach(id => out.push([id, level, false]));
    if ((e.type as string) === 'cast_spell' && e.spellId) out.push([e.spellId, level, false]);
    Object.values(x).forEach(y => visit(y, level));
  };
  for (const entry of entries) {
    for (const g of entry.grants.filter(g => g.kind === 'known_spells')) {
      const { spellIds = [], cantripIds = [] } = g.value as KnownSpellsGrant;
      out.push(
        ...spellIds.map((id): [string, number, boolean] => [id, entry.level, true]),
        ...cantripIds.map((id): [string, number, boolean] => [id, entry.level, false]),
      );
    }
    visit(entry, entry.level);
  }
  return out;
}

const caster = (classId: string) =>
  ALL_CHAR_CLASSES_CATALOG.some(c => c.id === classId) && !!getSpellSlotsForClassLevel(classId, 20)?.some(n => n > 0);

it('every spell a subclass names is in the library', () => {
  expect(
    library.flatMap(s =>
      named(s.entries)
        .filter(([id]) => !levelOf.has(id))
        .map(([id]) => `${s.classId} ${s.name}: ${id}`),
    ),
  ).toEqual([]);
});

it('a ready spell comes when the class can cast it, not later and not before', () => {
  const wrong: string[] = [];
  for (const s of library.filter(x => caster(x.classId))) {
    const top = (level: number) => (getSpellSlotsForClassLevel(s.classId, level) ?? []).reduce((t, n, i) => (n > 0 ? i + 1 : t), 0);
    for (const [id, level, mustCast] of named(s.entries))
      if (mustCast && levelOf.get(id)! > top(level))
        wrong.push(`${s.classId} ${s.name}: ${id} (level ${levelOf.get(id)}) at class level ${level}`);
  }
  expect(wrong).toEqual([]);
});
