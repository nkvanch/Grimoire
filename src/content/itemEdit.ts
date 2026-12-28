// src/content/itemEdit.ts
// Editing an item in the builder. The form shows a part of the record: what the person changes there goes back to where the record keeps it (a
// pack keeps a text and an attack apart, the builder puts both in one feature), and everything else stays as it was. The native desktop app is
// held to the same results (src/engine/__tests__/parityItemEditScenarios.ts).
import { canonicalJson } from '../engine/contentPackManifest';
import { mergeHomebrewDefinition } from '../engine/homebrewRoundTrip';
import type { AbilityEffect, Effect, Feature, Item } from '../engine/types';
import { describeFeatureMechanics, mechanicsLabel } from './featureMechanics';
import { compileItemFeature, compileItemFields, compileItemProperties, type ItemDraft } from './homebrewCompile';
import { toItemIndexEntry } from './itemRepo.types';
import { isWeapon } from './items/itemBrowse';
import { newDraftTrait } from './traitCompiler';

export const ITEM_RARITIES = ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'];
export const WEAPON_PROPERTY_TAGS = [
  'finesse',
  'light',
  'heavy',
  'two-handed',
  'versatile',
  'thrown',
  'reach',
  'ammunition',
  'loading',
  'special',
];
export const ARMOR_CATEGORIES = ['light armor', 'medium armor', 'heavy armor', 'shield'];

/** Whatever the order of the members: the other app may keep them in another one. */
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);
type Damage = Extract<AbilityEffect, { type: 'damage' }>;
const damageOf = (f: Feature) => (f.abilityEffects ?? []).filter((e): e is Damage => e.type === 'damage');
const armorClassOf = (f: Feature) => f.effects.find(e => e.type === 'base_ac_formula' && !e.condition);
/** Whether a feature is a name and a text only. */
const onlyText = (f: Feature) =>
  Object.entries(f).every(
    ([k, v]) =>
      ['id', 'name', 'description', 'source', 'level', 'passive'].includes(k) || v == null || (Array.isArray(v) && v.length === 0),
  );
/** The feature the builder made: the whole item when it made the item, only the added effect when a pack did. */
const ownIdOf = (item: Item) => (item.homebrewDraft?.editorFeatureId as string | undefined) ?? `${item.id}_feat`;

/** The words, besides the form's own, by which a record says its type. */
const TYPE_WORDS: Partial<Record<ItemDraft['category'], RegExp>> = { weapon: /^(magic )?weapon\b/i, armor: /^armor\b/i };
/** With a new type the words of the old one go: a ring is no "magic weapon". */
function retyped(opened: ItemDraft, draft: ItemDraft): ItemDraft {
  const words = draft.category === opened.category ? undefined : TYPE_WORDS[opened.category];
  const kept = draft.extraProps
    .split(',')
    .filter(p => !words?.test(p.trim()))
    .join(',');
  return kept === draft.extraProps ? draft : { ...draft, extraProps: kept.trim() };
}

/** What the form opens with: the draft the builder saved, or what the record itself says when the builder did not make it. */
export function itemDraftOf(item: Item): ItemDraft {
  const props = item.properties.map(p => p.toLowerCase());
  const first = (of: string[]) => of.find(p => props.includes(p)) ?? null;
  const rarity = first(ITEM_RARITIES);
  const armor = first(ARMOR_CATEGORIES);
  const armorClass = armor ? item.features.map(armorClassOf).find(Boolean) : undefined;
  const damage = item.features.map(damageOf).find(d => d.length > 0);
  const kept = mechanicsLabel(item.features.filter(f => damageOf(f).length === 0));
  const read: ItemDraft = {
    name: item.name,
    origin: item.origin,
    cost: item.cost === '-' ? '' : item.cost,
    weight: item.weight ? String(item.weight) : '',
    description: item.features[0]?.description ?? '',
    category: isWeapon(toItemIndexEntry(item))
      ? 'weapon'
      : armor
        ? 'armor'
        : props.includes('wondrous item')
          ? 'wondrous'
          : (first(['potion', 'scroll', 'ring', 'wand', 'staff', 'rod', 'tool']) ?? (rarity ? 'other' : 'gear')),
    rarity,
    armorCategory: armor ?? 'light armor',
    weaponProps: WEAPON_PROPERTY_TAGS.filter(p => props.includes(p)),
    extraProps: '',
    weaponClass: first(['simple', 'martial']) as ItemDraft['weaponClass'],
    weaponRangeSel: first(['melee', 'ranged']) as ItemDraft['weaponRangeSel'],
    weaponDamage: damage?.map(d => ({ dice: d.dice, damageType: d.damageType })) ?? [{ dice: '', damageType: 'slashing' }],
    acValue: armorClass?.value == null ? '' : String(armorClass.value),
    acAddsDex: !!armorClass?.formulaAbilities?.includes('dex'),
    trait: { ...newDraftTrait('Effect'), ...(kept === 'Flavor only' ? {} : { mechanicsSummary: kept }) },
    imageUri: item.imageUri,
    rulesetId: item.rulesetId,
  };
  const said = compileItemProperties(read);
  read.extraProps = item.properties.filter(p => !said.includes(p.toLowerCase())).join(', ');
  return item.features.some(f => f.id === ownIdOf(item)) ? { ...read, ...item.homebrewDraft } : read;
}

/** The record's own properties, without those the form took out and with those it added. */
function editedProperties(original: string[], was: string[], now: string[]): string[] {
  if (same(original, was)) return now;
  const parts = (p: string) =>
    p
      .toLowerCase()
      .split(',')
      .map(x => x.trim()); // one property can list several things
  const kept = original.filter(p => parts(p).every(x => now.includes(x) || !was.includes(x)));
  const had = original.flatMap(parts);
  const has = kept.flatMap(parts);
  return [...kept, ...now.filter(p => !has.includes(p) && (had.includes(p) || !was.includes(p)))];
}

/** The item an edit saves: `original` with what the person changed since the form opened. */
export function editItemFields(original: Item, edited: ItemDraft): Item {
  const { id } = original;
  const opened = itemDraftOf(original);
  const draft = retyped(opened, edited);
  const [was, now] = [opened, draft].map(d => ({
    feature: compileItemFeature(d, id),
    armor: compileItemFeature({ ...d, trait: newDraftTrait('') }, id).effects,
    added: compileItemFeature({ ...d, category: 'gear' }, id).effects,
  }));
  const added: Feature = { ...now.feature, effects: [] };
  delete added.abilityEffects;
  delete added.activation;
  const own = original.features.find(f => f.id === ownIdOf(original)) ?? added;
  const all = original.features.includes(own) ? original.features : [...original.features, own];

  // where each part of the form lives; what has no place yet goes into the builder's own feature
  const texts = all.filter(f => f !== added && f.description.trim() === was.feature.description);
  if (texts.length === 0 && draft.description.trim() !== opened.description.trim()) texts.push(all[0]);
  const attack = all.find(f => damageOf(f).length > 0) ?? own;
  const worn = was.armor.length > 0 ? (all.find(armorClassOf) ?? own) : own;

  const features = all.flatMap(f => {
    const next = {
      ...f,
      name: draft.name.trim() && f.name.startsWith(original.name) ? now.feature.name + f.name.slice(original.name.length) : f.name,
    };
    let emptied = f === added;
    if (f === attack && !same(was.feature.abilityEffects, now.feature.abilityEffects)) {
      const effects = [...(f.abilityEffects ?? []).filter(e => e.type !== 'damage'), ...(now.feature.abilityEffects ?? [])];
      emptied = effects.length === 0;
      if (emptied) {
        delete next.abilityEffects;
        delete next.activation;
      } else Object.assign(next, { abilityEffects: effects, activation: f.activation ?? now.feature.activation });
    }
    if (f === worn && !same(was.armor, now.armor)) {
      const before = was.armor.length > 0 ? armorClassOf(f) : undefined;
      next.effects = before ? next.effects.flatMap((e): Effect[] => (e === before ? now.armor : [e])) : [...now.armor, ...next.effects];
    }
    if (f === own && !same(was.added, now.added)) {
      next.effects = [...next.effects.filter(e => !was.added.some(a => same(a, e))), ...now.added];
      emptied = now.added.length === 0;
    }
    if (texts.includes(f)) next.description = now.feature.description;
    else if (f === own && own !== original.features[0])
      next.description = draft.trait.description.trim() || describeFeatureMechanics([{ ...next, activation: undefined }]).join(' · ');
    return emptied && !texts.includes(f) && onlyText(next) ? [] : [next];
  });
  const saved = mergeHomebrewDefinition<Item>(original, {
    ...compileItemFields(draft, id),
    ...(draft.cost === opened.cost ? { cost: original.cost } : {}),
    properties: editedProperties(original.properties, compileItemProperties(opened), compileItemProperties(draft)),
    features,
    homebrewDraft: features.some(f => f.id === own.id)
      ? { ...compileItemFields(draft, id).homebrewDraft, editorFeatureId: own.id }
      : undefined,
  });
  // whether it is a weapon is what the person picked, whatever its name sounds like
  if (draft.category !== opened.category && isWeapon(toItemIndexEntry(saved)) !== (draft.category === 'weapon'))
    saved.properties.push(draft.category === 'weapon' ? 'weapon' : 'gear');
  return saved;
}
