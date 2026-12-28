// Infusions, and extra options for a class's lists (a maneuver, an invocation, a fighting style), that people make or packs bring: records
// of the types dnd5e.infusion and dnd5e.option. This holds the ones on the device and adds them to the lists they belong to. Kept in step
// with the homebrew store, as the vocabulary is (content/vocabulary.ts); homebrewOptionCompile.ts writes the records. The desktop reads the
// same two types (core/ruleset/dnd5e/rules/OptionLists.h).
import type { ChoiceDefinition, ChoiceOption, Feature } from '../engine/types';
import type { GenericDefinition } from '../engine/genericDefinitions';
import type { Infusion } from './infusions';

export const INFUSION_RECORD = 'dnd5e.infusion';
export const OPTION_RECORD = 'dnd5e.option';

type AddedOption = { lists: string[]; option: ChoiceOption };
let addedInfusions: Infusion[] = [];
let addedOptions: AddedOption[] = [];

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
export const recordLevel = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 1 ? v : 1);

/** The record's feature under the id its record gives it, so that two records never share one; null when there is none. */
function featureOf(record: Record<string, unknown>, id: string, name: string): Feature | null {
  const feature = record.feature as Feature | null | undefined;
  if (!feature || typeof feature !== 'object' || !Array.isArray(feature.effects)) return null;
  return { ...feature, id, name, actions: feature.actions ?? [], choices: feature.choices ?? [] };
}

/** Takes the records of the homebrew store; one that has no name is left out. */
export function registerHomebrewOptions(generic: readonly GenericDefinition[]): void {
  addedInfusions = [];
  addedOptions = [];
  for (const { type, id, name: listed, record } of generic) {
    if (type !== INFUSION_RECORD && type !== OPTION_RECORD) continue;
    const name = text(record.name) || listed;
    if (!id || !name) continue;
    const description = text(record.description);
    const minLevel = recordLevel(record.minLevel);
    if (type === INFUSION_RECORD) {
      const feature = featureOf(record, `infusion_${id}`, name);
      addedInfusions.push({ id, name, description, minLevel, itemType: text(record.itemType), feature, homebrew: true });
      continue;
    }
    const optionId = `option_${id}`;
    const flavor = {
      description: description || name,
      source: { kind: 'manual', refId: optionId },
      level: null,
      passive: true,
      effects: [],
    };
    addedOptions.push({
      lists: Array.isArray(record.lists) ? record.lists.filter((l): l is string => typeof l === 'string') : [],
      option: {
        id: optionId,
        label: name,
        ...(minLevel > 1 ? { requires: [{ kind: 'level', min: minLevel }] } : {}),
        value: featureOf(record, optionId, name) ?? { id: optionId, name, actions: [], choices: [], ...flavor },
        homebrew: true,
      },
    });
  }
}

export const homebrewInfusions = (): readonly Infusion[] => addedInfusions;

/** Whether options can be added to this list: a class's or subclass's, but not a Beast form (a beast is made in the monster builder). */
export function takesOwnOptions(list: ChoiceDefinition): boolean {
  if (list.kind !== 'feature_pool' || !Array.isArray(list.pool) || list.pool.length === 0) return false;
  const source = (list.pool[0].value as Feature | undefined)?.source?.kind;
  return source !== 'feat' && source !== 'race' && !list.pool.some(o => o.id.startsWith('wild_form_'));
}

/** What a list offers: its own options, then the added ones. Those are granted as the list's own are, by the same class or subclass. */
export function optionsOf(list: ChoiceDefinition): ChoiceOption[] {
  if (!Array.isArray(list.pool)) return [];
  if (list.kind !== 'feature_pool') return list.pool;
  const own = new Set(list.pool.map(o => o.id));
  const source = (list.pool[0]?.value as Feature | undefined)?.source;
  const added = addedOptions.filter(a => a.lists.includes(list.id) && !own.has(a.option.id));
  return [
    ...list.pool,
    ...added.map(({ option }) => ({ ...option, value: { ...(option.value as Feature), ...(source ? { source } : {}) } })),
  ];
}

/** The list as the character keeps it: of the added options only the picked ones, which so stay with the character wherever it goes. */
export function listWithPicks(list: ChoiceDefinition, selections: readonly string[]): ChoiceDefinition {
  if (!Array.isArray(list.pool)) return list;
  return { ...list, pool: optionsOf(list).filter(o => !o.homebrew || selections.includes(o.id)) };
}
