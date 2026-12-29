// Damage says by itself that a concentration save is due, and against what, so no page and no room has to remember it.
// The numbers are the SRD's (5.1 and 5.2.1, Concentration): DC 10 or half the damage TAKEN, whichever is higher; a save for each hit.
import { applyDamage } from '../combatDamage';
import { startWildShape } from '../combatWildShape';
import { castConcentrationSpell, dropConcentration, dueConcentrationSave, settleConcentrationSave } from '../concentration';
import { DEFAULT_RULES, makeEmptyEntity } from '../defaults';
import { dmDamageMutation } from '../dmCharacterDamage';
import type { Entity, Feature, Spell } from '../types';
import { applyChangesToEntity } from '../../session/entityAdapter';

const spell = (id: string): Spell =>
  ({ id, name: id, level: 1, duration: 'Concentration, up to 1 minute', concentration: true }) as unknown as Spell;
const toFire = (operation: string): Feature[] => [
  {
    id: 'f',
    name: 'f',
    description: '',
    source: { kind: 'race', refId: 'r' },
    isActive: true,
    level: null,
    effects: [{ target: 'fire', operation, value: true }],
  } as unknown as Feature,
];

function cleric(extra: Partial<Entity> = {}): Entity {
  const e = makeEmptyEntity('c', 'character');
  return castConcentrationSpell(
    {
      ...e,
      resources: { ...e.resources, hp: { current: 60, maximum: 60, temp: 0 } },
      spellcasting: { ability: 'wis', slots: {}, known: [], prepared: [], concentrating: null } as unknown as Entity['spellcasting'],
      ...extra,
    },
    spell('bless'),
  );
}

it('a hit leaves a save against half the damage, at least 10', () => {
  expect(dueConcentrationSave(applyDamage(cleric(), 7))).toMatchObject({ damage: 7, dc: 10 });
  expect(dueConcentrationSave(applyDamage(cleric(), 24))).toMatchObject({ damage: 24, dc: 12 });
});

it('the damage taken counts, not the damage rolled', () => {
  const resists = cleric({ features: toFire('resistance') as Entity['features'] });
  const hit = applyDamage(resists, 40, DEFAULT_RULES, 'fire');
  expect(hit.resources.hp.current).toBe(40);
  expect(dueConcentrationSave(hit)).toMatchObject({ damage: 20, dc: 10 });
  const immune = cleric({ features: toFire('immunity') as Entity['features'] });
  expect(dueConcentrationSave(applyDamage(immune, 40, DEFAULT_RULES, 'fire'))).toBeUndefined();
});

it('a hit the DM sends in a room leaves the same save as one on the sheet', () => {
  const inRoom = applyChangesToEntity(cleric(), [{ kind: 'hp', delta: -24 }], DEFAULT_RULES);
  expect(dueConcentrationSave(inRoom)).toMatchObject({ damage: 24, dc: 12 });
});

it('temporary hit points do not make it less: the damage was still taken', () => {
  const e = cleric();
  const hit = applyDamage({ ...e, resources: { ...e.resources, hp: { ...e.resources.hp, temp: 30 } } }, 24);
  expect(dueConcentrationSave(hit)).toMatchObject({ damage: 24, dc: 12 });
});

it('nobody who does not concentrate owes a save', () => {
  expect(dueConcentrationSave(applyDamage(dropConcentration(cleric()), 24))).toBeUndefined();
});

it('a hit that ends a beast form is one save, for the whole hit', () => {
  const wolf = startWildShape(cleric(), 'wolf', DEFAULT_RULES);
  const pool = wolf.wildShapeState!.beastHp;
  const hit = dmDamageMutation(wolf, DEFAULT_RULES, pool + 20);
  expect(hit.wildShapeState?.active ?? false).toBe(false);
  expect(hit.concentrationDue).toHaveLength(1);
  expect(dueConcentrationSave(hit)).toMatchObject({ damage: pool + 20 });
});

it('two hits are two saves, answered one after the other', () => {
  const twice = applyDamage(applyDamage(cleric(), 24), 8);
  expect(dueConcentrationSave(twice)).toMatchObject({ dc: 12 });
  const kept = settleConcentrationSave(twice, true);
  expect(kept.spellcasting?.concentrating).toBe('bless');
  expect(dueConcentrationSave(kept)).toMatchObject({ dc: 10 });
  expect(dueConcentrationSave(settleConcentrationSave(kept, true))).toBeUndefined();
});

it('a failed save ends the spell and every save still owed for it', () => {
  const lost = settleConcentrationSave(applyDamage(applyDamage(cleric(), 24), 8), false);
  expect(lost.spellcasting?.concentrating).toBeNull();
  expect(dueConcentrationSave(lost)).toBeUndefined();
  expect(dueConcentrationSave(castConcentrationSpell(lost, spell('bless')))).toBeUndefined();
});

it('the DM breaking the spell in a room takes away what it gave, as on the sheet', () => {
  const e = cleric();
  const blessed = {
    ...e,
    features: [{ ...toFire('resistance')[0], source: { kind: 'spell', refId: 'bless' } }] as unknown as Entity['features'],
  };
  const broken = applyChangesToEntity(blessed, [{ kind: 'concentration_break' }], DEFAULT_RULES);
  expect(broken.spellcasting?.concentrating).toBeNull();
  expect(broken.features).toHaveLength(0);
  expect(broken.conditionMonitor.flags.concentrating).toBe(false);
});
