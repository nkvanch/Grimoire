// The pure half of the infusion and extra-option builder: what the screen's fields are saved as, read back as, and which lists of options
// there are to add to. The records are read by homebrewOptions.ts; the desktop's builder is held to the same results by the parity cases.
import type { ChoiceDefinition, DraftTrait, Feature } from '../engine/types';
import type { GenericDefinition } from '../engine/genericDefinitions';
import { poolOptionErrors } from './featurePoolChoice';
import { INFUSION_RECORD, OPTION_RECORD, recordLevel, takesOwnOptions } from './homebrewOptions';
import { buildTraitFeature, hasAdvancedFields, newDraftTrait } from './traitCompiler';

export type OwnOptionDraft = {
  name: string;
  description: string;
  /** Blank: from the first level. */
  minLevel: string;
  /** An infusion's: the kind of item it is meant for, in words. */
  itemType: string;
  /** An option's: the ids of the choices it is offered in. */
  lists: string[];
  trait: DraftTrait;
};
export type OwnOptionKind = typeof INFUSION_RECORD | typeof OPTION_RECORD;

function compile(
  kind: OwnOptionKind,
  draft: OwnOptionDraft,
  id: string,
  feature: Feature | null,
  own: Record<string, unknown>,
): GenericDefinition {
  const name = draft.name.trim();
  const minLevel = recordLevel(parseInt(draft.minLevel, 10));
  const record = { id, name, description: draft.description.trim(), minLevel, ...own, feature, homebrewDraft: { trait: draft.trait } };
  return { type: kind, id, name, rulesetId: 'dnd5e', record };
}

/** The one feature of the draft's effect, named and described as the record is. */
function featureOf(draft: OwnOptionDraft, id: string, sourceKind: 'item' | 'manual'): Feature {
  const trait = { ...draft.trait, name: draft.name.trim(), description: draft.description };
  return { ...buildTraitFeature(trait, { idPrefix: id, sourceKind, sourceRefId: id, level: null }).feature, id };
}

export function infusionRecord(draft: OwnOptionDraft, id: string): GenericDefinition {
  const feature = featureOf(draft, `infusion_${id}`, 'item');
  // one that is only words is played by the table
  const told = draft.trait.effectKind === 'none' && !hasAdvancedFields(draft.trait) && feature.passive;
  return compile(INFUSION_RECORD, draft, id, told ? null : feature, { itemType: draft.itemType.trim() });
}

export function optionRecord(draft: OwnOptionDraft, id: string): GenericDefinition {
  return compile(OPTION_RECORD, draft, id, featureOf(draft, `option_${id}`, 'manual'), { lists: draft.lists });
}

/** Whether the builder can open a saved record without losing anything: a feature that came without its draft is edited as data. */
export const opensInBuilder = ({ type, record }: GenericDefinition): boolean =>
  (type === INFUSION_RECORD || type === OPTION_RECORD) && (!!record.homebrewDraft || !record.feature);

/** What the builder opens a saved record with. */
export function draftOfRecord({ name, record }: GenericDefinition): OwnOptionDraft {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const trait = (record.homebrewDraft as { trait?: DraftTrait } | undefined)?.trait;
  const minLevel = recordLevel(record.minLevel);
  return {
    name,
    description: text(record.description),
    minLevel: minLevel > 1 ? String(minLevel) : '',
    itemType: text(record.itemType),
    lists: Array.isArray(record.lists) ? record.lists.filter((l): l is string => typeof l === 'string') : [],
    trait: trait ? { ...newDraftTrait(name), ...trait } : newDraftTrait(name),
  };
}

export function optionErrors(kind: OwnOptionKind, draft: OwnOptionDraft): string[] {
  const name = draft.name.trim();
  return [
    ...(name
      ? poolOptionErrors(
          { trait: { ...draft.trait, name }, minLevel: draft.minLevel },
          kind === INFUSION_RECORD ? 'an infusion' : 'an option',
        )
      : ['Give it a name.']),
    ...(kind === OPTION_RECORD && draft.lists.length === 0 ? ['Pick the list it belongs to.'] : []),
  ];
}

export type OptionList = { label: string; ids: string[] };

/**
 * Every list of options the given classes and subclasses ask from, once each: the choices of several levels that offer the same options
 * are one list (a warlock's invocations).
 */
export function optionLists(records: readonly { name: string; from: unknown }[]): OptionList[] {
  const byOptions = new Map<string, OptionList>();
  const add = (owner: string, def: ChoiceDefinition) => {
    if (!Array.isArray(def.pool) || !takesOwnOptions(def)) return;
    const key = `${owner}|${def.pool
      .map(o => o.id)
      .sort()
      .join('|')}`;
    const known = byOptions.get(key);
    if (known) {
      if (!known.ids.includes(def.id)) known.ids.push(def.id);
    } else byOptions.set(key, { label: `${owner}: ${listName(def.prompt)}`, ids: [def.id] });
  };
  const walk = (value: unknown, owner: string): void => {
    if (Array.isArray(value)) value.forEach(v => walk(v, owner));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
    if ((value as ChoiceDefinition).kind === 'feature_pool' && (value as ChoiceDefinition).id) add(owner, value as ChoiceDefinition);
    else Object.values(value).forEach(v => walk(v, owner));
  };
  for (const r of records) walk(r.from, r.name);
  return [...byOptions.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** "Eldritch Invocations: choose 2 invocations." is the list "Eldritch Invocations"; "Choose a Fighting Style." is "Fighting Style". */
function listName(prompt: string): string {
  const [head, rest] = prompt.split(':');
  const name = rest !== undefined ? head : prompt.replace(/^choose (one|your|an?|\d+)\s+/i, '').replace(/\.$/, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}
