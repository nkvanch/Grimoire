// A character carries its own copy of what its class and species gave it. When the rules of the app are corrected, the characters made before
// get the correction here, when they are opened. Each step changes only what is behind, so opening a character again changes nothing.
import { speaksOfTheApp } from './aboutTheApp';
import { applyGrant, grantFeatureSpells, grantSecondClass, queueChoice } from './levelingGrants';
import { ancestryChoiceOf, raceTraitsLeft } from './levelingSpecies';
import { getClassLevels, multiclassProficienciesFor } from './multiclass';
import type {
  CharClass,
  ChoiceDefinition,
  CountFormula,
  Entity,
  EntitlementSourceKind,
  Feature,
  ItemInstance,
  KnownSpellsGrant,
  LevelEntry,
  Race,
  ResourceGrant,
  Subrace,
} from './types';

/** What this character's classes, subclasses and species give by today's rules. */
export type CurrentRules = {
  classes: readonly CharClass[];
  race: Race | null;
  subrace?: Subrace | null;
  subclasses: readonly { classId: string; subclassId: string; /** in that class */ level: number; entries: readonly LevelEntry[] }[];
  counts: readonly ResourceGrant[];
  /** By `traitKey`. */
  traits: ReadonlyMap<string, Feature>;
  /** By id. */
  choices: ReadonlyMap<string, ChoiceDefinition>;
};

export const traitKey = (f: Pick<Feature, 'id' | 'source'>) => `${f.source.refId}:${f.id}`;

export function correctOlderCharacter(entity: Entity, rules: CurrentRules): Entity {
  if (entity.kind !== 'character') return entity;
  const steps = [
    withCountFormulas,
    withTodaysTraits,
    withTodaysInfusions,
    withSpeciesSpells,
    withSubclassSpells,
    withSecondClasses,
    withTodaysQuestions,
  ];
  return steps.reduce((e, step) => step(e, rules), entity);
}

const hasFormula = (c: CountFormula) => !!(c.perProficiencyBonus || c.perAbilityModifier || c.perLevel);

/** A count that was a fixed number follows the ability, the proficiency bonus or the level its rule names. */
function withCountFormulas(entity: Entity, { counts }: CurrentRules): Entity {
  let changed = false;
  const custom = entity.resources.custom.map(r => {
    const now = hasFormula(r) ? undefined : counts.find(c => c.resourceId === r.id && hasFormula(c));
    if (!now) return r;
    changed = true;
    return {
      ...r,
      name: now.name,
      perProficiencyBonus: now.perProficiencyBonus,
      perAbilityModifier: now.perAbilityModifier,
      perLevel: now.perLevel,
      maximumPlus: now.maximumPlus,
    };
  });
  return changed ? { ...entity, resources: { ...entity.resources, custom } } : entity;
}

const addsToASense = (f: Feature) => f.effects.some(e => e.senseExtends);
const growsWithLevel = (f: Feature) => !!f.abilityEffects?.some(a => 'diceByLevel' in a && a.diceByLevel);

/** An old copy that speaks about the app, or lacks what makes the trait do what its text says. */
const isBehind = (held: Feature, now: Feature): boolean =>
  (speaksOfTheApp(held.description) && !speaksOfTheApp(now.description)) ||
  (!held.effects.length && !!now.effects.length) ||
  (!held.abilityEffects?.length && !!now.abilityEffects?.length) ||
  (!held.activation?.resourceCost && !!now.activation?.resourceCost) ||
  (!growsWithLevel(held) && growsWithLevel(now)) ||
  (!addsToASense(held) && addsToASense(now));

/** Such a copy becomes today's. A text the player wrote stays. */
function withTodaysTraits(entity: Entity, rules: CurrentRules): Entity {
  let next = entity;
  for (const held of entity.features) {
    const now = rules.traits.get(traitKey(held));
    if (!now || !isBehind(held, now)) continue;
    const trait = {
      ...held,
      name: now.name,
      passive: now.passive,
      description: speaksOfTheApp(held.description) ? now.description : held.description,
      level: held.source.kind === 'race' ? (now.level ?? held.level) : held.level,
      effects: now.effects.length ? now.effects : held.effects,
      activation: now.activation ?? held.activation,
      abilityEffects: now.abilityEffects?.length ? now.abilityEffects : held.abilityEffects,
    };
    next = { ...next, features: next.features.map(f => (f === held ? trait : f)) };
    next = withUses(grantFeatureSpells(next, trait), trait, rules);
  }
  return next;
}

/** An infused item holds a copy too. The damage type it was made for is in that copy, so only what it lacks is taken over. */
function withTodaysInfusions(entity: Entity, { traits }: CurrentRules): Entity {
  let changed = false;
  const renew = (item: ItemInstance): ItemInstance => {
    const features = item.features.map(held => {
      const now = item.infusedWith && traits.get(traitKey(held));
      if (!now || addsToASense(held) || !addsToASense(now)) return held;
      changed = true;
      return { ...held, description: now.description, effects: now.effects };
    });
    return { ...item, features };
  };
  const { equipped, carried } = entity.inventory;
  const inventory = { ...entity.inventory, equipped: equipped.map(renew), carried: carried.map(renew) };
  return changed ? { ...entity, inventory } : entity;
}

/** The count a trait spends, when the character does not have it yet. */
function withUses(entity: Entity, trait: Feature, { counts, race, subrace }: CurrentRules): Entity {
  const id = trait.activation?.resourceCost?.resourceId;
  const uses = id && !entity.resources.custom.some(r => r.id === id) && counts.find(c => c.resourceId === id);
  if (!uses) return entity;
  const has = (from?: { resources?: ResourceGrant[] } | null) => from?.resources?.some(r => r.resourceId === id);
  const source = has(trait)
    ? { kind: 'feature' as const, id: trait.id }
    : has(subrace)
      ? { kind: 'subrace' as const, id: subrace!.id }
      : has(race)
        ? { kind: 'race' as const, id: race!.id }
        : { kind: trait.source.kind as EntitlementSourceKind, id: trait.source.refId };
  return applyGrant(entity, { kind: 'resource', value: uses }, 0, undefined, source);
}

const spellsOf = (f: Feature) => f.effects.flatMap(e => (e.type === 'grant_spell' ? [...(e.spellIds ?? []), ...(e.cantripIds ?? [])] : []));
const bringsOnlySpells = (f: Feature) =>
  f.effects.length > 0 && f.effects.every(e => e.type === 'grant_spell' || e.target.startsWith('spell_list:'));

function withTrait(entity: Entity, trait: Feature, rules: CurrentRules, level: number): Entity {
  if (entity.takenOff?.includes(trait.id) || entity.features.some(f => f.id === trait.id)) return entity;
  return withUses(applyGrant(entity, { kind: 'feature', value: { ...trait, isActive: true } }, level), trait, rules);
}

/** The spells of the species, those of a later level too. Of its lineages only the chosen one's: once everyone was given the spells of all of them. */
function withSpeciesSpells(entity: Entity, rules: CurrentRules): Entity {
  const { race, subrace } = rules;
  if (!race) return entity;
  const lineages = ancestryChoiceOf(race, subrace)?.options ?? [];
  const chosen = lineages.find(o => o.feature && entity.features.some(f => f.id === o.feature!.id));
  let next = chosen
    ? withoutTraits(
        entity,
        lineages.flatMap(o => (o === chosen ? [] : (o.features ?? []))),
      )
    : entity;
  for (const f of [...raceTraitsLeft(race, subrace), ...(subrace?.features ?? []), ...(chosen?.features ?? [])]) {
    if (f.level || bringsOnlySpells(f)) next = withTrait(next, f, rules, f.level ?? 0);
  }
  return next;
}

function withoutTraits(entity: Entity, traits: Feature[]): Entity {
  const gone = entity.features.filter(f => traits.some(t => t.id === f.id));
  if (!gone.length) return entity;
  const features = entity.features.filter(f => !gone.includes(f));
  const kept = new Set(features.flatMap(spellsOf));
  const taught = (key: string, kind: string, id?: string) =>
    !kept.has(key) && gone.some(f => f.source.kind === kind && f.source.refId === id && spellsOf(f).includes(key));
  return {
    ...entity,
    features,
    entitlements: entity.entitlements?.filter(e => !(/_access$/.test(e.kind) && taught(e.key, e.sourceKind, e.sourceId))),
  };
}

/** The spells a subclass always has ready, the list it adds, and the choices that bring spells: what an older character was never given. */
function withSubclassSpells(entity: Entity, rules: CurrentRules): Entity {
  let next = entity;
  for (const { classId, subclassId, level, entries } of rules.subclasses) {
    const source = { kind: 'subclass' as const, id: subclassId };
    const missing = (ids: string[] = []) =>
      ids.filter(
        key =>
          !next.takenOff?.includes(key) &&
          !next.entitlements?.some(
            e => /_access$/.test(e.kind) && e.key === key && !e.choiceId && (e.sourceId === subclassId || e.sourceId === classId),
          ),
      );
    for (const entry of entries.filter(e => e.level <= level)) {
      for (const { kind, value } of entry.grants) {
        if (kind === 'known_spells') {
          const { spellIds, cantripIds } = value as KnownSpellsGrant;
          const given = { spellIds: missing(spellIds), cantripIds: missing(cantripIds) };
          if (given.spellIds.length || given.cantripIds.length)
            next = applyGrant(next, { kind, value: given }, entry.level, classId, source);
        } else if (kind === 'feature' && bringsOnlySpells(value as Feature)) next = withTrait(next, value as Feature, rules, entry.level);
      }
      for (const choice of entry.choices) {
        const bringsSpells =
          choice.kind === 'spell' ||
          (Array.isArray(choice.pool) &&
            choice.pool.some(o => spellsOf({ effects: [], ...(o.value as object) } as unknown as Feature).length));
        if (bringsSpells && !next.choices.some(c => c.definition.id === choice.id))
          next = queueChoice(next, { ...choice, forClassId: classId }, entry.level, classId, source);
      }
    }
  }
  return next;
}

/** Every class after the first gives its reduced package: what was left out of it, and the choice it never asked. */
function withSecondClasses(entity: Entity, { classes }: CurrentRules): Entity {
  return getClassLevels(entity)
    .slice(1)
    .reduce((e, { classId }) => grantSecondClass(e, classId, multiclassProficienciesFor(classes.find(c => c.id === classId))), entity);
}

/** A spell still to be picked is picked from the lists its rule names today. */
function withTodaysQuestions(entity: Entity, { choices }: CurrentRules): Entity {
  let changed = false;
  const asked = entity.choices.map(c => {
    const now = !c.resolved && c.definition.kind === 'spell' ? choices.get(c.definition.id) : undefined;
    if (!now || (now.prompt === c.definition.prompt && JSON.stringify(now.spellFilter) === JSON.stringify(c.definition.spellFilter)))
      return c;
    changed = true;
    return { ...c, definition: { ...c.definition, prompt: now.prompt, spellFilter: now.spellFilter } };
  });
  return changed ? { ...entity, choices: asked } : entity;
}
