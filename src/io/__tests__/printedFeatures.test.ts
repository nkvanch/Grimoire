// The printed sheet and the text copy list what the player chose, also what the app plays from its own card.
import { ALL_CHAR_CLASSES_CATALOG } from '../../content/classes';
import { DEFAULT_RULES, makeEmptyEntity } from '../../engine/defaults';
import { acquireClass } from '../../engine/leveling';
import { recomputeDerived } from '../../engine/pipeline';
import { asClassId, type Entity, type FeatureInstance } from '../../engine/types';
import { buildSheetModel } from '../characterSheetPdf';
import { buildCharacterMarkdown } from '../exportText';

const name = (_kind: string, id: string) => id;
const printed = (e: Entity) => ({
  text: buildCharacterMarkdown(e, name),
  names: buildSheetModel(e, name as never).features.map(f => f.name),
});
const feature = (id: string, activated: boolean): FeatureInstance =>
  ({
    id,
    name: `Named ${id}`,
    description: `What ${id} does.`,
    source: { kind: 'subclass', refId: 'x' },
    level: 3,
    isActive: true,
    passive: !activated,
    effects: [],
    actions: [],
    choices: [],
    ...(activated ? { activation: { actionType: 'action' } } : {}),
  }) as never;

describe('the features on paper', () => {
  it('keep every option the player picked, and leave out only what the class plays from a card', () => {
    const picked = ['parry', 'riposte'].map(id => feature(id, true));
    const e = {
      ...makeEmptyEntity('p'),
      features: [...picked, feature('second_wind', true), feature('remarkable', false)],
      choices: [
        {
          id: 'c',
          grantedAt: 3,
          resolved: true,
          selections: ['opt_parry', 'opt_riposte'],
          definition: {
            id: 'c',
            prompt: '',
            kind: 'feature_pool',
            count: 2,
            pool: picked.map(f => ({ id: `opt_${f.id}`, label: f.name, value: f })),
            grants: [],
            required: true,
            resolved: false,
          },
        },
      ],
    } as unknown as Entity;
    const { text, names } = printed(e);
    expect(names).toEqual(['Named parry', 'Named riposte', 'Named remarkable']);
    for (const n of names) expect(text).toContain(`**${n}.**`);
    expect(text).not.toContain('Named second_wind');
  });

  it('name an option taken for one spell', () => {
    const base = feature('agonizing', true);
    const e = {
      ...makeEmptyEntity('p'),
      features: [{ ...base, id: 'agonizing::firebolt', name: 'Named agonizing (Fire Bolt)' }],
      choices: [
        {
          id: 'c',
          grantedAt: 2,
          resolved: true,
          selections: ['opt_agonizing::firebolt'],
          definition: {
            id: 'c',
            prompt: '',
            kind: 'feature_pool',
            count: 1,
            pool: [{ id: 'opt_agonizing', label: 'x', value: base }],
            grants: [],
            required: true,
            resolved: false,
          },
        },
      ],
    } as unknown as Entity;
    expect(printed(e).names).toEqual(['Named agonizing (Fire Bolt)']);
  });

  it('name the mastered weapons and what mastering them does', () => {
    const cls = ALL_CHAR_CLASSES_CATALOG.find(c => c.id === 'fighter_2024')!;
    const made = recomputeDerived(acquireClass(makeEmptyEntity('f'), cls, DEFAULT_RULES), DEFAULT_RULES);
    const e: Entity = {
      ...made,
      identity: { ...made.identity, classes: [{ classId: asClassId('fighter_2024'), subclassId: null, level: 1 }] },
      weaponMastery: { picks: ['longsword', 'longbow'] },
    };
    const { text, names } = printed(e);
    expect(names).toContain('Mastered weapons');
    expect(text).toMatch(/\*\*Mastered weapons\.\*\* Longsword \(Sap: .+\)\. Longbow \(Slow: .+\)\./);
  });
});
