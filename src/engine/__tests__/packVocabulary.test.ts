// Decision 5: a skill, tool or language a pack adds reaches a character the way the books' do: granted, chosen, offered, worked out.
import { registerPackVocabulary } from '../../content/vocabulary';
import { recomputeDerived } from '../pipeline';
import { resolveChoice } from '../levelingResolveChoice';
import { eligibleLanguageOptions, eligibleToolOptions } from '../choiceEligibility';
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { explainValue } from '../audit';
import type { ChoiceDefinition, Effect, Entity, FeatureInstance } from '../types';
import type { GenericDefinition } from '../genericDefinitions';

const rec = (type: string, id: string, values: Record<string, unknown>): GenericDefinition => ({
  type,
  id,
  name: id,
  record: { id, ...values },
});
const PACK = [
  rec('dnd5e.skill', 'seamanship', { name: 'Seamanship', ability: 'wis' }),
  rec('dnd5e.tool', 'astrolabe', { name: 'Astrolabe', group: 'navigation' }),
  rec('dnd5e.language', 'aquan', { name: 'Aquan', group: 'elemental' }),
];
beforeEach(() => registerPackVocabulary(PACK));
afterEach(() => registerPackVocabulary([]));

const feature = (effects: Partial<Effect>[]): FeatureInstance => ({
  id: 'sea_legs',
  name: 'Sea Legs',
  description: '',
  source: { kind: 'class', refId: 'test' },
  level: 1,
  effects: effects.map(e => ({ type: 'grant_proficiency', target: '', operation: 'add', value: null, condition: null, ...e })),
  actions: [],
  choices: [],
  passive: true,
  isActive: true,
});

it('a feature that grants a pack skill gives the character its entry, trained, with the ability the pack says', () => {
  const e: Entity = { ...makeEmptyEntity('x'), features: [feature([{ target: 'skill:seamanship' }])] };
  const after = recomputeDerived(e, DEFAULT_RULES);
  expect(after.skills.skills['seamanship' as never]).toEqual({ ability: 'wis', trained: true, expertise: false, bonus: null });
});

it("an untrained pack skill's breakdown shows its ability modifier, as a book skill's does", () => {
  const e = makeEmptyEntity('x');
  const withWis: Entity = { ...e, stats: { ...e.stats, wis: 14 } };
  expect(explainValue(withWis, 'seamanship', DEFAULT_RULES).entries.map(x => [x.label, x.value])).toEqual([['WIS modifier', 2]]);
});

it('a skill no vocabulary knows is still dropped, as before', () => {
  const e: Entity = { ...makeEmptyEntity('x'), features: [feature([{ target: 'skill:juggling' }])] };
  expect('juggling' in recomputeDerived(e, DEFAULT_RULES).skills.skills).toBe(false);
});

it('a "choose a skill" choice can be resolved to a pack skill, which the character then has', () => {
  const def: ChoiceDefinition = {
    id: 'skill_pick',
    prompt: 'Choose a skill',
    kind: 'skill',
    count: 1,
    pool: [{ id: 'seamanship', label: 'Seamanship', value: 'seamanship' }],
    grants: [],
    required: true,
    resolved: false,
  };
  const e: Entity = { ...makeEmptyEntity('x'), choices: [{ id: 'c1', definition: def, grantedAt: 1, resolved: false, selections: [] }] };
  const after = recomputeDerived(resolveChoice(e, 'c1', ['seamanship'], DEFAULT_RULES), DEFAULT_RULES);
  expect(after.skills.skills['seamanship' as never]).toMatchObject({ trained: true, ability: 'wis' });
});

it('a pack tool is offered by "all", in its own group; a pack language group is offered by "all" too', () => {
  const e = makeEmptyEntity('x');
  expect(eligibleToolOptions(e, 'all').find(o => o.id === 'astrolabe')).toMatchObject({ label: 'Astrolabe', group: 'navigation' });
  expect(eligibleLanguageOptions(e, 'all').find(o => o.id === 'aquan')).toMatchObject({ label: 'Aquan', group: 'elemental' });
  expect(eligibleLanguageOptions(e, 'all').some(o => o.id === 'thieves_cant')).toBe(false); // the books' secret group stays out
});
