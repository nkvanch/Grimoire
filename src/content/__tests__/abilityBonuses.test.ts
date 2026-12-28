// The ability scores a species, subrace or background raises: said in a few words, in a sentence, and as a list to filter by.
import { abilitiesRaised, abilityBonusSentence, abilityBonusText, featureLines } from '../abilityBonuses';
import { compileRaceFields, BLANK_RACE, compileSubraceFields } from '../homebrewCompile';
import type { Ability, Feature } from '../../engine/types';

const feature = (name: string, bonuses: Partial<Record<Ability, number>> = {}): Feature => ({
  id: name,
  name,
  description: '',
  source: { kind: 'race', refId: 'x' },
  level: null,
  actions: [],
  choices: [],
  passive: true,
  effects: Object.entries(bonuses).map(([target, value]) => ({
    type: 'stat_modifier' as const,
    target,
    operation: 'add' as const,
    value: value,
    condition: null,
  })),
});
const ALL = { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 };

describe('the bonus in a few words', () => {
  it('names fixed bonuses, and says "all" once for the same bonus to every ability', () => {
    expect(abilityBonusText({ features: [feature('Ability Score Increase', { dex: 2, cha: 1 })] })).toBe('+2 DEX, +1 CHA');
    expect(abilityBonusText({ features: [feature('Ability Score Increase', ALL)] })).toBe('+1 to all');
    expect(abilityBonusText({ features: [feature('Darkvision')] })).toBe('');
  });

  it('says what the player chooses', () => {
    const flex = (mode: object) => ({ features: [], flexibleAsi: { prompt: '', mode } }) as never;
    expect(abilityBonusText(flex({ kind: 'two_and_one' }))).toBe('+2 and +1 of your choice');
    expect(abilityBonusText(flex({ kind: 'two_one_or_three_one' }))).toBe('+2 and +1, or +1 to three, of your choice');
    expect(abilityBonusText(flex({ kind: 'two_one_or_three_one', restrictTo: ['int', 'wis', 'cha'] }))).toBe(
      '+2 and +1, or +1 to three, from INT, WIS, CHA',
    );
    expect(
      abilityBonusText({
        features: [feature('Ability Score Increase', { cha: 2 })],
        flexibleAsi: { prompt: '', mode: { kind: 'two_distinct_plus_one', exclude: ['cha'] } },
      }),
    ).toBe('+2 CHA, +1 to two others of your choice');
    expect(abilityBonusText(flex({ kind: 'two_distinct_plus_one' }))).toBe('+1 to two of your choice');
  });
});

describe('the short list of what a species gives', () => {
  it('puts the amounts in the place of the ability feature and keeps the other names', () => {
    expect(featureLines({ features: [feature('Ability Score Increase', { dex: 2 }), feature('Darkvision')] })).toEqual([
      '+2 DEX',
      'Darkvision',
    ]);
    expect(featureLines({ features: [feature('Trance')] })).toEqual(['Trance']);
    expect(featureLines({ features: [] })).toEqual([]);
    expect(featureLines({ features: [{ name: 'Written without effects' }] })).toEqual(['Written without effects']);
  });

  it('keeps the name of a feature that does more than raise an ability', () => {
    const mixed = feature('Sea Born', { con: 1 });
    mixed.effects.push({ type: 'grant_movement', movementType: 'swim', value: 30 } as never);
    expect(featureLines({ features: [mixed] })).toEqual(['+1 CON', 'Sea Born']);
  });
});

describe('the abilities a species can raise', () => {
  it("counts a fixed bonus, one from a subrace, and one of the player's choice", () => {
    const choice = (mode: object) => [{ features: [], flexibleAsi: { prompt: '', mode } }] as never;
    expect(abilitiesRaised([{ features: [feature('A', { cha: 2 })] }])).toEqual(['cha']);
    expect(abilitiesRaised([{ features: [feature('A', { dex: 2 })] }, { features: [feature('B', { cha: 1 })] }])).toEqual(['dex', 'cha']);
    expect(abilitiesRaised(choice({ kind: 'two_and_one' }))).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha']);
    expect(abilitiesRaised(choice({ kind: 'two_distinct_plus_one', exclude: ['cha'] }))).not.toContain('cha');
    expect(abilitiesRaised(choice({ kind: 'two_one_or_three_one', restrictTo: ['int', 'wis'] }))).toEqual(['int', 'wis']);
    expect(abilitiesRaised([{ features: [feature('A', { con: -2 })] }])).toEqual([]);
  });
});

describe('homebrew says it in a sentence', () => {
  const bonuses = { str: '', dex: '2', con: '', int: '', wis: '', cha: '1' };
  const said = 'Your Dexterity score increases by 2, and your Charisma score increases by 1.';
  it('for one, two, and all abilities', () => {
    expect(abilityBonusSentence({ wis: 1 })).toBe('Your Wisdom score increases by 1.');
    expect(abilityBonusSentence({ dex: 2, cha: 1 })).toBe(said);
    expect(abilityBonusSentence({ str: 1, dex: 1, con: 2 })).toBe(
      'Your Strength score increases by 1, your Dexterity score increases by 1, and your Constitution score increases by 2.',
    );
    expect(abilityBonusSentence(ALL)).toBe('Your ability scores each increase by 1.');
  });

  it('in the feature a species and a subrace are saved with', () => {
    const race = compileRaceFields({ ...BLANK_RACE, name: 'Wave Folk', abiBonuses: bonuses }, 'wave_folk');
    expect(race.features.find(f => f.id === 'wave_folk_asi')!.description).toBe(said);
    const subrace = compileSubraceFields({ name: 'Deep', abiBonuses: bonuses, traits: [] }, 'wave_folk');
    expect(subrace.features.find(f => f.id === 'wave_folk_deep_asi')!.description).toBe(said);
  });
});
