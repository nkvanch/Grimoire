// src/content/vocabulary.ts
// The game's vocabulary (decision 5 of 2026-11-25): skills, tools, languages and weapon types are the books' entries, then the records
// of the types dnd5e.skill, dnd5e.tool, dnd5e.language and dnd5e.weapon_type the packs bring (genericDefinitions), as the desktop merges
// them (core/ruleset/dnd5e/Dnd5eFacts.cpp dnd5eVocabulary): a record with a books' id renames that entry in place, never a second one;
// a new tool or language group goes after the books' groups; a new language group is one a choice whose pool is "all" may offer (only
// the books' secret group is left out). Kept in step with the homebrew store (registerPackVocabulary), as homebrew conditions are.
import type { Ability, SkillName } from '../engine/types';
import type { GenericDefinition } from '../engine/genericDefinitions';
import { BOOK_SKILLS } from '../engine/defaults';
import { SKILL_LABELS } from './skills';
import { ALL_TOOLS, TOOL_CATEGORY_LABELS, TOOL_CATEGORY_ORDER } from './tools';
import { ALL_LANGUAGES, LANGUAGE_CATEGORY_LABELS, LANGUAGE_CATEGORY_ORDER, SELECTABLE_LANGUAGE_CATEGORIES } from './languages';
import { BOOK_WEAPON_TYPES } from './items/baseWeapons';

export type VocabSkill = { id: string; name: string; ability: Ability };
/** A tool or a language: its group is a books' category (artisan, common, ...) or one a pack names. */
export type VocabEntry = { id: string; name: string; category: string; script?: string };
export type VocabWeaponType = { id: string; name: string; martial: boolean; ranged: boolean };

export type Vocabulary = {
  skills: VocabSkill[];
  tools: VocabEntry[];
  toolGroups: string[];
  languages: VocabEntry[];
  languageGroups: string[];
  /** The groups a choice whose pool is "all" offers. */
  selectableLanguageGroups: string[];
  weaponTypes: VocabWeaponType[];
};

export const VOCABULARY_TYPES = {
  skill: 'dnd5e.skill',
  tool: 'dnd5e.tool',
  language: 'dnd5e.language',
  weaponType: 'dnd5e.weapon_type',
} as const;
const ABILITIES: readonly string[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function bookVocabulary(): Vocabulary {
  return {
    skills: BOOK_SKILLS.map(s => ({ id: s.name, name: SKILL_LABELS[s.name], ability: s.ability })),
    tools: ALL_TOOLS.map(t => ({ id: t.id, name: t.name, category: t.category })),
    toolGroups: [...TOOL_CATEGORY_ORDER],
    languages: ALL_LANGUAGES.map(l => ({ id: l.id, name: l.name, category: l.category, ...(l.script ? { script: l.script } : {}) })),
    languageGroups: [...LANGUAGE_CATEGORY_ORDER],
    selectableLanguageGroups: [...SELECTABLE_LANGUAGE_CATEGORIES],
    weaponTypes: BOOK_WEAPON_TYPES.map(w => ({ ...w })),
  };
}

/** The books' vocabulary with the packs' records merged in (the desktop's rule; a record that does not say enough is left out). */
export function mergeVocabulary(books: Vocabulary, records: readonly GenericDefinition[]): Vocabulary {
  const out: Vocabulary = {
    ...books,
    skills: [...books.skills],
    tools: [...books.tools],
    toolGroups: [...books.toolGroups],
    languages: [...books.languages],
    languageGroups: [...books.languageGroups],
    selectableLanguageGroups: [...books.selectableLanguageGroups],
    weaponTypes: [...books.weaponTypes],
  };
  const put = <T extends { id: string }>(list: T[], entry: T) => {
    const at = list.findIndex(e => e.id === entry.id);
    if (at >= 0) list[at] = entry;
    else list.push(entry);
  };
  for (const d of records) {
    const r = d.record;
    const id = text(r.id) || d.id,
      name = text(r.name);
    if (!id || !name) continue;
    if (d.type === VOCABULARY_TYPES.skill) {
      if (ABILITIES.includes(text(r.ability))) put(out.skills, { id, name, ability: text(r.ability) as Ability });
    } else if (d.type === VOCABULARY_TYPES.tool || d.type === VOCABULARY_TYPES.language) {
      const isTool = d.type === VOCABULARY_TYPES.tool;
      const group = text(r.group) || 'other';
      put(isTool ? out.tools : out.languages, { id, name, category: group });
      const groups = isTool ? out.toolGroups : out.languageGroups;
      if (!groups.includes(group)) {
        groups.push(group);
        if (!isTool) out.selectableLanguageGroups.push(group);
      }
    } else if (d.type === VOCABULARY_TYPES.weaponType) {
      put(out.weaponTypes, { id, name, martial: r.martial === true, ranged: r.ranged === true });
    }
  }
  return out;
}

// built on first use: items/itemBrowse.ts reads this file too, so neither may need the other while it loads
let built: Vocabulary | null = null;
const cur = (): Vocabulary => (built ??= bookVocabulary());

/** Keep the vocabulary in step with the records of the person's own categories (homebrewStore subscribes). */
export function registerPackVocabulary(generic: readonly GenericDefinition[]): void {
  const records = generic.filter(d => (Object.values(VOCABULARY_TYPES) as string[]).includes(d.type));
  built = records.length > 0 ? mergeVocabulary(bookVocabulary(), records) : bookVocabulary();
}

export const vocabulary = (): Vocabulary => cur();

const words = (id: string) => id.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export const allSkills = (): VocabSkill[] => cur().skills;
export const skillById = (id: string): VocabSkill | undefined => cur().skills.find(s => s.id === id);
export const skillName = (id: string): string => skillById(id)?.name ?? SKILL_LABELS[id as SkillName] ?? words(id);
export const skillAbility = (id: string): Ability | undefined => skillById(id)?.ability;
/** The ability a skill is based on as the pickers show it ("DEX"); empty for a skill nobody described. */
export const skillAbilityTag = (id: string): string => skillAbility(id)?.toUpperCase() ?? '';
/** A skill where one is picked: "Stealth (DEX)". */
export const skillPickLabel = (id: string): string => (skillAbilityTag(id) ? `${skillName(id)} (${skillAbilityTag(id)})` : skillName(id));
/** {id, label, value} rows, the shape the pickers use (ALL_SKILL_OPTIONS, with the packs' skills). */
export const allSkillOptions = () => cur().skills.map(s => ({ id: s.id as SkillName, label: s.name, value: s.id as SkillName }));

export const allTools = (): VocabEntry[] => cur().tools;
export const toolById = (id: string): VocabEntry | undefined => cur().tools.find(t => t.id === id);
/** A tool as an effect names it ("thieves_tools", "Smith's Tools"), under the id a pick stores; one that is not in the vocabulary keeps its words. */
export function toolKey(named: string): string {
  const id = named.trim().toLowerCase().replace(/['’]/g, '').replace(/\s+/g, '_');
  return toolById(id) ? id : named.replace(/_/g, ' ');
}
export const toolGroups = (): string[] => cur().toolGroups;
/** Every tool group's label, the books' and the packs' (the pickers' groupLabels). */
export const toolGroupLabels = (): Record<string, string> => Object.fromEntries(cur().toolGroups.map(g => [g, toolGroupLabel(g)]));
export const toolGroupLabel = (group: string): string => (TOOL_CATEGORY_LABELS as Record<string, string>)[group] ?? words(group);

export const allLanguages = (): VocabEntry[] => cur().languages;
export const languageById = (id: string): VocabEntry | undefined => cur().languages.find(l => l.id === id);
export const languageName = (id: string): string => languageById(id)?.name ?? words(id);
export const languageGroups = (): string[] => cur().languageGroups;
export const selectableLanguageGroups = (): string[] => cur().selectableLanguageGroups;
export const languageGroupLabels = (): Record<string, string> =>
  Object.fromEntries(cur().languageGroups.map(g => [g, languageGroupLabel(g)]));
export const languageGroupLabel = (group: string): string => (LANGUAGE_CATEGORY_LABELS as Record<string, string>)[group] ?? words(group);

export const allWeaponTypes = (): VocabWeaponType[] => cur().weaponTypes;
/** A weapon type by its id or its name (an item names its base weapon by name). */
export function weaponTypeFor(idOrName: string): VocabWeaponType | undefined {
  const key = idOrName.trim().toLowerCase();
  return cur().weaponTypes.find(w => w.id === key || w.name.toLowerCase() === key || w.id === key.replace(/\s+/g, '_'));
}
