// src/engine/multiclass.ts
// Central helpers for reading/writing Identity.classes. Every multiclass-aware
// call site should go through these rather than touching identity.classId/
// identity.classes directly, so the legacy single-class fallback logic (for
// characters saved before this field existed, and for monster/companion/npc
// entities that never populate it) lives in exactly one place.
import { Entity, ClassLevelEntry, CharClass, asClassId, asSubclassId, EntitlementRecord, SkillName } from './types';
import { WILD_SHAPE_2014, WILD_SHAPE_2014_ID, WILD_SHAPE_2014_LEGACY_IDS } from '../content/beastforms/wildShape2014';

export function getClassLevels(entity: Entity): ClassLevelEntry[] {
  if (entity.identity.classes && entity.identity.classes.length > 0) {
    return entity.identity.classes;
  }
  if (!entity.identity.classId) return [];
  // identity.classId/subclassId are deliberately unbranded (see their doc
  // comment in types.ts — reused as a companion-template id for
  // monster/companion entities), so a cast is needed here to bridge into
  // the branded ClassLevelEntry shape. No behavior change: this mirrors
  // exactly what was already stored, cast, not converted.
  return [{
    classId:    asClassId(entity.identity.classId),
    subclassId: entity.identity.subclassId ? asSubclassId(entity.identity.subclassId) : null,
    level:      entity.identity.level,
  }];
}

export function isMulticlassed(entity: Entity): boolean {
  return getClassLevels(entity).length > 1;
}

export function getClassEntry(entity: Entity, classId: string): ClassLevelEntry | null {
  return getClassLevels(entity).find(c => c.classId === classId) ?? null;
}

export function hasClassId(entity: Entity, classId: string): boolean {
  return getClassLevels(entity).some(c => c.classId === classId);
}

/** The level something a class or subclass gives is measured by: that class's own. Anything else goes by the character's level. */
export function sourceLevel(entity: Entity, source: { kind?: string; refId?: string } | undefined): number {
  const entry = source?.kind === 'class' && source.refId ? getClassEntry(entity, source.refId)
    : source?.kind === 'subclass' ? getClassLevels(entity).find(c => c.subclassId === source.refId)
    : undefined;
  return entry?.level ?? entity.identity.level;
}

export function totalLevelOf(classes: ClassLevelEntry[]): number {
  return classes.reduce((sum, c) => sum + c.level, 0);
}

/**
 * Re-derives identity.classId/subclassId/level from identity.classes after
 * any mutation to the array — classId/subclassId mirror classes[0] (the
 * primary class), level becomes the sum across all classes. Call this at
 * the end of every multiclass-aware mutation so every pre-existing reader
 * of the three legacy scalar fields (list screens, exports, rest.ts's non-
 * Warlock paths, etc.) keeps showing correct data without being rewritten.
 * No-op (returns entity unchanged) when identity.classes is absent, so
 * single-class code paths that never touch classes[] are unaffected.
 */
export function syncLegacyIdentity(entity: Entity): Entity {
  const classes = entity.identity.classes;
  if (!classes || classes.length === 0) return entity;
  const primary = classes[0];
  return {
    ...entity,
    identity: {
      ...entity.identity,
      classId:    primary.classId,
      subclassId: primary.subclassId,
      level:      totalLevelOf(classes),
    },
  };
}

/**
 * "Fighter 5" for a single-classed character, "Fighter 3 / Wizard 2" for a
 * multiclassed one. `resolveName` looks up a class's display name (official
 * + homebrew classes usually live in different arrays/stores, so the caller
 * supplies the lookup rather than this module importing every content
 * source).
 */
export function formatClassLabel(
  entity: Entity,
  resolveName: (classId: string) => string,
): string {
  const classes = getClassLevels(entity);
  if (classes.length <= 1) {
    const c = classes[0];
    return c ? `${resolveName(c.classId)} ${c.level}` : '';
  }
  return classes.map(c => `${resolveName(c.classId)} ${c.level}`).join(' / ');
}

/**
 * PHB "Multiclassing Proficiencies" table — what a class grants when taken
 * as a SECOND-OR-LATER class, looked up off the class's own
 * multiclassProficiencies field. Returns null (grant nothing) when absent,
 * per that field's documented conservative-default semantics.
 */
export function multiclassProficienciesFor(cls: CharClass | null | undefined) {
  return cls?.multiclassProficiencies ?? null;
}

/**
 * Migrates a just-loaded Entity to the current shape. Idempotent — safe to
 * call on an already-migrated entity. Currently handles: synthesizing
 * identity.classes for character-kind entities that predate multiclassing.
 * Call this in every entityRepo.ts read path (loadEntity, loadAllEntities),
 * never in saveEntity — every load path migrates on the way in, so by the
 * time an entity is saved it's already in the current shape.
 */
export function migrateEntity(raw: Entity): Entity {
  if (raw.kind !== 'character') return raw;
  let entity = raw;
  if (!(entity.identity.classes && entity.identity.classes.length > 0) && entity.identity.classId) {
    entity = {
      ...entity,
      identity: {
        ...entity.identity,
        classes: [{
          classId:    asClassId(entity.identity.classId),
          subclassId: entity.identity.subclassId ? asSubclassId(entity.identity.subclassId) : null,
          level:      entity.identity.level,
        }],
      },
    };
  }
  return migrateWildShape(migrateEntitlements(entity));
}

/**
 * A 2014 Druid saved before Wild Shape became one picker feature has three single-form features (Wolf, Giant Spider, Brown Bear).
 * They are replaced by the picker, which offers those forms and every other the level allows; nothing else on the character changes.
 */
function migrateWildShape(entity: Entity): Entity {
  if (!entity.features.some(f => WILD_SHAPE_2014_LEGACY_IDS.includes(f.id))) return entity;
  const features = entity.features.filter(f => !WILD_SHAPE_2014_LEGACY_IDS.includes(f.id));
  if (!features.some(f => f.id === WILD_SHAPE_2014_ID)) features.push({ ...WILD_SHAPE_2014, isActive: true });
  return { ...entity, features };
}

/**
 * Closure pass 2 (source ownership, section 11 — migration/backward
 * compatibility): seeds Entity.entitlements exactly once for an entity that
 * predates the field, from whatever flat proficiencies/skills it already
 * has — every value is tagged sourceKind:'manual', deliberately
 * conservative per the spec ("classify truly untraceable historical
 * entitlements as legacy/manual rather than deleting them"). A value that's
 * ACTUALLY currently granted by an active race/subclass/feat effect gets a
 * redundant manual entitlement too — harmless (recompute unions effect-
 * derived and entitlement-derived sets, so double-tagging changes nothing
 * today), and is what makes this migration safe: removing that effect's
 * source later still won't silently drop a proficiency this character had
 * before entitlements existed. Runs once — a later call is a no-op because
 * `entitlements` is already an array (even an empty one counts as
 * "migrated", so a fresh character with genuinely zero proficiencies isn't
 * re-scanned every load).
 */
function migrateEntitlements(entity: Entity): Entity {
  if (entity.entitlements) return entity;
  const records: EntitlementRecord[] = [
    ...entity.proficiencies.armor.map(key     => ({ kind: 'armor_proficiency'  as const, key, sourceKind: 'manual' as const })),
    ...entity.proficiencies.weapons.map(key   => ({ kind: 'weapon_proficiency' as const, key, sourceKind: 'manual' as const })),
    ...entity.proficiencies.tools.map(key     => ({ kind: 'tool_proficiency'   as const, key, sourceKind: 'manual' as const })),
    ...entity.proficiencies.languages.map(key => ({ kind: 'language'          as const, key, sourceKind: 'manual' as const })),
  ];
  for (const [skillName, entry] of Object.entries(entity.skills.skills) as [SkillName, { trained: boolean; expertise: boolean }][]) {
    if (entry.trained)   records.push({ kind: 'skill_proficiency', key: skillName, sourceKind: 'manual' });
    if (entry.expertise) records.push({ kind: 'skill_expertise',   key: skillName, sourceKind: 'manual' });
  }
  // Closure pass 3 (item 2): same conservative seeding for spell/cantrip
  // access — a pre-existing known spell/cantrip becomes a permanent
  // sourceKind:'manual' entitlement, so removing some unrelated source
  // later can never silently drop it, and a NEWLY applied source-owned
  // grant of the SAME spell afterward still correctly overlaps/removes
  // independently (see grantEntitlement's dedupe-by-full-record-identity).
  if (entity.spellcasting) {
    for (const key of entity.spellcasting.known)    records.push({ kind: 'spell_access',   key, sourceKind: 'manual' });
    for (const key of entity.spellcasting.cantrips) records.push({ kind: 'cantrip_access', key, sourceKind: 'manual' });
  }
  return { ...entity, entitlements: records };
}
