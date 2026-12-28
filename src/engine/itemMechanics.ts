import { Effect, Entity, Item, ItemInstance } from './types';
import { isInfusionFeature } from './infusionRules';
import { BASE_ARMOR_AC, NAMED_MAGIC_ARMOR, SHIELD_AC_BONUS } from './ruleset/dnd5e';
import { itemRepo } from '../content/itemRepo';
import { armorWeight, baseWeaponIdFromName, isArmorItem, isShield, isToolOrKit, isWeapon, BASE_WEAPON_CHOICES } from '../content/items/itemBrowse';
import { packWeapons } from '../content/items/packWeapons';
import { ItemIndexEntry, toItemIndexEntry } from '../content/itemRepo.types';

const KNOWN_ATTUNEMENT_ITEM_IDS = new Set([
  'ring_of_protection', 'cloak_of_protection', 'bracers_of_defense',
  'amulet_of_health', 'headband_of_intellect',
]);

/**
 * Item-identity closure: the ONE id-generation convention for a new owned
 * ItemInstance — same shape as equipmentDisplay.ts's pre-existing
 * acquisitionSourceId generator (Date.now + Math.random, base36), the
 * established per-row identity pattern already used in this codebase.
 * Lives here (not inventory.ts, which imports DEFAULT_RULES from
 * characterStore.ts) specifically so characterStore.ts's own load-time
 * migration hydration can import it without a circular dependency;
 * inventory.ts re-exports it for its own existing callers. Called only at
 * mutation/application boundaries (add/duplicate/migration) — never inside
 * recomputeDerived or another pure derivation function, which must only
 * ever CONSUME an already-stable id.
 */
export function generateItemInstanceId(): string {
  return 'item:' + Date.now().toString(36) + ':' + Math.random().toString(36).slice(2);
}

/**
 * Item-identity closure (pass 2, finding A): the ONE reusable legacy
 * ItemInstance identity hydrator — assigns a deterministic id
 * (`legacy:<entityId>:<side>:<index>:<itemId>`) to any owned instance that
 * doesn't already have one, and leaves every instance that already has an
 * id completely untouched. Deliberately does NOT resolve content
 * definitions (no itemRepo/homebrew lookup — unlike
 * hydrateItemInstanceDefinitionFacts) and does NOT read Zustand, so it's
 * safe to call from every path that can hand a deserialized Entity to
 * normal runtime: characterStore.ts's own boot-time load hydration, portable
 * character import (characterPortable.ts), and any other direct-import path
 * (backup restore's applyIncomingEntity) that would
 * otherwise bypass boot hydration entirely and expose an identity-less
 * legacy item straight into gameplay. Never called from recomputeDerived or
 * another pure derivation function — those only ever CONSUME an
 * already-stable id.
 *
 * Deterministic-by-array-position is safe specifically because this only
 * ever assigns an id to a row that doesn't have one yet; once a row has a
 * real id (from here, from creation, or from a prior call to this same
 * function), it's never touched again, and normal mutations (equip/
 * unequip/remove) never reorder either array — they only splice/filter/
 * push — so a not-yet-persisted legacy character re-hydrates the exact same
 * ids on every subsequent load until a real mutation persists them for good.
 */
export function hydrateLegacyItemInstanceIds(entity: Entity): Entity {
  // Malformed/partial data (e.g. a hand-crafted invalid import fixture, or
  // truly corrupt persisted JSON) may not even have a well-shaped
  // inventory yet — leave it untouched and let the caller's own structural
  // validator (validateEntityShape/validateEntityDeep) report that clearly,
  // rather than this hydrator throwing a confusing low-level TypeError
  // before validation ever runs.
  if (!entity.inventory || !Array.isArray(entity.inventory.equipped) || !Array.isArray(entity.inventory.carried)) {
    return entity;
  }
  // Item-identity closure (pass 3, finding A): reserve every ALREADY-
  // SUPPLIED nonempty id first, across BOTH collections, before assigning
  // anything — otherwise a deterministic legacy candidate synthesized for
  // one missing row could collide with a real id another row already
  // carries (e.g. a modern instance whose real id happens to equal what
  // this function would have generated for a different legacy row).
  // Deliberately does NOT touch or "repair" two rows that already share a
  // supplied id — that's invalid modern data, left visible for
  // validateEntityDeep to reject, never silently rewritten by a hydrator
  // whose whole job is filling in what's MISSING, not fixing what's wrong.
  const reserved = new Set<string>();
  for (const inst of [...entity.inventory.equipped, ...entity.inventory.carried]) {
    if (inst.id) reserved.add(inst.id);
  }

  /**
   * Item-identity closure (pass 3, finding B): a row is only MISSING an id
   * when the field is absent entirely (undefined/null) — a present-but-
   * empty-string id is malformed SUPPLIED data, not a gap to fill, and must
   * stay visible for validateEntityDeep to reject. `!inst.id` alone can't
   * tell those two cases apart (both are falsy), so this checks presence of
   * the key itself.
   */
  function isMissingId(inst: ItemInstance): boolean {
    return !('id' in inst) || inst.id === undefined || inst.id === null;
  }

  /**
   * Deterministic, collision-aware allocation for one missing-id row:
   * starts from the existing legacy candidate shape and, only if that's
   * already taken (by a supplied id OR by another row hydrated earlier in
   * this SAME pass), deterministically appends `:2`, `:3`, ... until an
   * unused candidate is found. No randomness — the same input (entity id,
   * side, index, itemId, and the same set of already-reserved ids)
   * produces the same output every time.
   */
  function allocateLegacyId(side: 'equipped' | 'carried', index: number, itemId: string): string {
    const base = `legacy:${entity.id}:${side}:${index}:${itemId}`;
    if (!reserved.has(base)) return base;
    let n = 2;
    let candidate = `${base}:${n}`;
    while (reserved.has(candidate)) {
      n += 1;
      candidate = `${base}:${n}`;
    }
    return candidate;
  }

  function withId(side: 'equipped' | 'carried') {
    return (inst: ItemInstance, index: number): ItemInstance => {
      if (!isMissingId(inst)) return inst;
      const id = allocateLegacyId(side, index, inst.itemId);
      reserved.add(id); // reserve immediately so the NEXT missing row in this pass can't collide with it either
      return { ...inst, id };
    };
  }
  const equipped = entity.inventory.equipped.map(withId('equipped'));
  const carried  = entity.inventory.carried.map(withId('carried'));
  if (
    equipped.every((h, i) => h === entity.inventory.equipped[i]) &&
    carried.every( (h, i) => h === entity.inventory.carried[i])
  ) return entity; // nothing changed — avoid unnecessary object creation
  return { ...entity, inventory: { ...entity.inventory, equipped, carried } };
}

export function resolveItemDefinition(itemId: string, homebrewItems: readonly Item[] = []): Item | undefined {
  return itemRepo.getItemSync(itemId)
    ?? homebrewItems.find(item => item.id === itemId);
}

export function itemRequiresAttunement(item: Pick<Item, 'id' | 'properties'> | undefined): boolean {
  if (!item) return false;
  return KNOWN_ATTUNEMENT_ITEM_IDS.has(item.id)
    || item.properties.some(property => property.toLowerCase().includes('requires attunement'));
}

/** What the character is wearing, for effects gated on armor ("while you aren't wearing Heavy armor"). */
export type WornGear = { armor: 'none' | 'light' | 'medium' | 'heavy'; shield: boolean };

export function wornGearOf(equipped: readonly ItemInstance[], resolve: (itemId: string) => Item | undefined): WornGear {
  const rank = { none: 0, light: 1, medium: 2, heavy: 3 } as const;
  let armor: WornGear['armor'] = 'none';
  let shield = false;
  for (const i of equipped) {
    // The catalog when it resolves, otherwise the facts hydrated onto the instance when it was equipped.
    const def = resolve(i.itemId);
    const entry = def ? toItemIndexEntry(def) : undefined;
    const w = (entry ? armorWeight(entry) : (i.armorWeight ?? null)) ?? baseArmorWeight(i.baseArmor) ?? null;   // or its chosen base
    if (w && rank[w] > rank[armor]) armor = w;
    if (entry ? isShield(entry) : i.isShield === true) shield = true;
  }
  return { armor, shield };
}

export function statedArmorAc(item: Pick<Item, 'name' | 'properties' | 'features'> & { id?: string }, plain = false, chosenBase?: string, chosenBonus?: number): Effect | null {
  // an infusion on the copy adds to what the armor gives: it is not the armor's own AC, and its text states no bonus of the armor's
  const own = (item.features ?? []).filter(f => !isInfusionFeature(f));
  const ownAc = own.some(f => (f.effects ?? []).some(e => e.target === 'ac'));
  if (ownAc && !plain) return null;
  const entry = toItemIndexEntry({ id: item.id ?? item.name, weight: 0, cost: '', ...item });
  const description = own.map(f => f.description ?? '').join(' ');
  const named = NAMED_MAGIC_ARMOR.find(n => n.name.test(item.name));
  // a bonus that only counts sometimes ("+2 bonus to AC against ranged attacks") is not added
  const textBonus = item.name.match(/\+(\d)/)?.[1] ?? description.match(/\+(\d) bonus to (?:AC|Armor Class)(?! against)/i)?.[1];
  const bonus = plain ? 0 : chosenBonus ?? (textBonus !== undefined ? parseInt(textBonus, 10) : named?.bonus ?? 0);
  if (isShield(entry)) return { type: 'stat_modifier', target: 'ac', operation: 'add', value: SHIELD_AC_BONUS + bonus, condition: null };
  // armor only when something says so: Dragonhide Belt or Leatherworker's Tools are not hide or leather armor
  if (isToolOrKit(entry) || !isArmorItem(entry)) return null;
  const weight = armorWeight(entry);
  const stated = item.properties.map(p => p.toLowerCase().match(/^ac (\d+)(.*)$/)).find(Boolean);
  // rules' own for a named magic armor, unless the heading says "Any…" (the player picks the base: no guess)
  const keys = Object.keys(BASE_ARMOR_AC).sort((a, b) => b.length - a.length);
  const firstIn = (s: string) => keys.map(k => ({ k, at: s.search(new RegExp(`\\b${k}\\b`)) })).filter(x => x.at >= 0)
    .sort((a, b) => a.at - b.at || b.k.length - a.k.length)[0]?.k;
  const heading = description.match(/^\s*Armor \(([^)]*)\)/i)?.[1].toLowerCase().replace(/,?\s*except\b.*$/, '');
  const anyBase = !!heading && /^any\b/.test(heading);
  const chosen = chosenBase && BASE_ARMOR_AC[chosenBase] ? chosenBase : undefined;
  const base = firstIn(item.name.toLowerCase()) ?? (heading && !anyBase ? firstIn(heading) : undefined) ?? chosen ?? (anyBase ? undefined : named?.base);
  // a stated "ac 14" is the armor's own AC, as in the armor table; a magic bonus adds to it like to a base found any other way
  const ac = stated ? parseInt(stated[1], 10) + bonus : base ? BASE_ARMOR_AC[base].ac + bonus : null;
  if (ac === null) return null;
  const dexCap = stated
    ? (/\bdex(?:terity)?\b/.test(stated[2]) ? (stated[2].match(/max (\d+)/) ? parseInt(stated[2].match(/max (\d+)/)![1], 10) : null) : 0)
    : base ? BASE_ARMOR_AC[base].dexCap : (weight === 'light' ? null : weight === 'medium' ? 2 : 0);
  return {
    type: 'base_ac_formula', target: 'ac', operation: 'set', value: ac, condition: null,
    ...(dexCap === 0 ? {} : { formulaAbilities: ['dex'], ...(dexCap === null ? {} : { formulaAbilityCap: { dex: dexCap } }) }),
  };
}

/** The bonuses the owner can pick for a record that covers several ("Armor, +1, +2, or +3": the SRD 5.2.1 armor, shield, weapon,
 *  ammunition and Wand of the War Mage), or null. Until one is picked the name's first one (+1) counts. */
export function bonusChoices(item: Pick<Item, 'name'>): number[] | null {
  const m = item.name.match(/\+(\d),\s*\+(\d),?\s*or\s*\+(\d)/i);
  return m ? [m[1], m[2], m[3]].map(n => parseInt(n, 10)) : null;
}

/** A base armor's weight, from its row of the armor table (no Dexterity cap: light; a cap of 2: medium; none added: heavy). */
export function baseArmorWeight(base: string | undefined): 'light' | 'medium' | 'heavy' | undefined {
  const row = base ? BASE_ARMOR_AC[base] : undefined;
  return !row ? undefined : row.dexCap === null ? 'light' : row.dexCap === 2 ? 'medium' : 'heavy';
}

/**
 * The base armors the owner can pick for a magic armor whose rules leave the base open ("Armor (Any Medium or Heavy, Except Hide
 * Armor)": Adamantine Armor, Armor +1, Armor of Resistance), or null when the item fixes its own base or is not armor. From the
 * description's "Any…" heading, else the rules' own for a named magic armor, else every base armor.
 */
export function baseArmorChoices(item: Pick<Item, 'name' | 'properties' | 'features'> & { id?: string }): string[] | null {
  if ((item.features ?? []).some(f => (f.effects ?? []).some(e => e.target === 'ac'))) return null;
  const entry = toItemIndexEntry({ id: item.id ?? item.name, weight: 0, cost: '', ...item });
  if (isShield(entry) || isToolOrKit(entry) || statedArmorAc(item)) return null;
  const saysArmor = item.properties.some(p => /armor/i.test(p)) || /\barmou?r\b/i.test(item.name);
  if (!saysArmor) return null;
  const description = (item.features ?? []).map(f => f.description ?? '').join(' ');
  const heading = description.match(/^\s*Armor \(([^)]*)\)/i)?.[1].toLowerCase();
  const named = NAMED_MAGIC_ARMOR.find(n => n.name.test(item.name));
  const weights: readonly string[] = heading && /^any\b/.test(heading)
    ? ['light', 'medium', 'heavy'].filter(w => heading.replace(/except\b.*$/, '').includes(w))
    : named?.anyOf ?? ['light', 'medium', 'heavy'];
  const except = heading?.match(/except\b(.*)$/)?.[1] ?? (named?.except ?? []).join(' ');
  return Object.keys(BASE_ARMOR_AC).filter(k => weights.includes(baseArmorWeight(k)!) && !new RegExp(`\\b${k}\\b`).test(except));
}

/** The "Weapon (Any …)" heading of a magic item's rules text, lower case, or undefined. */
function weaponHeading(item: Pick<Item, 'features'>): string | undefined {
  return (item.features ?? []).map(f => f.description ?? '').join(' ').match(/^\s*Weapon \(Any ([^)]*)\)/i)?.[1].toLowerCase();
}

export function baseWeaponChoices(item: Pick<Item, 'name' | 'features'>): string[] | null {
  const heading = weaponHeading(item);
  if (!heading || /ammunition/.test(heading)) return null;
  if ((item.features ?? []).some(f => (f.abilityEffects ?? []).some(e => e.type === 'damage'))) return null;
  const named = baseWeaponIdFromName(item.name);
  if (BASE_WEAPON_CHOICES.some(w => w.id === named) || packWeapons().some(w => w.item.id === named)) return null; // it names its base
  const fits = (w: { key: string; martial: boolean; ranged: boolean }) =>
    (/melee/.test(heading) ? !w.ranged : /ranged/.test(heading) ? w.ranged : true)
    && (/^simple\b(?! or)/.test(heading) ? !w.martial : /^martial\b/.test(heading) ? w.martial : true)
    && (/sword/.test(heading) ? /sword|scimitar|rapier/.test(w.key) : true);
  // then the weapons packs add (decision 5), as their items: the item is what the chosen base attacks with
  const pack = packWeapons().filter(({ type }) => fits({ key: type.name.toLowerCase(), martial: type.martial, ranged: type.ranged }));
  return [...BASE_WEAPON_CHOICES.filter(fits).map(w => w.id), ...pack.map(w => w.item.id)];
}

/** The weapons each kind of ammunition is fired from (matched in the weapon's name). */
export const AMMUNITION_LAUNCHERS: Record<string, string[]> = {
  arrows: ['longbow', 'shortbow'], bolts: ['crossbow'], 'sling bullets': ['sling'], 'firearm bullets': ['musket', 'pistol'], needles: ['blowgun'],
};

/** The kinds a magic ammunition whose rules leave it open ("Weapon (Any Ammunition)") can be, or null. */
export function ammunitionKindChoices(item: Pick<Item, 'features'>): string[] | null {
  return /ammunition/.test(weaponHeading(item) ?? '') ? Object.keys(AMMUNITION_LAUNCHERS) : null;
}

/** A weapon as it attacks: with a chosen base weapon (baseWeaponChoices), the magic weapon's record plus the base's properties
 *  (finesse, two-handed, ammunition...), and the base itself for its name and proficiency. */
export function withChosenBaseWeapon(instance: Pick<ItemInstance, 'baseWeapon'>, definition: Item, homebrewItems: readonly Item[] = []): { definition: Item; base?: Item } {
  const base = instance.baseWeapon ? resolveItemDefinition(instance.baseWeapon, homebrewItems) : undefined;
  return base ? { definition: { ...definition, properties: [...definition.properties, ...base.properties] }, base } : { definition };
}

export function itemWearsArmorOrShield(item: Item | undefined): boolean {
  if (!item) return false;
  const entry = toItemIndexEntry(item);
  return armorWeight(entry) !== null || isShield(entry);
}

/**
 * Item-identity closure (duplicate item-instance identity): the explicit
 * rule separating STATELESS/FUNGIBLE items (ordinary quantity stacking is
 * fine — arrows, rope, rations) from STATEFUL items, where two owned copies
 * must be able to carry independent mutable state (equipped/attuned/
 * infused/feature-granting) and must never be silently combined into one
 * shared row. True when the definition requires attunement, is a weapon,
 * is armor or a shield (all independently equippable/attunable per copy),
 * or declares any Feature at all (a magic item's mechanical effects are
 * exactly the state that must stay per-instance — this catches a
 * non-weapon/armor/attunement item like Broom of Flying too, whose only
 * signal is a real, if purely descriptive, authored feature). Everything
 * else (plain gear with no features and no equip/attune concept) is
 * fungible. Deliberately definition-only — an explicit content-driven rule
 * rather than a name-based heuristic (e.g. sniffing "Longsword" vs "Rope").
 *
 * Item-identity closure (pass 3, finding D): deliberately requires the
 * FULL resolved `Item`, never the lighter Tier-1 `ItemIndexEntry` — that
 * index doesn't carry the features array at all, so a feature-bearing item
 * with no damage effect and no attunement/weapon/armor/shield signal (e.g.
 * Broom of Flying) would silently misclassify as fungible if this ever
 * accepted it. Every caller must resolve the full definition first (see
 * resolveItemDefinition, itemMechanics.ts) — the SAME one authoritative
 * classifier for both ordinary inventory acquisition and creation/
 * Additional Equipment, never a second, creation-only definition of
 * "stateful."
 */
export function isStatefulItem(item: Item | ItemIndexEntry | undefined): boolean {
  if (!item) return false;
  const isFullDefinition = 'features' in item;
  const entry = isFullDefinition ? toItemIndexEntry(item) : item;
  return itemRequiresAttunement(item)
    || isWeapon(entry)
    || armorWeight(entry) !== null
    || isShield(entry)
    || (isFullDefinition ? item.features.length > 0 : item.hasFeatures === true);
}

/** Resolve one authoritative feature set. Legacy instance.features historically copied
 * definition features, so they cannot override a resolved current definition. The only
 * existing explicit instance-only feature is the feature named by infusedWith. */
export function effectiveItemFeatures(instance: ItemInstance, definition: Item | undefined) {
  if (!definition) return instance.features;
  const infusionId = instance.infusedWith ? `infusion_${instance.infusedWith}` : null;
  const instanceOnly = infusionId ? instance.features.filter(feature => feature.id === infusionId) : [];
  const definitionIds = new Set(definition.features.map(feature => feature.id));
  return [...definition.features, ...instanceOnly.filter(feature => !definitionIds.has(feature.id))];
}

/** Resolve attack features for weapons whose magic-item record only describes
 * the special property. Base weapon dice remain catalog data; this composes
 * them at runtime without inventing an activation for the passive feature. */
export function effectiveWeaponAttackFeatures(instance: ItemInstance, definition: Item | undefined, homebrewItems: readonly Item[] = []) {
  const own = effectiveItemFeatures(instance, definition);
  if (!definition || own.some(feature => feature.abilityEffects?.some(effect => effect.type === 'damage'))) return own;
  if (!instance.baseWeapon && !isWeapon(toItemIndexEntry(definition))) return own;
  const baseId = instance.baseWeapon ?? baseWeaponIdFromName(definition.name);
  const baseDefinition = baseId && baseId !== definition.id
    ? itemRepo.getItemSync(baseId) ?? homebrewItems.find(item => item.id === baseId)
    : undefined;
  const attacks = baseDefinition?.features.filter(feature => feature.abilityEffects?.some(effect => effect.type === 'damage')) ?? [];
  return [...own, ...attacks];
}

/** Refresh immutable definition facts without overwriting mutable instance state. */
export function hydrateItemInstanceDefinitionFacts(
  instance: ItemInstance, definition: Item | undefined,
): ItemInstance {
  if (!definition) return instance;
  const features = effectiveItemFeatures(instance, definition);
  const requiresAttunement = itemRequiresAttunement(definition);
  const wearsArmorOrShield = itemWearsArmorOrShield(definition);
  const entry = toItemIndexEntry(definition);
  const weight = armorWeight(entry) ?? baseArmorWeight(instance.baseArmor);
  const shield = isShield(entry);
  const statedAc = statedArmorAc({ id: definition.id, name: definition.name, properties: definition.properties, features }, false, instance.baseArmor, instance.magicBonus) ?? undefined;
  if (features === instance.features
    && requiresAttunement === instance.requiresAttunement
    && wearsArmorOrShield === instance.wearsArmorOrShield
    && weight === instance.armorWeight && (shield || undefined) === (instance.isShield || undefined)
    && JSON.stringify(statedAc) === JSON.stringify(instance.statedAc)) return instance;
  return { ...instance, features, requiresAttunement, wearsArmorOrShield, armorWeight: weight, isShield: shield, statedAc };
}

export function hydrateEntityItemDefinitionFacts(entity: Entity): Entity {
  const equipped = entity.inventory.equipped.map(instance =>
    hydrateItemInstanceDefinitionFacts(instance, resolveItemDefinition(instance.itemId)));
  const carried = entity.inventory.carried.map(instance =>
    hydrateItemInstanceDefinitionFacts(instance, resolveItemDefinition(instance.itemId)));
  if (equipped.every((item, i) => item === entity.inventory.equipped[i])
    && carried.every((item, i) => item === entity.inventory.carried[i])) return entity;
  return { ...entity, inventory: { ...entity.inventory, equipped, carried } };
}

/** One eligibility predicate shared by passive effects, attacks, and item actions. */
export function isItemMechanicallyActive(
  instance: ItemInstance,
  definition: Item | undefined,
): boolean {
  const requiresAttunement = definition
    ? itemRequiresAttunement(definition)
    : instance.requiresAttunement === true;
  return !requiresAttunement || instance.attuned;
}
