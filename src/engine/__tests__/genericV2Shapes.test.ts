// The desktop's v2 class and race shapes on the phone (core/ruleset/dnd5e/Dnd5eSchemasV2.cpp; cases from tests/test_v2.cpp): a record of
// `dnd5e.class.v2` or `dnd5e.race.v2` in a package is checked as the desktop checks it, its requirement trees and custom learning too.
import { categoryOf, type GenericDefinition } from '../genericDefinitions';
import { checkGenericRecord } from '../genericForm';
import { checkMechanics } from '../genericMechanics';
import { checkGenericImport } from '../genericImport';

const shapeOf = (kind: 'class' | 'race') => categoryOf({ type: `dnd5e.${kind}.v2` }, [])!;
const check = (kind: 'class' | 'race', record: Record<string, unknown>) => checkGenericRecord(record, shapeOf(kind), []);
const errorUnder = (issues: { path: string }[], prefix: string) => issues.some(i => i.path.startsWith(prefix));
const cls = (extra: Record<string, unknown>) => ({ id: 'c', name: 'C', health: { hitDie: 8 }, ...extra });

it('hit points: nothing, a fixed number or a formula; a broken formula, a variable it may not use or a number below 1 refused', () => {
  expect(check('class', cls({}))).toEqual([]);
  expect(check('class', cls({ health: { hitDie: 8, startingHp: { fixed: 12 } } }))).toEqual([]);
  expect(
    check('class', cls({ health: { hitDie: 8, startingHp: { fixed: '8 + con_modifier' }, hpPerLevel: { fixed: '1d8 + con_modifier' } } })),
  ).toEqual([]);
  expect(errorUnder(check('class', cls({ health: { hitDie: 8, startingHp: { fixed: '8 +' } } })), 'health.startingHp')).toBe(true);
  expect(errorUnder(check('class', cls({ health: { hitDie: 8, hpPerLevel: { fixed: '5 + wis_modifier' } } })), 'health.hpPerLevel')).toBe(
    true,
  );
  expect(errorUnder(check('class', cls({ health: { hitDie: 8, startingHp: { fixed: 0 } } })), 'health.startingHp')).toBe(true);
  expect(errorUnder(check('class', cls({ health: { hitDie: 'd8' } })), 'health.hitDie')).toBe(true);
});

it("a fixed value and a player's choice are checked against the same contract, for a class and a race", () => {
  const pick = [{ id: 'pick', output: { kind: 'enum', constraints: { options: ['int', 'wis'] } } }];
  const casting = (ability: unknown, choices: unknown[] = []) => cls({ casting: [{ id: 'a', ability }], choices });
  expect(check('class', casting({ fixed: 'wis' }))).toEqual([]);
  expect(check('class', casting({ choiceId: 'pick' }, pick))).toEqual([]);
  expect(errorUnder(check('class', casting({ fixed: 'luck' })), 'casting[0].ability')).toBe(true);
  expect(errorUnder(check('class', casting({ choiceId: 'nope' }, pick)), 'casting[0].ability')).toBe(true);
  const tooWide = [{ id: 'pick', output: { kind: 'enum', constraints: { options: ['int', 'luck'] } } }];
  expect(errorUnder(check('class', casting({ choiceId: 'pick' }, tooWide)), 'casting[0].ability')).toBe(true);
  expect(errorUnder(check('class', casting({ fixed: 'wis', choiceId: 'pick' }, pick)), 'casting[0].ability')).toBe(true);
  expect(errorUnder(check('class', casting({}, pick)), 'casting[0].ability')).toBe(true);

  const sizes = (options: string[]) => [{ id: 's', output: { kind: 'enum', constraints: { options } } }];
  expect(check('race', { id: 'r', name: 'R', features: [], size: { choiceId: 's' }, choices: sizes(['Small', 'Medium']) })).toEqual([]);
  expect(
    errorUnder(check('race', { id: 'r', name: 'R', features: [], size: { choiceId: 's' }, choices: sizes(['Small', 'Colossal']) }), 'size'),
  ).toBe(true);
  expect(check('race', { id: 'r', name: 'R', features: [], size: { fixed: 'Large' }, languages: { fixed: ['Common', 'Elvish'] } })).toEqual(
    [],
  );
  expect(errorUnder(check('race', { id: 'r', name: 'R', features: [], languages: { fixed: 'Common' } }), 'languages')).toBe(true);
});

it('several casting systems, each with its own id; equipment with quantities, packages, alternatives and wealth', () => {
  const two = cls({
    casting: [
      { id: 'arcane', style: 'full', ability: { fixed: 'int' }, learningModel: 'spellbook_prepared', startLevel: 1 },
      { id: 'pact', style: 'pact', ability: { fixed: 'cha' }, learningModel: 'known', ritualCasting: 'known' },
    ],
  });
  expect(check('class', two)).toEqual([]);
  expect(errorUnder(check('class', cls({ casting: [{ id: 'x' }, { id: 'x' }] })), 'casting')).toBe(true);
  expect(errorUnder(check('class', cls({ casting: [{ id: 'x', style: 'third' }] })), 'casting[0].style')).toBe(true);

  const rich = cls({
    startingEquipment: {
      fixed: [{ item: 'dagger', qty: 2 }],
      packages: [{ id: 'burglar', label: "Burglar's pack", items: [{ item: 'lantern', qty: 1 }] }],
      alternatives: [
        {
          id: 'weapon',
          choose: 1,
          options: [
            { id: 'a', items: [{ item: 'rapier', qty: 1 }] },
            { id: 'b', items: [] },
          ],
        },
      ],
      wealth: '5d4 * 10',
    },
  });
  expect(check('class', rich)).toEqual([]);
  expect(
    errorUnder(check('class', cls({ startingEquipment: { fixed: [{ item: 'dagger', qty: 0 }] } })), 'startingEquipment.fixed[0].qty'),
  ).toBe(true);
  const lonely = cls({ startingEquipment: { alternatives: [{ id: 'w', options: [{ id: 'a', items: [] }] }] } });
  expect(errorUnder(check('class', lonely), 'startingEquipment.alternatives[0].options')).toBe(true); // a choice of one is no choice
  expect(errorUnder(check('class', cls({ startingEquipment: { wealth: '5d4 *' } })), 'startingEquipment.wealth')).toBe(true);
});

it('requirements are a tree of predicates the app knows; custom spell learning can only be written down', () => {
  const tree = cls({
    entryRequirements: {
      combine: 'all',
      children: [
        { predicate: 'ability_score_at_least', parameters: { ability: 'str', score: 13 } },
        { combine: 'any', children: [{ predicate: 'has_feature', parameters: { id: 'a' } }, { predicate: 'can_fly' }] },
      ],
    },
  });
  expect(check('class', tree)).toEqual([]);
  expect(checkMechanics(tree, shapeOf('class'), [])).toEqual([
    { path: 'entryRequirements.children[1].children[1]', message: "unrecognized requirement_predicate operator 'can_fly'" },
  ]);
  expect(
    errorUnder(
      check('class', cls({ entryRequirements: { predicate: 'p', children: [{ parameters: {} }] } })),
      'entryRequirements.children[0]',
    ),
  ).toBe(true); // neither a predicate nor children: says nothing
  expect(errorUnder(check('class', cls({ entryRequirements: { predicate: 'p', combine: 'xor' } })), 'entryRequirements.combine')).toBe(
    true,
  );

  const learning = (customLearning: unknown) => cls({ casting: [{ id: 'primary', learningModel: 'custom', customLearning }] });
  const manual = learning({
    type: 'grimoire.manual_instruction',
    description: 'Spells are learned from dreams.',
    resolutionAuthority: 'gm',
  });
  expect([...check('class', manual), ...checkMechanics(manual, shapeOf('class'), [])]).toEqual([]);
  expect(checkMechanics(learning({ type: 'learn_from_dreams' }), shapeOf('class'), [])).toEqual([
    { path: 'casting[0].customLearning', message: "unrecognized casting_learning operator 'learn_from_dreams'" },
  ]);
});

it('a v2 class travels in a package and is checked on the way in, its own choices consulted', () => {
  const seer = (record: Record<string, unknown>): GenericDefinition => ({ type: 'dnd5e.class.v2', id: 'hb_seer', name: 'Seer', record });
  const good = {
    id: 'hb_seer',
    name: 'Seer',
    health: { hitDie: 6, startingHp: { fixed: '6 + con_modifier' } },
    casting: [{ id: 'sight', style: 'full', ability: { choiceId: 'stat' } }],
    choices: [{ id: 'stat', output: { kind: 'enum', constraints: { options: ['int', 'wis'] } } }],
  };
  expect(checkGenericImport([seer(good)], [])).toEqual({ problems: [], uncheckedTypes: [] });
  const dangling = { id: 'hb_seer', name: 'Seer', health: { hitDie: 6 }, casting: [{ id: 'sight', ability: { choiceId: 'stat' } }] };
  const refused = checkGenericImport([seer(dangling)], []);
  expect(refused.problems).toHaveLength(1);
  expect(refused.problems[0]).toContain('generic "dnd5e.class.v2" "hb_seer": casting[0].ability');
});
