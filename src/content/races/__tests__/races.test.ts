// src/content/races/__tests__/races.test.ts
// Regression coverage for Dragonborn's Draconic Ancestry mechanic (new
// Race.ancestryChoice field + engine wiring) and the Gnome subrace gap-fill —
// authored without a live device/browser preview available this session, so
// these tests are the actual verification that applying a chosen ancestry
// or subrace through the real engine produces the right resistance/breath
// weapon/stat bonuses, not just that the content data typechecks.
import { makeEmptyEntity, DEFAULT_RULES } from '../../../engine/defaults';
import { resolveChoice } from '../../../engine/levelingResolveChoice';
import { grantSpecies } from '../../../engine/levelingSpecies';
import { applyGrant } from '../../../engine/levelingGrants';
import { recomputeDerived } from '../../../engine/pipeline';
import { raceDragonborn, raceGnome, raceHuman, raceHalfElf, raceElf, raceTiefling } from '../index';
import { resolveResistance } from '../../../engine/resolver';
import { collectAllEffects } from '../../../engine/pipeline';
import { Race, Subrace, Ability, Entity } from '../../../engine/types';

/** A level 1 character of this species, chosen the way the app chooses it (grantSpecies). */
function applyRaceSelection(
  race: Race, subrace: Subrace | null,
  flexPicks: { ability: Ability; amount: number }[] = [],
  ancestryOptionId: string | null = null,
): Entity {
  const e = makeEmptyEntity('e1');
  const picks = { ancestryId: ancestryOptionId, abilities: flexPicks.map(p => p.ability) };
  return recomputeDerived(grantSpecies({ ...e, identity: { ...e.identity, level: 1 } }, race, subrace, picks, DEFAULT_RULES), DEFAULT_RULES);
}

describe('Dragonborn — Draconic Ancestry', () => {
  it('defines exactly the 10 PHB dragon colors with the correct damage type per color', () => {
    const byId = Object.fromEntries(raceDragonborn.ancestryChoice!.options.map(o => [o.id, o]));
    expect(Object.keys(byId).sort()).toEqual(
      ['black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'red', 'silver', 'white'].sort(),
    );
    const damageTypeOf = (id: string) => (byId[id].feature!.effects.find(e => e.type === 'grant_resistance')!.target);
    expect(damageTypeOf('black')).toBe('acid');
    expect(damageTypeOf('blue')).toBe('lightning');
    expect(damageTypeOf('gold')).toBe('fire');
    expect(damageTypeOf('green')).toBe('poison');
    expect(damageTypeOf('silver')).toBe('cold');
  });

  it('applying a chosen ancestry grants both the resistance and a resource-gated breath weapon', () => {
    let e = makeEmptyEntity('e1');
    // Base race application (as race-detail.tsx does): base features + resources.
    for (const f of raceDragonborn.features) e = applyGrant(e, { kind: 'feature', value: { ...f, isActive: true } }, 0);
    for (const r of raceDragonborn.resources ?? []) e = applyGrant(e, { kind: 'resource', value: r }, 0);
    // Chosen ancestry: Red.
    const red = raceDragonborn.ancestryChoice!.options.find(o => o.id === 'red')!;
    e = applyGrant(e, { kind: 'feature', value: { ...red.feature, isActive: true } }, 0);
    e = recomputeDerived(e, DEFAULT_RULES);

    expect(resolveResistance('fire', collectAllEffects(e))).toBe('resistance');
    expect(resolveResistance('cold', collectAllEffects(e))).toBe('none'); // not the chosen color
    expect(e.resources.custom.find(r => r.id === 'dragonborn_breath_pool')).toMatchObject({ current: 1, maximum: 1, recharge: 'short_rest' });
    const breathFeature = e.features.find(f => f.id === 'dragonborn_breath_red')!;
    // SRD 5.1: 2d6, and 3d6 at 6th level, 4d6 at 11th, 5d6 at 16th
    expect(breathFeature.abilityEffects).toEqual([{ type: 'damage', dice: '2d6', damageType: 'fire', saveOnSuccess: 'half',
      diceByLevel: [{ level: 6, dice: '3d6' }, { level: 11, dice: '4d6' }, { level: 16, dice: '5d6' }] }]);
    expect(breathFeature.activation?.resourceCost).toEqual({ resourceId: 'dragonborn_breath_pool', quantity: 1 });
  });
});

describe('Half-Elf Versatility — real ancestryChoice, was hardcoded to "2 skills" only before', () => {
  it('Skill Versatility queues a real, resolvable 2-skill choice via pendingChoice (no Feature)', () => {
    const skillOpt = raceHalfElf.ancestryChoice!.options.find(o => o.id === 'skill_versatility')!;
    expect(skillOpt.feature).toBeUndefined();
    expect(skillOpt.pendingChoice).toBeDefined();
    const e = applyRaceSelection(raceHalfElf, null, [], 'skill_versatility');
    const pending = e.choices.find(c => c.definition.id.startsWith('race_choice_'));
    expect(pending!.definition.count).toBe(2);
    const resolved = resolveChoice(e, pending!.id, ['insight', 'persuasion'], DEFAULT_RULES);
    expect(resolved.skills.skills.insight.trained).toBe(true);
    expect(resolved.skills.skills.persuasion.trained).toBe(true);
  });
});

describe('Half-Elf — flexible ASI (real mechanism, was flavor-only before)', () => {
  it('defines a two_distinct_plus_one choice excluding CHA (already fixed at +2)', () => {
    expect(raceHalfElf.flexibleAsi).toMatchObject({
      mode: { kind: 'two_distinct_plus_one', exclude: ['cha'] },
    });
  });

  it('applying the base race + 2 chosen abilities grants CHA+2 plus +1 to each pick', () => {
    const e = applyRaceSelection(raceHalfElf, null, [
      { ability: 'str', amount: 1 }, { ability: 'wis', amount: 1 },
    ]);
    expect(e.stats.cha).toBe(10); // base stats untouched — bonus lives in effects
    const effects = e.features.flatMap(f => f.effects);
    expect(effects).toEqual(expect.arrayContaining([
      { type: 'stat_modifier', target: 'cha', operation: 'add', value: 2, condition: null },
      { type: 'stat_modifier', target: 'str', operation: 'add', value: 1, condition: null },
      { type: 'stat_modifier', target: 'wis', operation: 'add', value: 1, condition: null },
    ]));
  });
});

describe('Variant Human', () => {

  it('is an optional subrace — plain Human stays fully selectable', () => {
    expect(raceHuman.subracesOptional).toBe(true);
  });
});

describe('Elf and Drow — darkvision/weapon proficiency (previously flavor-only everywhere)', () => {
  it('base Elf grants real 60ft darkvision', () => {
    const e = applyRaceSelection(raceElf, null);
    const senses = e.derived.senses;
    expect(senses).toEqual([{ type: 'darkvision', range: 60, note: undefined }]);
  });
});

describe('Tiefling — bloodlines, Variant, Abyssal', () => {
  it('base Tiefling (Bloodline of Asmodeus) now grants a real Thaumaturgy cantrip', () => {
    const e = applyRaceSelection(raceTiefling, null);
    expect(e.spellcasting?.cantrips).toContain('thaumaturgy');
    expect(e.spellcasting?.ability).toBe('cha');
  });
});

describe('Gnome subraces', () => {

  it('Rock Gnome grants tinker\'s tools proficiency', () => {
    let e = makeEmptyEntity('e1');
    for (const f of raceGnome.features) e = applyGrant(e, { kind: 'feature', value: { ...f, isActive: true } }, 0);
    const rockGnome = raceGnome.subraces!.find(s => s.id === 'rock_gnome')!;
    for (const f of rockGnome.features) e = applyGrant(e, { kind: 'feature', value: { ...f, isActive: true } }, 0);
    e = recomputeDerived(e, DEFAULT_RULES);
    expect(e.proficiencies.tools).toContain('tinkers_tools');
  });
});
