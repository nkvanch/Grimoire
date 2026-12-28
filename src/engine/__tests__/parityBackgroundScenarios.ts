// What a background gives and asks for, a tool had twice, and what an earlier version left out: the native background is held to the same character.
import { DEFAULT_RULES } from '../defaults';
import { acquireClass } from '../leveling';
import { backgroundMisses, declineBackgroundMisses, giveBackgroundMisses, swapBackground } from '../levelingBackground';
import { applyLanguageChoiceToEntity, applyToolChoiceToEntity } from '../levelingProficiencyChoices';
import type { Background, CharClass, ChoiceDefinition, Entity } from '../types';
import type { Providers } from './parityLevelScenarios';
import { createCharacter } from '../../content/provider/createCharacter';

type Op = { name: 'swap' | 'takeClass' | 'give' | 'decline'; id: string };
export type BackgroundGrantCase = {
  name: string;
  entity: Entity;
  backgrounds: Background[];
  op: Op;
  expected: { entity: Entity; misses: string[] };
};

const toolPick: ChoiceDefinition = {
  id: 'background_choice_mechanic_tool',
  prompt: 'Choose one gaming set.',
  kind: 'tool',
  count: 1,
  grants: [],
  required: true,
  resolved: false,
  pool: [
    { id: 'dice_set', label: 'Dice Set', value: 'dice_set' },
    { id: 'playing_cards', label: 'Playing Card Set', value: 'playing_cards' },
  ],
};
const languagePick: ChoiceDefinition = {
  id: 'background_choice_mechanic_language',
  prompt: 'Choose one language.',
  kind: 'language',
  count: 1,
  pool: 'all',
  grants: [],
  required: true,
  resolved: false,
};
const background = (id: string, more: Partial<Background>, effects: Background['features'][number]['effects']): Background => ({
  id,
  name: id,
  rulesetId: 'dnd5e-2014' as never,
  ...more,
  features: [
    {
      id: `${id}_proficiencies`,
      name: 'Proficiencies',
      description: '',
      source: { kind: 'background', refId: id },
      level: null,
      actions: [],
      choices: [],
      passive: true,
      effects,
    },
  ],
});
const gives = (target: string, value: unknown = null) => ({
  type: 'grant_proficiency' as const,
  target,
  operation: 'add' as const,
  value: value as never,
  condition: null,
});

/** Lists its tools as the background builder does, one of them unknown to the books, and languages by name in every way a person writes them. */
const mechanic = background(
  'mechanic',
  {
    languages: ['Dwarvish', 'Old Gearish and Gnomish', 'One other language of your choice'],
    pendingChoices: [toolPick, languagePick],
  },
  [gives('skill:investigation'), gives('tools', ["Smith's Tools", 'Clockwork Kit'])],
);
const locksmith = background('locksmith', {}, [gives('skill:sleight_of_hand'), gives('tool:thieves_tools')]);
const plain = background('plain', {}, [gives('skill:history')]);
const all = [mechanic, locksmith, plain];

export function buildBackgroundGrantCases(providers: Providers): BackgroundGrantCase[] {
  const p = providers.p2014;
  const make = (classId: string) =>
    createCharacter(
      p,
      {
        id: `bg-${classId}`,
        name: classId,
        classId,
        raceId: 'human',
        backgroundId: p.backgrounds()[0].id,
        level: 1,
        stats: { str: 15, dex: 14, con: 14, int: 13, wis: 13, cha: 8 },
      },
      DEFAULT_RULES,
    );
  const byId = (id: string) => all.find(b => b.id === id)!;
  const swap = (e: Entity, id: string) => swapBackground(e, byId(id), DEFAULT_RULES);
  const apply = (e: Entity, op: Op): Entity => {
    if (op.name === 'swap') return swap(e, op.id);
    if (op.name === 'takeClass') return acquireClass(e, p.getClass(op.id) as CharClass, DEFAULT_RULES, p.classes());
    return op.name === 'give' ? giveBackgroundMisses(e, byId(op.id), DEFAULT_RULES) : declineBackgroundMisses(e, byId(op.id));
  };
  const out: BackgroundGrantCase[] = [];
  const add = (name: string, entity: Entity, op: Op) => {
    const after = apply(entity, op);
    const own = all.find(b => b.id === after.identity.backgroundId);
    out.push({ name, entity, backgrounds: all, op, expected: { entity: after, misses: own ? backgroundMisses(after, own) : [] } });
    return after;
  };

  const fighter = make('fighter');
  const asked = add('gives-tools-and-languages', fighter, { name: 'swap', id: 'mechanic' });
  const pick = (kind: string) =>
    asked.choices.find(c => !c.resolved && c.definition.kind === kind && c.definition.id.includes('mechanic'))!.id;
  const answered = applyLanguageChoiceToEntity(
    applyToolChoiceToEntity(asked, pick('tool'), ['dice_set'], DEFAULT_RULES),
    pick('language'),
    ['elvish'],
    DEFAULT_RULES,
  );
  const left = add('leaves-with-its-picks', answered, { name: 'swap', id: 'plain' });
  add('comes-back-and-asks-again', left, { name: 'swap', id: 'mechanic' });

  const twice = add('a-tool-the-class-gave', make('rogue'), { name: 'swap', id: 'locksmith' });
  const instead = twice.choices.find(c => c.definition.id === 'background_choice_tool_instead_thieves_tools')!;
  add('the-tool-instead-goes-with-the-background', applyToolChoiceToEntity(twice, instead.id, ['herbalism_kit'], DEFAULT_RULES), {
    name: 'swap',
    id: 'plain',
  });
  add('a-tool-the-second-class-gives', swap(fighter, 'locksmith'), { name: 'takeClass', id: 'rogue' });
  add('no-other-tool-in-the-2024-rules', { ...make('rogue'), rulesetId: 'dnd5e-2024' as never }, { name: 'swap', id: 'locksmith' });

  const older: Entity = {
    ...asked,
    choices: asked.choices.filter(c => !c.definition.id.includes('mechanic')),
    entitlements: (asked.entitlements ?? []).filter(e => e.sourceKind !== 'background'),
    features: asked.features.map(f => (f.id === 'mechanic_proficiencies' ? { ...f, effects: f.effects.slice(0, 1) } : f)),
    proficiencies: { ...asked.proficiencies, tools: [], languages: ['common'] },
  };
  add('an-older-character-is-given-it', older, { name: 'give', id: 'mechanic' });
  add('an-older-character-says-no', older, { name: 'decline', id: 'mechanic' });
  add('a-second-class-changes-nothing-they-were-not-asked', older, { name: 'takeClass', id: 'rogue' });
  return out;
}
