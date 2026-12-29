// "Why is this 9?": the lines a number is explained with add up to the number the sheet shows, for every class of both editions at level 20.
import { DEFAULT_RULES } from '../defaults';
import { makeProviders } from './parityLevelScenarios';
import { createCharacter } from '../../content/provider/createCharacter';
import { buildSrd51Pack, buildSrd521Pack } from '../../content/packs/srdPacks';
import { explainValue } from '../audit';
import { skillCheckBonus } from '../skillCheck';
import type { Ability, Entity, SkillName } from '../types';

const providers = makeProviders([buildSrd521Pack(), buildSrd51Pack()] as never);
const cases = [
  ...providers.p2014.classes().map(c => ['5.1', c.id, providers.p2014, 'halfling', 'acolyte'] as const),
  ...providers.p2024.classes().map(c => ['5.2.1', c.id, providers.p2024, 'halfling_2024', 'acolyte_2024'] as const),
];
const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** [what the sheet shows, what the lines add up to], for each number where the two differ */
function apart(e: Entity) {
  const shown: [string, number | null | undefined][] = [
    ...ABILITIES.map((ab): [string, number] => [`save_${ab}`, e.derived.savingThrows[ab]]),
    ...Object.keys(e.skills.skills).map((s): [string, number] => [
      s,
      skillCheckBonus(e, s as SkillName, e.skills.skills[s as SkillName].ability),
    ]),
    ['initiative', e.derived.initiative],
    ['ac', e.derived.ac],
    ['speed', e.derived.speed],
    ['passivePerception', e.derived.passivePerception],
    ['spellSaveDC', e.spellcasting ? e.derived.spellSaveDC : 0],
    ['spellAttackBonus', e.spellcasting ? e.derived.spellAttackBonus : 0],
  ];
  return shown
    .filter(([stat, n]) => explainValue(e, stat, DEFAULT_RULES).total !== (n ?? 0))
    .map(([stat, n]) => [stat, n, explainValue(e, stat, DEFAULT_RULES).total]);
}

it.each(cases)('SRD %s, %s', (_edition, classId, provider, raceId, backgroundId) => {
  const e = createCharacter(
    provider,
    {
      id: 'why',
      name: 'Why',
      classId,
      raceId,
      backgroundId,
      level: 20,
      stats: { str: 10, dex: 14, con: 12, int: 16, wis: 14, cha: 16 },
    },
    DEFAULT_RULES,
  );
  expect(apart(e)).toEqual([]);
});
