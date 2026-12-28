// Infusions and extra options people make: how a record of either kind is written, where it is offered, and what taking it changes.
import { applyPoolChoiceToEntity, replacePoolOption, replaceableOptions } from '../../engine/levelingPoolChoices';
import { infuseItem, learnableInfusions } from '../../engine/knownInfusions';
import { DEFAULT_RULES, makeEmptyEntity } from '../../engine/defaults';
import { recomputeDerived } from '../../engine/pipeline';
import type { ChoiceDefinition, DraftTrait, Entity, Feature } from '../../engine/types';
import { checkGenericRecord } from '../../engine/genericForm';
import { categoryOf, genericKey, type GenericDefinition } from '../../engine/genericDefinitions';
import { infusions } from '../runtimeRules';
import { INFUSION_RECORD, OPTION_RECORD, optionsOf, registerHomebrewOptions } from '../homebrewOptions';
import { infusionRecord, optionErrors, opensInBuilder, optionLists, optionRecord, type OwnOptionDraft } from '../homebrewOptionCompile';
import { newDraftTrait } from '../traitCompiler';

const draft = (name: string, trait: Partial<DraftTrait>, over: Partial<OwnOptionDraft> = {}): OwnOptionDraft => ({
  name,
  description: `${name}, in short.`,
  minLevel: '',
  itemType: '',
  lists: [],
  trait: { ...newDraftTrait(name), ...trait },
  ...over,
});
const feature = (id: string): Feature => ({
  id,
  name: id,
  description: '',
  source: { kind: 'class', refId: 'duelist' },
  level: null,
  actions: [],
  choices: [],
  passive: true,
  effects: [],
});
const tricks = (id: string, extra: Partial<ChoiceDefinition> = {}): ChoiceDefinition => ({
  id,
  prompt: 'Tricks: choose one.',
  kind: 'feature_pool',
  count: 1,
  pool: ['feint', 'parry'].map(o => ({ id: o, label: o, value: feature(o) })),
  grants: [],
  required: true,
  resolved: false,
  ...extra,
});
const character = (definition: ChoiceDefinition, level = 3): Entity => {
  const e = makeEmptyEntity('c1');
  return {
    ...e,
    identity: { ...e.identity, classId: 'duelist', level, classes: [{ classId: 'duelist', subclassId: null, level }] },
    choices: [{ id: 'ch', definition, grantedAt: 3, resolved: false, selections: [] }],
  } as unknown as Entity;
};
const problems = (d: GenericDefinition) => checkGenericRecord(d.record, categoryOf(d, []), []);
const register = (...records: GenericDefinition[]) => registerHomebrewOptions(records);
afterEach(() => registerHomebrewOptions([]));

describe('a homebrew infusion', () => {
  const keen = () =>
    infusionRecord(
      draft('Keen Grip', { effectKind: 'stat_bonus', statTarget: 'this_weapon', statAmount: '1' }, { minLevel: '2', itemType: 'weapon' }),
      'keen_grip',
    );

  it('is a record both apps can check, with the feature its item carries', () => {
    const record = keen();
    expect(genericKey(record)).toBe(`generic:${INFUSION_RECORD}:keen_grip`);
    expect(categoryOf(record, [])).toBeDefined();
    expect(problems(record)).toEqual([]);
    expect(record.record).toMatchObject({
      minLevel: 2,
      itemType: 'weapon',
      feature: {
        id: 'infusion_keen_grip',
        source: { kind: 'item', refId: 'infusion_keen_grip' },
        effects: [{ target: 'this_weapon', operation: 'add', value: 1 }],
      },
    });
  });

  it('is learned at its level and changes the weapon it is put on', () => {
    register(keen());
    expect(infusions().find(i => i.id === 'keen_grip')).toMatchObject({ name: 'Keen Grip', homebrew: true });
    const e = character(tricks('t'), 2);
    expect(learnableInfusions(character(tricks('t'), 1)).some(i => i.id === 'keen_grip')).toBe(false);
    const holder: Entity = {
      ...e,
      knownInfusionIds: ['keen_grip'],
      features: [
        {
          ...feature('hands'),
          isActive: true,
          effects: [{ type: 'stat_modifier', target: 'infusion_capacity', operation: 'add', value: 1, condition: null }],
        },
      ],
      inventory: { ...e.inventory, equipped: [{ id: 'i1', itemId: 'dagger', quantity: 1, attuned: false, features: [] }] },
    };
    const after = infuseItem(recomputeDerived(holder, DEFAULT_RULES), 'dagger', 'keen_grip', undefined, 'i1');
    expect(after.inventory.equipped[0].infusedWith).toBe('keen_grip');
    expect(after.inventory.equipped[0].features?.[0].effects[0]).toMatchObject({ target: 'this_weapon', value: 1 });
  });

  it('that says nothing the app can count is told by its text', () => {
    register(infusionRecord(draft('Whispering Steel', {}), 'whispering_steel'));
    expect(infusions().find(i => i.id === 'whispering_steel')?.feature).toBeNull();
  });
});

describe('a homebrew option', () => {
  const riposte = (over: Partial<OwnOptionDraft> = {}) =>
    optionRecord(
      draft('Sudden Riposte', { effectKind: 'ac_bonus', acBonusAmount: '1' }, { lists: ['tricks_3', 'tricks_7'], ...over }),
      'sudden_riposte',
    );

  it('is offered in the lists it names, after their own, and nowhere else', () => {
    register(riposte());
    expect(problems(riposte())).toEqual([]);
    expect(optionsOf(tricks('tricks_3')).map(o => o.id)).toEqual(['feint', 'parry', 'option_sudden_riposte']);
    expect(optionsOf(tricks('other_3')).map(o => o.id)).toEqual(['feint', 'parry']);
  });

  it('waits for its level, and one that was not picked is not written on the character', () => {
    register(riposte({ minLevel: '5' }));
    const e = recomputeDerived(character(tricks('tricks_3')), DEFAULT_RULES);
    expect(() => applyPoolChoiceToEntity(e, 'ch', ['option_sudden_riposte'], DEFAULT_RULES)).toThrow('Level 5+');
    const after = applyPoolChoiceToEntity(e, 'ch', ['feint'], DEFAULT_RULES);
    expect((after.choices[0].definition.pool as { id: string }[]).map(o => o.id)).toEqual(['feint', 'parry']);
  });

  it('can be swapped in and out where the list allows swapping', () => {
    register(riposte());
    const swappable = tricks('tricks_3', { replace: { timing: 'level_up', rule: '' } });
    const start = applyPoolChoiceToEntity(recomputeDerived(character(swappable), DEFAULT_RULES), 'ch', ['feint'], DEFAULT_RULES);
    expect(replaceableOptions(start, 'ch')[0].candidates.map(c => c.id)).toEqual(['parry', 'option_sudden_riposte']);
    const taken = replacePoolOption(start, 'ch', 'feint', 'option_sudden_riposte', DEFAULT_RULES);
    expect(taken.features.map(f => f.id)).toEqual(['option_sudden_riposte']);
    const back = replacePoolOption(taken, 'ch', 'option_sudden_riposte', 'parry', DEFAULT_RULES);
    expect(back.features.map(f => f.id)).toEqual(['parry']);
    expect((back.choices[0].definition.pool as { id: string }[]).map(o => o.id)).toEqual(['feint', 'parry']);
  });
});

describe('writing one', () => {
  it('leaves a feature that came without its draft to the data form', () => {
    const record = optionRecord(draft('A', { effectKind: 'ac_bonus' }, { lists: ['t'] }), 'a');
    expect(opensInBuilder(record)).toBe(true);
    expect(opensInBuilder({ ...record, record: { ...record.record, homebrewDraft: undefined } })).toBe(false);
  });

  it('says what is missing', () => {
    expect(optionErrors(OPTION_RECORD, draft('', {}))).toEqual(['Give it a name.', 'Pick the list it belongs to.']);
    expect(optionErrors(INFUSION_RECORD, draft('A', { effectKind: 'resource_ability' }, { minLevel: '25' }))).toHaveLength(2);
    expect(optionErrors(INFUSION_RECORD, draft('A', {}, { minLevel: '2' }))).toEqual([]);
  });

  it('lists every list of options once, whatever number of levels asks from it', () => {
    const entry = (level: number, id: string) => ({ level, choices: [tricks(id)], grants: [] });
    const lists = optionLists([
      { name: 'Duelist', from: { entries: [entry(3, 'tricks_3'), entry(7, 'tricks_7')] } },
      {
        name: 'Juggler',
        from: [{ level: 2, choices: [tricks('balls', { pool: [{ id: 'red', label: 'Red', value: feature('red') }] })] }],
      },
    ]);
    expect(lists).toEqual([
      { label: 'Duelist: Tricks', ids: ['tricks_3', 'tricks_7'] },
      { label: 'Juggler: Tricks', ids: ['balls'] },
    ]);
  });
});
