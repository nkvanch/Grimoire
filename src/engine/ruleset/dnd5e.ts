// ============================================================================
// FILE: src/engine/ruleset/dnd5e.ts
// The D&D 5e ruleset's references to particular classes, features and spells: the one place in the engine that may name
// content (contract ARCH-006: entries belong in packs, not engine branches; ARCH-008: ruleset differences are narrow
// strategies). An engine rule that depends on one class or feature reads the name from here, so the dependency is declared
// once and visible. src/engine/__tests__/enginePurity.test.ts fails if another engine file names one of these.
// Content outside the SRD is named in dnd5eNonSrd.ts instead, which the public export empties (nonSrdIds.test.ts).
// ============================================================================
import { NON_SRD } from './dnd5eNonSrd';

/** Wild Shape: the classes whose level sets its duration, and the 2014 Druid whose level sets its form limits. */
export const WILD_SHAPE_CLASS_IDS: readonly string[] = ['druid', 'druid_2024'];
export const WILD_SHAPE_2014_CLASS_ID = 'druid';

/** Martial Arts: the feature that grants it, the class whose level scales its die, and the die by that level (highest first). */
export const MARTIAL_ARTS = {
  '2014': { featureId: 'martial_arts', classId: 'monk', dice: [[17, '1d10'], [11, '1d8'], [5, '1d6'], [1, '1d4']] as const },
  '2024': { featureId: 'monk_2024_martial_arts', classId: 'monk_2024', dice: [[17, '1d12'], [11, '1d10'], [5, '1d8'], [1, '1d6']] as const },
};
/** The feature whose holder has a ki save DC (Wisdom-based, separate from a spell save DC). */
export const KI_SAVE_FEATURE_ID = 'martial_arts';

/** The classes whose level sets how many items can be infused at once. */
export const INFUSION_CLASS_IDS = NON_SRD.infusionClassIds;

/** Features that give advantage on Constitution saves to keep concentration. */
export const CONCENTRATION_ADVANTAGE_FEATURE_IDS = NON_SRD.concentrationAdvantageFeatureIds;

/** Attunement: the base number of items, features that set a higher number (the first held wins), and features that add to it. */
export const ATTUNEMENT = { base: 3, setBy: NON_SRD.attunementSetBy, addBy: NON_SRD.attunementAddBy };

/** Features that make a character count as Large for weapons that care about size. */
export const COUNTS_AS_LARGE_FEATURE_IDS = NON_SRD.countsAsLargeFeatureIds;

/** The resource a monster spends on legendary actions. */
export const LEGENDARY_ACTIONS_RESOURCE_ID = 'legendary_actions';

/** Words that sort a spell's action card when the spell does not say what it is: checked in this order, name or description. */
export const SPELL_CARD_KEYWORDS = {
  healingName: ['heal', 'cure', 'restoration'],
  controlDescription: ['paralyz', 'charm', 'frighten', 'banish', 'sleep', 'incapacitat', 'restrain', 'stun'],
  damageDescription: ['damage'],
  damageName: ['bolt', 'blast', 'fire', 'lightning', 'frost', 'thunder'],
  buffName: ['bless', 'haste', 'shield', 'stoneskin', 'mage armor', 'invisib'],
  buffDescription: ['bonus', 'advantage'],
};

/** Features whose use gives one more action this turn (Action Surge: "take one additional action"), 2014 and 2024. */
export const EXTRA_ACTION_FEATURE_IDS: readonly string[] = ['action_surge', 'fighter_2024_action_surge'];

/**
 * The SRD armor table: each base armor's AC and how much Dexterity it adds (null: all of it; 0: none), and a shield's bonus. Read
 * when a piece of armor carries no AC effect of its own (itemMechanics.ts statedArmorAc); longer names are matched first.
 */
export const BASE_ARMOR_AC: Readonly<Record<string, { ac: number; dexCap: number | null }>> = {
  padded: { ac: 11, dexCap: null }, leather: { ac: 11, dexCap: null }, 'studded leather': { ac: 12, dexCap: null },
  hide: { ac: 12, dexCap: 2 }, 'chain shirt': { ac: 13, dexCap: 2 }, 'scale mail': { ac: 14, dexCap: 2 }, breastplate: { ac: 14, dexCap: 2 },
  'half plate': { ac: 15, dexCap: 2 }, 'ring mail': { ac: 14, dexCap: 0 }, 'chain mail': { ac: 16, dexCap: 0 }, splint: { ac: 17, dexCap: 0 },
  plate: { ac: 18, dexCap: 0 },
};
export const SHIELD_AC_BONUS = 2;
/** Magic armor whose AC bonus or base armor the rules fix, for data that states neither (paraphrased descriptions): used only when
 *  the item's name and text give no bonus or base of their own. */
export const NAMED_MAGIC_ARMOR: readonly { name: RegExp; bonus: number; base?: string; anyOf?: readonly ('light' | 'medium' | 'heavy')[]; except?: readonly string[] }[] = [
  // the player picks the base: medium or heavy, not hide (for data with no "Armor (Any…)" heading saying so)
  { name: /\badamantine armor\b/i, bonus: 0, anyOf: ['medium', 'heavy'], except: ['hide'] },
  { name: /\bmithral armor\b/i, bonus: 0, anyOf: ['medium', 'heavy'], except: ['hide'] },
  { name: /\bdragon scale mail\b/i, bonus: 1 },
  { name: /\bdwarven\b/i, bonus: 2 },
  { name: /\befreeti chain\b/i, bonus: 3 },
  { name: /\belven chain\b/i, bonus: 1, base: 'chain shirt' },
  { name: /\bdemon armor\b/i, bonus: 1, base: 'plate' },
  { name: /\barmor of (?:in)?vulnerability\b/i, bonus: 0, base: 'plate' },
];
