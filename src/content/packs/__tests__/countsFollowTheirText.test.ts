// A count that is a fixed number, and dice that never grow, beside a text that says otherwise.
// A text that says "a number of times equal to your Charisma modifier" needs a count that follows Charisma. Before this test the text was right and the
// count beside it was a fixed 3, in 45 places. It reads what the packs hold, so it goes for every edition.
import { buildSrd51Pack, buildSrd521Pack } from '../srdPacks';
import type { CountFormula } from '../../../engine/types';

type Count = CountFormula & { resourceId: string; name: string; maximum: number };
type Dice = { dice?: string; diceByLevel?: { level: number; dice: string }[] };
type Trait = {
  id: string;
  name: string;
  description: string;
  activation?: { resourceCost?: { resourceId?: string } | null } | null;
  abilityEffects?: Dice[];
};

const ABILITY: Record<string, string> = {
  str: 'str',
  dex: 'dex',
  con: 'con',
  int: 'int',
  wis: 'wis',
  cha: 'cha',
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

/** What the text says the number of uses is, or null when it says none. */
export function saidCount(text: string): string | null {
  // "a number of times equal to …", "uses equal to …", "a pool of d6s equal to …", "you have X dice, the number is …"
  const m =
    /\b(?:number of times|number of uses|times|uses|usable|a number of (?:these dice|d\d+ \w+ dice)|pool of [^.;]{0,40})\b[^.;:]{0,40}?\bequal to ([^.;:(]+)/i.exec(
      text,
    );
  if (!m) return null;
  const what = m[1].toLowerCase();
  const plus = /^(?:1|one) (?:plus|\+)|\+ ?1\b|plus (?:1|one)\b/.test(what) ? '+1' : '';
  const ability = /\b(strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha)\b[a-z ]{0,8}\bmod/.exec(what);
  if (ability) return ABILITY[ability[1]] + plus;
  const times = /\b(?:twice|two times|double|2 ?[x×])/.test(what) ? 2 : 1;
  if (/proficiency bonus/.test(what)) return `proficiency x${times}${plus}`;
  const five = /\b(?:five times|5 ?[x×])/.test(what) ? 5 : times;
  if (/\blevel/.test(what) && !/half/.test(what)) return `level x${five}${plus}`;
  return null;
}

/** The dice a text names for a later level: "(2d8 at level 14)", "6d6 at level 5, 8d6 at 10". */
export const saidDice = (text: string) =>
  [...text.matchAll(/(\d+d\d+)[^.;()\d]{0,25}\bat (?:level )?(\d+)/g)].map(([, dice, level]) => ({ level: Number(level), dice }));

const followed = (c: CountFormula): string =>
  (c.perAbilityModifier
    ? c.perAbilityModifier
    : c.perProficiencyBonus
      ? `proficiency x${Number(c.perProficiencyBonus)}`
      : c.perLevel
        ? `level x${c.perLevel}`
        : 'a fixed number') + (c.maximumPlus ? `+${c.maximumPlus}` : '');

// A count the app cannot follow, and why.
const NOT_FOLLOWED: Record<string, string> = {};

const packs = {
  'SRD 5.1': buildSrd51Pack(),
  'SRD 5.2.1': buildSrd521Pack(),
};

/** The traits and the counts of one record, wherever they stand in it. */
function read(record: unknown) {
  const traits: Trait[] = [],
    counts: Count[] = [];
  const raised = new Set<string>(); // by the class's own table, level by level
  const visit = (x: unknown): void => {
    if (!x || typeof x !== 'object') return;
    const r = x as Partial<Trait & Count> & { newMaximum?: number };
    if (typeof r.resourceId === 'string' && typeof r.newMaximum === 'number') raised.add(r.resourceId);
    if (typeof r.resourceId === 'string' && typeof r.maximum === 'number') counts.push(r as Count);
    if (typeof r.id === 'string' && typeof r.name === 'string' && typeof r.description === 'string') traits.push(r as Trait);
    Object.values(x).forEach(visit);
  };
  visit(record);
  return { traits, counts, raised };
}

describe.each(Object.entries(packs))('%s', (_, pack) => {
  const records = (['races', 'subraces', 'classes', 'subclasses', 'feats', 'backgrounds'] as const).flatMap(type =>
    ((pack.homebrew as Record<string, { id: string }[] | undefined>)[type] ?? []).map(r => [`${type} ${r.id}`, r] as const),
  );

  it('a count follows what its text says', () => {
    const wrong: string[] = [];
    for (const [where, record] of records) {
      const { traits, counts, raised } = read(record);
      for (const t of traits) {
        const said = saidCount(t.description);
        if (!said || NOT_FOLLOWED[t.id]) continue;
        const id = t.activation?.resourceCost?.resourceId;
        const count =
          counts.find(c => c.resourceId === id) ??
          counts.find(c => c.name.toLowerCase().startsWith(t.name.toLowerCase()) || t.description.includes(c.name));
        if (count && raised.has(count.resourceId)) continue;
        const has = count ? followed(count) : 'no count';
        if (has !== said) wrong.push(`${where} ${t.id}: the text says ${said}, the app has ${has}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('dice grow at the levels their text says', () => {
    const wrong: string[] = [];
    for (const [where, record] of records)
      for (const t of read(record).traits) {
        const rolled = (t.abilityEffects ?? []).filter(e => e.dice);
        const grown = rolled.flatMap(e => [{ level: 1, dice: e.dice }, ...(e.diceByLevel ?? [])]);
        for (const said of rolled.length ? saidDice(t.description) : [])
          if (!grown.some(g => g.level === said.level && g.dice === said.dice))
            wrong.push(`${where} ${t.id}: ${said.dice} at level ${said.level}`);
      }
    expect(wrong).toEqual([]);
  });

  it('a count does not say in its name that it does not follow', () => {
    const names = records
      .flatMap(([, r]) => read(r).counts)
      .filter(c => /scales with|equal to|proficiency bonus|modifier/i.test(c.name))
      .map(c => c.name);
    expect(names).toEqual([]);
  });
});

it('reads a sentence the way a person does', () => {
  expect(saidCount('You can use it a number of times equal to your Charisma modifier (minimum once).')).toBe('cha');
  expect(saidCount('a number of times equal to 1 + your Charisma modifier')).toBe('cha+1');
  expect(saidCount('Usable a number of times equal to your proficiency bonus per long rest')).toBe('proficiency x1');
  expect(saidCount('You have a pool of d6s equal to twice your proficiency bonus.')).toBe('proficiency x2');
  expect(saidCount('You have a pool of healing power equal to 5× your paladin level.')).toBe('level x5');
  expect(saidCount('The target takes damage equal to your Charisma modifier.')).toBeNull();
  expect(saidCount('For a number of hours equal to your level')).toBeNull();
  expect(saidDice('Deal an extra 1d8 fire damage (2d8 at level 14).')).toEqual([{ level: 14, dice: '2d8' }]);
  expect(saidDice('Your d6 is a d8. It becomes 6d6 at level 5, 8d6 at 10.')).toEqual([
    { level: 5, dice: '6d6' },
    { level: 10, dice: '8d6' },
  ]);
});
