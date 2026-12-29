// The shipped rules against the numbers of the two rule books. srd.json was typed from the books' own tables, not from the app, so a wrong
// number in our data cannot also be the number expected here. The desktop app reads a copy of the same file (tests/fixtures/rulebook/srd.json).
import book from './srd.json';
import { DEFAULT_RULES } from '../../engine/defaults';
import { makeProviders, runLevelSteps, type LevelRulesArg } from '../../engine/__tests__/parityLevelScenarios';
import { createCharacter } from '../../content/provider/createCharacter';
import { buildSrd51Pack, buildSrd521Pack } from '../../content/packs/srdPacks';
import { recomputeDerived } from '../../engine/pipeline';
import { generateAllActionCards } from '../../engine/actionCards';
import { applyPoolChoiceToEntity } from '../../engine/levelingPoolChoices';
import { extraClassSpellIds } from '../../engine/spellModifiers';
import { concentrationSaveDc } from '../../engine/concentration';
import { proficiencyBonus } from '../../engine/abilityMath';
import type { Entity } from '../../engine/types';

type Second = {
  armor: string[];
  weapons: string[];
  tools: string[];
  skills: { count: number; from?: string | string[] };
  instruments: number;
};
type BookClass = {
  hitDie: number;
  slots?: number[][];
  pact?: number[][];
  cantrips?: number[];
  known?: number[];
  prepared?: number[];
  second: Second;
  counts?: { feature: string; pool: string; uses: (number | null)[] }[];
  follows?: { feature: string; pool: string; level: number; ability: string; at: Record<string, number> }[];
};

type BookSubclass = { class: string; spells?: Record<string, string[]>; lands?: Record<string, Record<string, string[]>>; list?: string[] };
type Lineage = {
  lineage: string | null;
  cantrips: string[];
  /** id, character level, slot level it is cast at */ spells: [string, number, number][];
};

const FIXED: LevelRulesArg = { hpMode: 'fixed', customRules: {} };
const srd51 = buildSrd51Pack();
const srd521 = buildSrd521Pack();
const providers = makeProviders([srd521, srd51] as never);

/** The trait of this id, wherever it stands in the pack. */
function traitIn(x: unknown, id: string): object | undefined {
  if (!x || typeof x !== 'object') return undefined;
  if ((x as { id?: string }).id === id && 'effects' in x) return x;
  for (const part of Object.values(x)) {
    const found = traitIn(part, id);
    if (found) return found;
  }
  return undefined;
}

const EDITIONS = [
  {
    name: '5.1' as const,
    pack: srd51,
    provider: providers.p2014,
    race: 'halfling',
    background: 'acolyte',
    first: 'wizard',
    other: 'sorcerer',
    rulesetId: 'dnd5e-2014',
  },
  {
    name: '5.2.1' as const,
    pack: srd521,
    provider: providers.p2024,
    race: 'halfling_2024',
    background: 'acolyte_2024',
    first: 'wizard_2024',
    other: 'sorcerer_2024',
    rulesetId: 'dnd5e-2024',
  },
];

describe.each(EDITIONS)('SRD $name', ({ name, pack, provider, race, background, first, other, rulesetId }) => {
  const classes = Object.entries(book[name].classes as unknown as Record<string, BookClass>);
  const start = (classId: string, stats: Record<string, number> = {}): Entity =>
    createCharacter(
      provider,
      {
        id: 'book',
        name: 'Book',
        classId,
        raceId: race,
        backgroundId: background,
        level: 1,
        stats: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10, ...stats },
      },
      DEFAULT_RULES,
    );
  const up = (e: Entity, classId: string, n = 1) =>
    runLevelSteps(
      e,
      Array.from({ length: n }, () => ({ classId })),
      FIXED,
      provider,
    ).entity;
  const pool = (e: Entity, id: string) => recomputeDerived(e, DEFAULT_RULES).resources.custom.find(r => r.id === id)?.maximum ?? 0;

  /** The class from level 1 to 20, one entry a level. */
  const climb = (classId: string): Entity[] => {
    const levels = [start(classId)];
    while (levels.length < 20) levels.push(up(levels[levels.length - 1], classId));
    return levels;
  };

  it.each(classes)('%s: hit points, slots, spells and counts of all 20 levels', (classId, b) => {
    const levels = climb(classId);
    const average = b.hitDie / 2 + 1;
    // Constitution 14 is +2; a Barbarian's Primal Champion adds 4 to it at level 20
    const con = (i: number) => (i === 19 && classId.startsWith('barbarian') ? 4 : 2);
    expect(levels.map(e => e.resources.hp.maximum)).toEqual(levels.map((_, i) => b.hitDie + con(i) + i * (average + con(i))));
    if (b.slots) {
      const row = (e: Entity) =>
        Object.values(e.spellcasting?.slots ?? {})
          .map(s => s.total)
          .filter(n => n > 0);
      expect(levels.map(row)).toEqual(b.slots);
    }
    if (b.pact) {
      const pact = (e: Entity) =>
        Object.entries(e.spellcasting?.pactSlots ?? {})
          .filter(([, s]) => s.total > 0)
          .map(([tier, s]) => [s.total, Number(tier)])[0];
      expect(levels.map(pact)).toEqual(b.pact);
    }
    // the picks a level asks for, summed up to that level
    const asked = (what: RegExp) =>
      levels.map(e =>
        e.choices.filter(c => c.definition.kind === 'spell' && what.test(c.definition.id)).reduce((sum, c) => sum + c.definition.count, 0),
      );
    if (b.cantrips) expect(asked(/cantrip/)).toEqual(b.cantrips);
    const spells = b.known ?? (provider.classes().find(c => c.id === classId)?.preparedSpellsByLevel ? undefined : b.prepared);
    if (spells) expect(asked(/^(?!.*cantrip).*spells/)).toEqual(spells);
    if (b.prepared && !spells) expect(provider.classes().find(c => c.id === classId)?.preparedSpellsByLevel).toEqual(b.prepared);
    for (const count of b.counts ?? []) {
      // null: without limit, any number no day will use up
      expect({
        [count.feature]: levels.map((e, i) => (count.uses[i] === null && pool(e, count.pool) > 100 ? null : pool(e, count.pool))),
      }).toEqual({ [count.feature]: count.uses });
    }
  });

  const follows = classes.flatMap(([classId, b]) => (b.follows ?? []).map(f => [classId, f.feature, f] as const));
  it.each(follows)('%s: %s follows the ability', (classId, _name, f) => {
    const uses = Object.keys(f.at).map(score => [
      score,
      pool(up(start(classId, { [f.ability]: Number(score) }), classId, f.level - 1), f.pool),
    ]);
    expect(Object.fromEntries(uses)).toEqual(f.at);
  });

  const counted = classes.filter(([, b]) => b.counts);
  it.each(counted)('%s: a second class does not change the counts, which follow the levels of the class', (classId, b) => {
    const fighter = classes.find(([id]) => id.startsWith(classId.startsWith('fighter') ? 'rogue' : 'fighter'))![0];
    const mixed = up(up(start(classId), classId, 4), fighter, 3);
    expect(Object.fromEntries(b.counts!.map(c => [c.feature, pool(mixed, c.pool)]))).toEqual(
      Object.fromEntries(b.counts!.map(c => [c.feature, c.uses[4]])),
    );
  });

  it.each(classes)('%s as a second class', (classId, b) => {
    const from = start(classId === first ? other : first);
    const after = up(from, classId);
    const added = (kind: 'armor' | 'weapons' | 'tools') =>
      after.proficiencies[kind]
        .filter(p => !from.proficiencies[kind].includes(p))
        .map(p => (p === 'thieves_tools' ? "Thieves' Tools" : p))
        .sort();
    const asked = after.choices.filter(c => c.definition.forClassId === classId);
    const skill = asked.filter(c => c.definition.kind === 'skill');
    const labels = (c: (typeof asked)[number]) => (Array.isArray(c.definition.pool) ? c.definition.pool.map(o => o.label).sort() : []);
    expect({
      armor: added('armor'),
      weapons: added('weapons'),
      tools: added('tools'),
      skills: skill.length
        ? {
            count: skill[0].definition.count,
            from: skill[0].definition.pool === 'all' || labels(skill[0]).length === 18 ? 'any' : labels(skill[0]),
          }
        : { count: 0 },
      instruments: asked.filter(c => c.definition.kind === 'tool').reduce((n, c) => n + c.definition.count, 0),
    }).toEqual({ ...b.second, armor: [...b.second.armor].sort(), weapons: [...b.second.weapons].sort() });
    expect(after.proficiencies.savingThrows).toEqual(from.proficiencies.savingThrows);
  });

  const lineages = Object.entries(book[name].species as unknown as Record<string, Lineage[]>).flatMap(([raceId, list]) =>
    list.map(l => [raceId, l.lineage ?? '', l] as const),
  );
  it.each(lineages)('%s %s: its own spells, each from its level on and once per long rest', (raceId, lineage, l) => {
    const at = (level: number) => {
      const e = recomputeDerived(
        createCharacter(
          provider,
          {
            id: 'book',
            name: 'Book',
            classId: provider.classes().find(c => c.id.startsWith('fighter'))!.id,
            raceId,
            ancestryId: lineage || undefined,
            backgroundId: background,
            level,
            subrace: provider
              .races()
              .find(r => r.id === raceId)
              ?.subraces?.find(s => s.id.endsWith('_medium')),
            stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
          },
          DEFAULT_RULES,
        ),
        DEFAULT_RULES,
      );
      const cast = generateAllActionCards(e).flatMap(card => {
        const f = e.features.find(x => x.id === card.featureId);
        const spell = f?.abilityEffects?.find(x => x.type === 'cast_spell');
        return f && spell
          ? [
              [
                (spell as { spellId: string }).spellId,
                e.resources.custom.find(r => r.id === f.activation?.resourceCost?.resourceId)?.maximum,
              ],
            ]
          : [];
      });
      return { cantrips: [...(e.spellcasting?.cantrips ?? [])].sort(), cast };
    };
    const book5 = (level: number) => ({ cantrips: l.cantrips, cast: l.spells.filter(([, from]) => from <= level).map(([id]) => [id, 1]) });
    expect([1, 2, 3, 4, 5].map(at)).toEqual([1, 2, 3, 4, 5].map(book5));
  });

  const slug = (id: string) => (provider.getSpell(id) ?? { name: id }).name.toLowerCase().replace(/'/g, '').replace(/[ /]/g, '_');
  const built = (classId: string, level: number, subclassId?: string) =>
    createCharacter(
      provider,
      {
        id: 'book',
        name: 'Book',
        classId,
        raceId: race,
        backgroundId: background,
        level,
        subclassId,
        stats: { str: 10, dex: race === 'halfling' ? 8 : 10, con: 10, int: 10, wis: 10, cha: 10 },
      },
      DEFAULT_RULES,
    );
  /** What the subclass gives on top of the class: the spells ready to cast before anything is picked. */
  const subclassSpells = (classId: string, level: number, subclassId: string, land?: string) => {
    let e = built(classId, level, subclassId);
    const pick =
      land &&
      e.choices.find(
        c =>
          c.definition.kind === 'feature_pool' &&
          Array.isArray(c.definition.pool) &&
          c.definition.pool.some(o => o.label.toLowerCase().startsWith(land)),
      );
    if (pick)
      e = recomputeDerived(
        applyPoolChoiceToEntity(
          e,
          pick.id,
          [(pick.definition.pool as { id: string; label: string }[]).find(o => o.label.toLowerCase().startsWith(land))!.id],
          DEFAULT_RULES,
        ),
        DEFAULT_RULES,
      );
    const own = built(classId, level).spellcasting?.known ?? [];
    return (e.spellcasting?.known ?? [])
      .filter(id => !own.includes(id))
      .map(slug)
      .sort();
  };
  const subclasses = Object.entries(book[name].subclasses as unknown as Record<string, BookSubclass>);
  const always = subclasses.flatMap(([id, s]) =>
    s.spells ? [[id, '', s.class, s.spells] as const] : Object.entries(s.lands ?? {}).map(([land, t]) => [id, land, s.class, t] as const),
  );
  it.each(always)('%s %s: its spells are always ready, from their level on', (id, land, classId, table) => {
    const steps = Object.keys(table).map(Number);
    const levels = [...new Set(steps.flatMap(l => (l > 1 ? [l - 1, l] : [l])))];
    expect(levels.map(l => [l, subclassSpells(classId, l, id, land || undefined)])).toEqual(
      levels.map(l => [
        l,
        steps
          .filter(s => s <= l)
          .flatMap(s => table[s])
          .sort(),
      ]),
    );
  });

  const [landId, landClass] = subclasses.filter(([, s]) => s.lands).map(([id, s]) => [id, s])[0] as [string, BookSubclass];
  it(`${landId}: levels in another class bring no more of its spells`, () => {
    const [land, table] = Object.entries(landClass.lands!)[0];
    let e = built(landClass.class, 3, landId);
    const pick = e.choices.find(
      c =>
        c.definition.kind === 'feature_pool' &&
        Array.isArray(c.definition.pool) &&
        c.definition.pool.some(o => o.label.toLowerCase().startsWith(land)),
    )!;
    e = applyPoolChoiceToEntity(
      e,
      pick.id,
      [(pick.definition.pool as { id: string; label: string }[]).find(o => o.label.toLowerCase().startsWith(land))!.id],
      DEFAULT_RULES,
    );
    const known = recomputeDerived(up(e, first, 6), DEFAULT_RULES).spellcasting!.known.map(slug);
    expect(known.filter(id => table['3'].includes(id)).sort()).toEqual([...table['3']].sort());
    expect(known.filter(id => ['5', '7', '9'].some(l => table[l].includes(id)))).toEqual([]);
  });

  for (const [id, s] of subclasses.filter(([, x]) => x.list))
    it(`${id}: its spells are added to the list of the class`, () => {
      const e = built(s.class, 1, id);
      expect(extraClassSpellIds(e, s.class).map(slug).sort()).toEqual([...s.list!].sort());
    });

  it.each(Object.entries(book[name].saves))('%s: saving throw proficiencies', (classId, s) => {
    const of = (level: number) => {
      const e = built(classId, level);
      return Object.entries(e.derived.savingThrows)
        .filter(([, bonus]) => bonus === e.derived.proficiencyBonus)
        .map(([ab]) => ab);
    };
    expect([of(s.from - 1), of(s.from)]).toEqual([provider.getClass(classId)!.savingThrows, s.to]);
    // as a second class it gives no saves of its own, only what its later level adds, and never twice
    const mixed = up(up(start(first), classId, s.from), first);
    expect(Math.max(...Object.values(recomputeDerived(mixed, DEFAULT_RULES).derived.savingThrows))).toBeLessThanOrEqual(
      2 + mixed.derived.proficiencyBonus,
    );
  });

  it.each(book[name].dice as unknown as { trait: string; class?: string; subclass?: string; at: Record<string, string> }[])(
    'the dice of $trait grow with the level in the class that gives it',
    ({ trait, class: classId, subclass, at }) => {
      const record = { ...traitIn(pack, trait), isActive: true };
      const shown = (e: Entity) => {
        const cards = generateAllActionCards({ ...e, features: [...e.features.filter(f => f.id !== trait), record as never] });
        return /\d+d\d+/.exec(cards.find(c => c.featureId === trait)?.layer2 ?? '')?.[0];
      };
      let dice = '';
      for (let level = 1; level <= 20; level++) {
        dice = at[level] ?? dice;
        if (!dice) continue;
        const e = built(classId ?? 'fighter' + first.slice('wizard'.length), level, subclass);
        expect([level, shown(e)]).toEqual([level, dice]);
        // levels in another class count for a species, not for a class
        if (classId && level <= 14)
          expect([level, 'and six in another class', shown(up(e, first, 6))]).toEqual([level, 'and six in another class', dice]);
      }
    },
  );

  it(`${book[name].addsToEverySave.feature} adds the ability to every saving throw`, () => {
    const { class: classId, level, ability, at } = book[name].addsToEverySave;
    const saves = (score: string, atLevel: number) =>
      Object.values(up(start(classId, { [ability]: Number(score), con: 10 }), classId, atLevel - 1).derived.savingThrows);
    const more = (score: string) => saves(score, level).map((bonus, i) => bonus - saves(score, level - 1)[i]);
    // the proficiency bonus is the same at both levels, so all that changes is the feature
    expect(Object.fromEntries(Object.keys(at).map(score => [score, more(score)]))).toEqual(
      Object.fromEntries(Object.entries(at).map(([score, bonus]) => [score, Array(6).fill(bonus)])),
    );
  });

  const secrets = (
    book[name] as { anyClassSpells?: { class: string; levels: Record<string, number>; subclass: Record<string, Record<string, number>> } }
  ).anyClassSpells;
  (secrets ? it : it.skip)('Magical Secrets offers the spells of every class', () => {
    const { class: classId, levels, subclass } = secrets!;
    const fromAny = (subclassId?: string) =>
      Object.fromEntries(
        built(classId, 20, subclassId)
          .choices.filter(c => c.definition.kind === 'spell' && c.definition.spellFilter?.lists === 'any')
          .map(c => [c.definition.id.split('_').pop(), c.definition.count]),
      );
    expect(fromAny()).toEqual(levels);
    for (const [id, more] of Object.entries(subclass)) expect(fromAny(id)).toEqual({ ...levels, ...more });
  });

  it('the save to keep concentration', () => {
    expect(book[name].concentrationDc.map(([damage]) => [damage, concentrationSaveDc(damage, rulesetId as never)])).toEqual(
      book[name].concentrationDc,
    );
  });
});

it('the proficiency bonus of each level', () => {
  expect(book.proficiencyBonus.map((_, i) => proficiencyBonus(i + 1))).toEqual(book.proficiencyBonus);
});
