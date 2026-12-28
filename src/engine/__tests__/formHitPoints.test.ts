// Which hit points damage and healing reach in a beast form (audit 2026-12-28, findings 12 and 13).
import { BEAST_FORMS_2014 } from '../../content/beastforms/beastforms2014Data';
import { BEAST_FORMS_2024 } from '../../content/beastforms/beastforms2024Data';
import { applyHealing } from '../combatDamage';
import { applyWildShapeDamage, startWildShape } from '../combatWildShape';
import { damagePreview } from '../defenses';
import { DEFAULT_RULES, makeEmptyEntity } from '../defaults';
import { hitPointsAtRisk } from '../formHitPoints';
import { recomputeDerived } from '../pipeline';
import { asClassId, type Entity } from '../types';

const bear2014 = BEAST_FORMS_2014.find(f => f.id === 'brown_bear')!;
const bear2024 = BEAST_FORMS_2024.find(f => f.id === 'brown_bear_2024')!;
const druid = (classId: string, rulesetId: string): Entity => {
  const e = makeEmptyEntity('d');
  return recomputeDerived(
    {
      ...e,
      rulesetId,
      identity: { ...e.identity, level: 8, classId, classes: [{ classId: asClassId(classId), subclassId: null, level: 8 }] },
      resources: { ...e.resources, hp: { current: 50, maximum: 50, temp: 0 } },
    } as Entity,
    DEFAULT_RULES,
  );
};
const own = ({ resources: { hp } }: Entity) => ({ current: hp.current, maximum: hp.maximum, temp: hp.temp });

describe('a 2014 form has hit points of its own', () => {
  const shaped = startWildShape(druid('druid', 'dnd5e-2014'), bear2014.id);

  it('healing restores the form up to its maximum and leaves the druid as they were', () => {
    const hurt = applyWildShapeDamage(shaped, 20);
    expect(hitPointsAtRisk(hurt)).toEqual({ current: bear2014.hp - 20, maximum: bear2014.hp, ofForm: true });
    expect(applyHealing(hurt, 7).wildShapeState!.beastHp).toBe(bear2014.hp - 13);
    const full = applyHealing(hurt, 99);
    expect(full.wildShapeState!.beastHp).toBe(bear2014.hp);
    expect(own(full)).toEqual({ current: 50, maximum: 50, temp: 0 });
  });
});

describe("a 2024 form keeps the druid's own hit points", () => {
  const shaped = startWildShape(druid('druid_2024', 'dnd5e-2024'), bear2024.id);

  it('and gives temporary hit points equal to the druid level', () => {
    expect(own(shaped)).toEqual({ current: 50, maximum: 50, temp: 8 });
    expect(hitPointsAtRisk(shaped)).toEqual({ current: 50, maximum: 50, ofForm: false });
    expect(shaped.derived.speed).toBe(bear2024.speed);
  });
  it('more temporary hit points than that are kept', () => {
    const d = druid('druid_2024', 'dnd5e-2024');
    const more = { ...d, resources: { ...d.resources, hp: { ...d.resources.hp, temp: 12 } } };
    expect(own(startWildShape(more, bear2024.id)).temp).toBe(12);
  });
  it('damage goes through them to the druid, who stays in the form', () => {
    const hit = applyWildShapeDamage(shaped, 25, DEFAULT_RULES, 'fire');
    expect(own(hit)).toEqual({ current: 33, maximum: 50, temp: 0 });
    expect(hit.wildShapeState?.active).toBe(true);
    expect(damagePreview(shaped, 25, 'fire').hpAfter).toBe(33);
    expect(own(applyHealing(hit, 10)).current).toBe(43);
  });
  it('the form ends when the druid drops to 0', () => {
    const down = applyWildShapeDamage(shaped, 70);
    expect(own(down).current).toBe(0);
    expect(down.wildShapeState).toBeNull();
  });
});
