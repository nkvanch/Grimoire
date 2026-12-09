// Jack of All Trades and Remarkable Athlete add half the proficiency bonus to a check that does not already use it.
// Audit 2026-12-08, finding 9: both were text only, so a level 9 Bard showed +0 on untrained Athletics where the rule gives +2.
import { packContentProvider } from '../../content/provider/contentProvider';
import { createCharacter } from '../../content/provider/createCharacter';
import { explainValue } from '../audit';
import { DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { skillCheckBonus } from '../skillCheck';
import type { Entity, RulesetId, SkillName } from '../types';
import { shippedSrd51, shippedSrd521 } from '../../packs/testing/shippedPacks';

const packs = [shippedSrd51(), shippedSrd521()];
const providers = {
  '2014': packContentProvider(packs, 'dnd5e-2014' as RulesetId),
  '2024': packContentProvider(packs, 'dnd5e-2024' as RulesetId),
};
const make = (edition: '2014' | '2024', classId: string, level: number, subclassId?: string): Entity => {
  const p = providers[edition];
  const spec = { id: 'c', name: 'C', classId, raceId: p.races()[0].id, backgroundId: p.backgrounds()[0].id, level, subclassId };
  return recomputeDerived(
    createCharacter(p, { ...spec, stats: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 16 } }, DEFAULT_RULES),
    DEFAULT_RULES,
  );
};
const mod = (score: number) => Math.floor((score - 10) / 2);
// a skill the character is not trained in, by the ability it uses
const untrained = (e: Entity, ability: string): SkillName => {
  const found = Object.entries(e.skills.skills).find(([, s]) => s.ability === ability && !s.trained && !s.expertise);
  if (!found) throw new Error(`no untrained ${ability} skill`);
  return found[0] as SkillName;
};
const bonusOf = (e: Entity, skill: SkillName) => skillCheckBonus(e, skill, e.skills.skills[skill].ability);
const without = (e: Entity, pattern: RegExp) =>
  recomputeDerived({ ...e, features: e.features.filter(f => !pattern.test(f.id)) }, DEFAULT_RULES);

describe('Jack of All Trades (Bard 2)', () => {
  it('5e: adds half the bonus, rounded down, to an untrained skill, and leaves a trained one as it is', () => {
    const bard = make('2014', 'bard', 9); // proficiency bonus +4
    expect(bard.derived.proficiencyBonus).toBe(4);
    const athletics = untrained(bard, 'str');
    expect(bonusOf(bard, athletics)).toBe(mod(bard.stats.str) + 2);
    const trained = Object.entries(bard.skills.skills).find(([, s]) => s.trained && !s.expertise);
    if (trained) expect(bonusOf(bard, trained[0] as SkillName)).toBe(mod(bard.stats[trained[1].ability]) + 4);
  });

  it('5e: a level 5 Bard (bonus +3) adds 1', () => {
    const bard = make('2014', 'bard', 5);
    expect(bonusOf(bard, untrained(bard, 'str'))).toBe(mod(bard.stats.str) + 1);
  });

  it('5e: counts in the passive scores and in initiative (a Dexterity check)', () => {
    const bard = make('2014', 'bard', 9);
    const plain = without(bard, /jack_of_all_trades/);
    if (!bard.skills.skills.perception.trained) expect(bard.derived.passivePerception).toBe(plain.derived.passivePerception + 2);
    expect(bard.derived.initiative).toBe(plain.derived.initiative + 2);
  });

  it('5.5e: adds it to an untrained skill, not to initiative', () => {
    const bard = make('2024', 'bard_2024', 9);
    const plain = without(bard, /jack_of_all_trades/);
    expect(bonusOf(bard, untrained(bard, 'str'))).toBe(mod(bard.stats.str) + 2);
    expect(bard.derived.initiative).toBe(plain.derived.initiative);
  });

  it('the breakdowns name the feature and add up to the number shown', () => {
    const bard = make('2014', 'bard', 9);
    const athletics = untrained(bard, 'str');
    const skill = explainValue(bard, athletics, DEFAULT_RULES);
    expect(skill.total).toBe(bonusOf(bard, athletics));
    expect(skill.entries.map(e => e.label)).toContain('Jack of All Trades (half proficiency)');
    const initiative = explainValue(bard, 'initiative', DEFAULT_RULES);
    expect(initiative.total).toBe(bard.derived.initiative);
  });

  it('a character without the feature gets nothing', () => {
    const bard = make('2014', 'bard', 1);
    expect(bonusOf(bard, untrained(bard, 'str'))).toBe(mod(bard.stats.str));
  });
});

describe('Remarkable Athlete (5e Champion 7)', () => {
  const champion = () => make('2014', 'fighter', 7, 'champion'); // proficiency bonus +3

  it('adds half the bonus, rounded up, to an untrained Strength, Dexterity or Constitution check and to initiative', () => {
    const e = champion();
    expect(e.features.some(f => f.id === 'remarkable_athlete')).toBe(true);
    const plain = without(e, /^remarkable_athlete$/);
    expect(bonusOf(e, untrained(e, 'dex'))).toBe(mod(e.stats.dex) + 2);
    expect(e.derived.initiative).toBe(plain.derived.initiative + 2);
  });

  it('adds nothing to an Intelligence, Wisdom or Charisma check', () => {
    const e = champion();
    expect(bonusOf(e, untrained(e, 'int'))).toBe(mod(e.stats.int));
  });
});
