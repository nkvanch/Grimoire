import { toolsOf } from './derivedStats';
import { revokeEntitlementsFromChoice, revokeResourceSource } from './entitlements';
import { backgroundLanguages, spokenLanguageIds } from '../content/spokenLanguages';
import { languageName, toolById, toolKey } from '../content/vocabulary';
import { queueChoice, applyGrant, grantLanguages } from './levelingGrants';
import { flexibleAsiFeature } from './flexibleAsi';
import { recomputeDerived } from './pipeline';
import { Background, Ability, Entity, CampaignRules, SkillName, Feat, BACKGROUND_CHOICE_PREFIX, ChoiceDefinition, Feature } from './types';

/**
 * Swaps a character's background live, mid-session — a straight-line port
 * of app/creation/background.tsx's own selectBackground(), so a change
 * made in play behaves identically to picking a background at creation.
 *
 * Skill retrain differs from BOTH existing implementations on purpose:
 * background.tsx's own BG_SKILL_MAP-based untrain has a real, confirmed bug
 * (untrains by a hardcoded 13-official-background table with no check for
 * whether some OTHER active feature also grants the same skill) — fixed
 * here by computing the untrain candidate set from the OLD background's own
 * feature effects, minus any skill still granted by a currently-active
 * NON-background feature's own grant_proficiency effect.
 *
 * That computed set has one structural blind spot no amount of feature-
 * scanning can close: a class-driven skill CHOICE sets
 * entity.skills.skills[X].trained = true directly via resolveChoice, with
 * NO backing Effect at all (see class-detail.tsx's own comment on this) —
 * so if a class choice happens to have trained the same skill the old
 * background's features also grant, this scan has no way to see that and
 * will (correctly by its own logic, wrongly in outcome) suggest untraining
 * it. Deliberately NOT applied silently: `skillRetrainOverrides` lets the
 * caller (a UI-level editable checklist) correct the one case this can't
 * see, defaulting to the computed suggestion for everything else.
 */
export function swapBackground(
  entityBefore: Entity,
  newBackground: Background,
  rules: CampaignRules,
  flexAsiPicks?: Ability[],
  skillRetrainOverrides?: Partial<Record<SkillName, boolean>>,
  /** The Feat named by newBackground.originFeat, resolved by the caller (the engine has no content store). */
  originFeat?: Feat,
): Entity {
  // An earlier Origin feat's spells are sourced to the feat, not the background: take them back out first.
  const entity = revokeBackgroundOriginFeat(entityBefore);
  const oldBgFeatures = entity.features.filter(f => f.source.kind === 'background');
  const otherFeatures = entity.features.filter(f => f.source.kind !== 'background');

  const oldBgSkills = new Set<SkillName>();
  for (const f of oldBgFeatures) {
    for (const e of f.effects) {
      if (e.type === 'grant_proficiency' && e.operation === 'add' && e.target.startsWith('skill:')) {
        oldBgSkills.add(e.target.slice(6) as SkillName);
      }
    }
  }

  const candidateUntrain = new Set<SkillName>();
  for (const skill of oldBgSkills) {
    const grantedElsewhere = otherFeatures.some(f =>
      f.effects.some(e => e.type === 'grant_proficiency' && e.operation === 'add' && e.target === `skill:${skill}`)
    );
    if (!grantedElsewhere) candidateUntrain.add(skill);
  }

  let updatedSkills = { ...entity.skills.skills };
  const untrain = (skill: SkillName) => {
    if (updatedSkills[skill]) {
      updatedSkills = { ...updatedSkills, [skill]: { ...updatedSkills[skill], trained: false, expertise: false } };
    }
  };
  for (const skill of candidateUntrain) {
    if (skillRetrainOverrides?.[skill] === true) continue; // human overrode: keep trained
    untrain(skill);
  }
  // A checklist row can also force-untrain a skill the scan didn't flag
  // (skillRetrainOverrides[skill] === false for a skill outside
  // candidateUntrain) — the UI offers every old-background skill as a row
  // regardless of the computed default, so honor an explicit false too.
  for (const [skill, keep] of Object.entries(skillRetrainOverrides ?? {}) as [SkillName, boolean][]) {
    if (keep === false && !candidateUntrain.has(skill)) untrain(skill);
  }

  // the picks still waiting go with the old background; the answered ones stay as history, what they gave is taken back
  let updated: Entity = revokeResourceSource({
    ...entity,
    identity: { ...entity.identity, backgroundId: newBackground.id },
    features: otherFeatures,
    skills: { skills: updatedSkills },
    choices: entity.choices.filter(c => c.resolved || !c.definition.id.startsWith(BACKGROUND_CHOICE_PREFIX)),
  }, 'background', entity.identity.backgroundId);

  updated = grantBackground(updated, newBackground, originFeat);

  if (newBackground.flexibleAsi && flexAsiPicks?.length) {
    const raised = flexibleAsiFeature(updated, { kind: 'background', refId: newBackground.id }, newBackground.flexibleAsi, flexAsiPicks, rules);
    updated = applyGrant(updated, { kind: 'feature', value: raised }, 0);
  }

  // Generalized skill-training pass, same as background.tsx's own creation-
  // time logic — walks the NEW background's own features for
  // grant_proficiency skill effects and marks them trained. Works for
  // homebrew backgrounds with no BG_DETAIL-equivalent table (this primitive
  // has no such table dependency at all, unlike background.tsx's creation
  // screen, which also has a hardcoded-table fast path this port omits as
  // redundant — the generalized pass alone already covers every background,
  // official or homebrew, per background.tsx's own comment on it).
  for (const feature of newBackground.features) {
    for (const effect of feature.effects) {
      if (effect.type === 'grant_proficiency' && effect.operation === 'add' && effect.target.startsWith('skill:')) {
        const key = effect.target.slice(6) as SkillName;
        if (updated.skills.skills[key]) {
          updated = {
            ...updated,
            skills: { skills: { ...updated.skills.skills, [key]: { ...updated.skills.skills[key], trained: true } } },
          };
        }
      }
    }
  }

  let recomputed = recomputeDerived(updated, rules);
  let finalSkills = recomputed.skills.skills;
  const forceUntrain = new Set<SkillName>([
    ...[...candidateUntrain].filter(skill => skillRetrainOverrides?.[skill] !== true),
    ...(Object.entries(skillRetrainOverrides ?? {}) as [SkillName, boolean][])
      .filter(([, keep]) => keep === false).map(([skill]) => skill),
  ]);
  for (const skill of forceUntrain) {
    if (finalSkills[skill]?.trained || finalSkills[skill]?.expertise) {
      finalSkills = { ...finalSkills, [skill]: { ...finalSkills[skill], trained: false, expertise: false } };
    }
  }
  if (finalSkills !== recomputed.skills.skills) recomputed = { ...recomputed, skills: { skills: finalSkills } };
  return recomputed;
}

/** Everything a background gives or asks for, but for its ability scores and the skills it trains: the creation screen and the live swap
 *  both call this one. The character's earlier background is already gone. */
export function grantBackground(entity: Entity, bg: Background, originFeat?: Feat): Entity {
  const source = { kind: 'background' as const, id: bg.id };
  let updated = entity;
  for (const choice of bg.pendingChoices ?? []) {
    const answered = updated.choices.find(c => c.resolved && c.definition.id === choice.id);
    if (answered && choice.kind === 'equipment') continue; // the kit was handed out when they had this background before
    if (answered) updated = { ...updated, choices: updated.choices.filter(c => c !== answered) };
    updated = queueChoice(updated, choice, 0, undefined, source);
  }
  for (const feature of bg.features) updated = applyGrant(updated, { kind: 'feature', value: { ...feature, isActive: true } }, 0);
  updated = grantLanguages(updated, backgroundLanguages(bg), source);
  if (bg.originFeat) updated = applyBackgroundOriginFeat(updated, bg, originFeat);
  return offerToolsInstead(updated);
}

// ── A tool of the background the character already has ───────────────────────────────────────────────────────────────────

const TOOL_INSTEAD = `${BACKGROUND_CHOICE_PREFIX}tool_instead_`;
const isOfBackground = (f: Feature) => f.source.kind === 'background';
const toolsIn = (features: readonly Feature[]) => features.flatMap(f => f.effects.flatMap(toolsOf));

/**
 * The 2014 rules let a character who gets the same tool from two sources choose another one instead. Asks for it when the background gives a
 * tool the character has from elsewhere, whichever came first, and takes the question and its answer back once the tool is had only once.
 * A tool added by hand does not count: it may stand for the background's own.
 * shortcut: asked when the background or a class is taken; a subclass that gives the tool later does not ask, add it when someone needs it.
 */
export function offerToolsInstead(entity: Entity): Entity {
  const elsewhere = new Set([
    ...toolsIn(entity.features.filter(f => !isOfBackground(f))),
    ...(entity.entitlements ?? []).filter(e => e.kind === 'tool_proficiency' && e.sourceKind !== 'manual').map(e => toolKey(e.key)),
  ]);
  const twice = entity.rulesetId === 'dnd5e-2024' ? [] : toolsIn(entity.features.filter(isOfBackground)).filter(t => elsewhere.has(t));
  const asked = entity.choices.filter(c => c.definition.id.startsWith(TOOL_INSTEAD));
  const over = asked.filter(c => !twice.includes(c.definition.id.slice(TOOL_INSTEAD.length)));
  const missing = twice.filter(t => !asked.some(c => c.definition.id === TOOL_INSTEAD + t));

  let updated = entity;
  if (over.length > 0) {
    for (const c of over) updated = revokeEntitlementsFromChoice(updated, c.id);
    updated = { ...updated, choices: updated.choices.filter(c => !over.some(o => o.id === c.id)) };
  }
  for (const tool of missing) {
    updated = queueChoice(updated, {
      id: TOOL_INSTEAD + tool, kind: 'tool', count: 1, pool: 'all', grants: [], required: true, resolved: false,
      prompt: `Your background gives ${toolById(tool)?.name ?? tool}, which you already have. Choose another tool instead.`,
    }, 0, undefined, { kind: 'background', id: entity.identity.backgroundId });
  }
  return updated;
}

// ── What a background gives now and did not when the character was made ─────────────────────────────────────────────────

const declinedId = (bgId: string) => `${BACKGROUND_CHOICE_PREFIX}declined_${bgId}`;

/** The background's tool and language picks this character was never asked for, and its features that give a tool the character's copy does not. */
function missesOf(entity: Entity, bg: Background) {
  const none = { features: [] as Feature[], picks: [] as ChoiceDefinition[], languages: [] as string[] };
  if (entity.identity.backgroundId !== bg.id || entity.choices.some(c => c.definition.id === declinedId(bg.id))) return none;
  const has = toolsIn(entity.features.filter(isOfBackground));
  const byHand = (entity.entitlements ?? []).filter(e => e.kind === 'tool_proficiency' && e.sourceKind === 'manual').map(e => toolKey(e.key));
  return {
    features: bg.features.filter(f => toolsIn([f]).some(t => !has.includes(t) && !byHand.includes(t))),
    picks: (bg.pendingChoices ?? []).filter(p => (p.kind === 'tool' || p.kind === 'language') && !entity.choices.some(c => c.definition.id === p.id)),
    languages: spokenLanguageIds(backgroundLanguages(bg)).filter(id => !entity.proficiencies.languages.includes(id)),
  };
}

/** In words, one line each; empty when the character has it all, or said "No, thanks". */
export function backgroundMisses(entity: Entity, bg: Background): string[] {
  const { features, picks, languages } = missesOf(entity, bg);
  const has = toolsIn(entity.features.filter(isOfBackground));
  return [
    ...toolsIn(features).filter(t => !has.includes(t)).map(t => toolById(t)?.name ?? t),
    ...languages.map(languageName),
    ...picks.map(p => p.prompt),
  ];
}

export function giveBackgroundMisses(entity: Entity, bg: Background, rules: CampaignRules): Entity {
  const { features, picks, languages } = missesOf(entity, bg);
  const source = { kind: 'background' as const, id: bg.id };
  let updated: Entity = { ...entity, features: entity.features.filter(f => !features.some(n => n.id === f.id)) };
  for (const feature of features) updated = applyGrant(updated, { kind: 'feature', value: { ...feature, isActive: true } }, 0);
  for (const pick of picks) updated = queueChoice(updated, pick, 0, undefined, source);
  if (languages.length > 0) updated = applyGrant(updated, { kind: 'proficiency', value: { languages } }, 0, undefined, source);
  return recomputeDerived(offerToolsInstead(updated), rules);
}

/** "No, thanks": kept as an answered question of the background, so it goes with it. */
export function declineBackgroundMisses(entity: Entity, bg: Background): Entity {
  const asked = queueChoice(entity, {
    id: declinedId(bg.id), kind: 'custom', count: 0, pool: [], grants: [], required: false, resolved: true, prompt: `What ${bg.name} also gives`,
  }, 0, undefined, { kind: 'background', id: bg.id });
  return { ...asked, choices: asked.choices.map(c => c.definition.id === declinedId(bg.id) ? { ...c, resolved: true } : c) };
}

// ── Origin feats (2024 backgrounds) ──────────────────────────────────────────
// must GRANT that feat, not merely mention it. Everything the feat brings (its feature, its limited-use
// pools, the picks it asks the player for) is granted with the BACKGROUND as its source, so the existing
// background-change paths — which already strip every background-sourced feature, unresolved choice and
// resource — take the feat back out too. No second removal mechanism.

/** The id of the generated feature that stands for the granted Origin feat on the sheet. The feat id is part
 *  of it so a later change of background can tell which feat to take back out. */
export const originFeatFeatureId = (bgId: string, featId: string) => `${bgId}_origin_${featId}`;

export function applyBackgroundOriginFeat(entity: Entity, bg: Pick<Background, 'id'>, feat: Feat | undefined): Entity {
  if (!feat) return entity;
  const feature: Feature = {
    ...feat.feature,
    id: originFeatFeatureId(bg.id, feat.id),
    name: `${feat.name} (Origin Feat)`,
    source: { kind: 'background', refId: bg.id },
    level: null,
  };
  const source = { kind: 'background' as const, id: bg.id };
  let updated = applyGrant(entity, { kind: 'feature', value: { ...feature, isActive: true } }, 0);
  for (const r of feat.resources ?? []) updated = applyGrant(updated, { kind: 'resource', value: r }, 0, undefined, source);
  for (const choice of feat.pendingChoices ?? []) {
    // The background prefix makes a still-unresolved pick get swept if the background changes again.
    updated = queueChoice(updated, { ...choice, id: `${BACKGROUND_CHOICE_PREFIX}origin_${feat.id}_${choice.id}` }, 0, undefined, source);
  }
  return updated;
}

/**
 * Takes back what an earlier background's Origin feat granted beyond its own feature: spells the feat's
 * picks gave (their entitlements are sourced to the feat id) — the background-sourced pools, features and
 * unresolved picks are already removed by the ordinary background-change path.
 */
export function revokeBackgroundOriginFeat(entity: Entity): Entity {
  let updated = entity;
  for (const f of entity.features) {
    const m = f.source.kind === 'background' ? /_origin_(.+)$/.exec(f.id) : null;
    if (m) updated = revokeResourceSource(updated, 'background', m[1]);
  }
  return updated;
}
