// The game's vocabulary (decision 5): the books' entries, then the packs' records, merged as the desktop merges them
// (Dnd5eFacts.cpp dnd5eVocabulary).
import {
  allLanguages,
  allSkillOptions,
  allSkills,
  allTools,
  allWeaponTypes,
  bookVocabulary,
  languageGroupLabel,
  mergeVocabulary,
  registerPackVocabulary,
  selectableLanguageGroups,
  skillAbility,
  skillName,
  skillPickLabel,
  toolGroupLabel,
  toolGroups,
  vocabulary,
  weaponTypeFor,
} from '../vocabulary';
import type { GenericDefinition } from '../../engine/genericDefinitions';

const rec = (type: string, id: string, values: Record<string, unknown>): GenericDefinition => ({
  type,
  id,
  name: String(values.name ?? id),
  record: { id, ...values },
});

afterEach(() => registerPackVocabulary([]));

describe("the books' vocabulary", () => {
  it('has the 18 skills with their abilities, the tools and languages in their groups, and the weapon types as the desktop declares them', () => {
    const v = bookVocabulary();
    expect(v.skills).toHaveLength(18);
    expect(v.skills.find(s => s.id === 'sleight_of_hand')).toEqual({ id: 'sleight_of_hand', name: 'Sleight of Hand', ability: 'dex' });
    expect(v.toolGroups).toEqual(['artisan', 'gaming_set', 'musical_instrument', 'other']);
    expect(v.languageGroups).toEqual(['common', 'exotic', 'secret', 'other']);
    expect(v.selectableLanguageGroups).toEqual(['common', 'exotic', 'other']);
    expect(v.weaponTypes.find(w => w.id === 'light_hammer')).toEqual({
      id: 'light_hammer',
      name: 'Light Hammer',
      martial: false,
      ranged: false,
    });
    expect(v.weaponTypes.find(w => w.id === 'hand_crossbow')).toEqual({
      id: 'hand_crossbow',
      name: 'Hand Crossbow',
      martial: true,
      ranged: true,
    });
  });
});

describe('a pack adds to it', () => {
  const pack = [
    rec('dnd5e.skill', 'seamanship', { name: 'Seamanship', ability: 'wis' }),
    rec('dnd5e.skill', 'arcana', { name: 'Arcane Lore', ability: 'int' }),
    rec('dnd5e.skill', 'broken', { name: 'Broken', ability: 'luck' }),
    rec('dnd5e.tool', 'astrolabe', { name: 'Astrolabe', group: 'navigation' }),
    rec('dnd5e.tool', 'lute', { name: 'Lute', group: 'musical_instrument' }),
    rec('dnd5e.language', 'aquan', { name: 'Aquan', group: 'elemental' }),
    rec('dnd5e.weapon_type', 'cutlass', { name: 'Cutlass', martial: true, ranged: false }),
  ];
  it("a record with a books' id renames that entry in place, never a second one; one that does not say enough is left out", () => {
    const v = mergeVocabulary(bookVocabulary(), pack);
    expect(v.skills).toHaveLength(19);
    expect(v.skills.find(s => s.id === 'arcana')?.name).toBe('Arcane Lore');
    expect(v.skills.findIndex(s => s.id === 'arcana')).toBe(bookVocabulary().skills.findIndex(s => s.id === 'arcana'));
    expect(v.skills[18]).toEqual({ id: 'seamanship', name: 'Seamanship', ability: 'wis' });
    expect(v.skills.some(s => s.id === 'broken')).toBe(false);
  });
  it('a new group goes after the books\' groups, and a new language group may be offered by "all"', () => {
    const v = mergeVocabulary(bookVocabulary(), pack);
    expect(v.toolGroups).toEqual(['artisan', 'gaming_set', 'musical_instrument', 'other', 'navigation']);
    expect(v.languageGroups).toEqual(['common', 'exotic', 'secret', 'other', 'elemental']);
    expect(v.selectableLanguageGroups).toEqual(['common', 'exotic', 'other', 'elemental']);
    expect(v.tools.filter(t => t.category === 'musical_instrument').map(t => t.id)).toContain('lute');
  });
  it("is what every list reads once the store registers the records, and back to the books' when they are gone", () => {
    registerPackVocabulary([...pack, rec('coc.occupation', 'x', { name: 'X' })]);
    expect(allSkills().map(s => s.id)).toContain('seamanship');
    expect(allSkillOptions().find(o => (o.id as string) === 'seamanship')).toEqual({
      id: 'seamanship',
      label: 'Seamanship',
      value: 'seamanship',
    });
    expect(skillName('seamanship')).toBe('Seamanship');
    expect(skillAbility('seamanship')).toBe('wis');
    // where a skill is picked, the ability it is based on stands beside it; a skill nobody described has none
    expect(skillPickLabel('seamanship')).toBe('Seamanship (WIS)');
    expect(skillPickLabel('sleight_of_hand')).toBe('Sleight of Hand (DEX)');
    expect(skillPickLabel('unheard_of')).toBe('Unheard Of');
    expect(allTools().some(t => t.id === 'astrolabe')).toBe(true);
    expect(toolGroups()).toContain('navigation');
    expect(toolGroupLabel('navigation')).toBe('Navigation');
    expect(toolGroupLabel('artisan')).toBe("Artisan's Tools");
    expect(allLanguages().some(l => l.id === 'aquan')).toBe(true);
    expect(selectableLanguageGroups()).toContain('elemental');
    expect(languageGroupLabel('elemental')).toBe('Elemental');
    expect(weaponTypeFor('Cutlass')).toEqual({ id: 'cutlass', name: 'Cutlass', martial: true, ranged: false });
    expect(weaponTypeFor('light hammer')?.id).toBe('light_hammer');
    registerPackVocabulary([]);
    expect(vocabulary()).toEqual(bookVocabulary());
    expect(allWeaponTypes().some(w => w.id === 'cutlass')).toBe(false);
  });
});
