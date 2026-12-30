// src/components/sheet/featureGrantRows.ts
// Shared before/after row-builder: a feature granted or removed, an item put on
// or taken off (EquipmentPreviewModal), a background changed. Extends FeatPreviewModal.tsx's buildFeatSummaryRows pattern
// (same ability/derived-stat diffing) with a resource-added/removed diff — a
// feat's ability-score bonus never grants its own resource, but a manually
// added/removed feature can (see traitCompiler.ts's buildTraitFeature,
// limited-use trait branch) — and makes the skill/save diff symmetric
// (gained OR lost), since losing a proficiency is a real, expected direction
// for removal, unlike feat-taking.
import { Entity, Ability, SkillName, DerivedStats, DERIVED_NUMERIC_KEYS } from '../../engine/types';
import { applyStatModifiers, collectAllEffects, proficientSaves } from '../../engine/pipeline';
import { diffEffectSets } from '../../engine/effectDiff';
import { DERIVED_LABELS } from './derivedStatLabels';
import { signed } from '../../content/monsters/toolBlock';
import { skillName } from '../../content/vocabulary';

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export type Row = { label: string; note?: string };

/** Bonuses to a saving throw itself; what only follows its ability score or a proficiency is said by those. */
export function saveBonusRows(before: Entity, after: Entity): Row[] {
  const was = applyStatModifiers(before.stats, collectAllEffects(before)), is = applyStatModifiers(after.stats, collectAllEffects(after));
  return ABILITIES.filter(ab => was[ab] === is[ab] && proficientSaves(before).includes(ab) === proficientSaves(after).includes(ab))
    .filter(ab => before.derived.savingThrows[ab] !== after.derived.savingThrows[ab])
    .map(ab => ({ label: `${ab.toUpperCase()} save: ${signed(before.derived.savingThrows[ab])} → ${signed(after.derived.savingThrows[ab])}` }));
}

export function buildFeatureGrantRows(before: Entity, after: Entity): Row[] {
  const rows: Row[] = [];

  const beforeEff = applyStatModifiers(before.stats, collectAllEffects(before));
  const afterEff  = applyStatModifiers(after.stats,  collectAllEffects(after));
  for (const ab of ABILITIES) {
    if (beforeEff[ab] !== afterEff[ab]) {
      rows.push({ label: `${ab.toUpperCase()}: ${beforeEff[ab]} → ${afterEff[ab]}` });
    }
  }

  for (const key of DERIVED_NUMERIC_KEYS) {
    const k = key as keyof DerivedStats;
    const label = DERIVED_LABELS[k];
    if (!label) continue;
    const b = before.derived[k];
    const a = after.derived[k];
    if (b !== a) rows.push({ label: `${label}: ${b ?? '—'} → ${a ?? '—'}` });
  }

  for (const skill of Object.keys(after.skills.skills) as SkillName[]) {
    // a pack's skill gets its entry only when gained (decision 5): before it, untrained
    const b = before.skills.skills[skill] ?? { trained: false, expertise: false };
    const a = after.skills.skills[skill];
    if (b.trained !== a.trained) {
      rows.push({ label: `${skillName(skill)}: ${a.trained ? 'proficient' : 'no longer proficient'}` });
    } else if (b.expertise !== a.expertise) {
      rows.push({ label: `${skillName(skill)}: ${a.expertise ? 'expertise' : 'no longer expertise'}` });
    }
  }

  const savesBefore = proficientSaves(before), savesAfter = proficientSaves(after);
  for (const ab of ABILITIES) {
    const b = savesBefore.includes(ab);
    const a = savesAfter.includes(ab);
    if (b !== a) {
      rows.push({ label: `${ab.toUpperCase()} saving throws: ${a ? 'proficient' : 'no longer proficient'}` });
    }
  }
  rows.push(...saveBonusRows(before, after));

  if (before.resources.hp.maximum !== after.resources.hp.maximum) {
    rows.push({ label: `Max HP: ${before.resources.hp.maximum} → ${after.resources.hp.maximum}` });
  }

  // Resistances, immunities, senses, movement, advantage, gear/language proficiencies — gained or lost.
  const effectDiff = diffEffectSets(before, after);
  for (const label of effectDiff.gained) rows.push({ label });
  for (const label of effectDiff.lost) rows.push({ label: `No longer: ${label}` });

  const beforeRes = new Map(before.resources.custom.map(r => [r.id, r]));
  const afterRes  = new Map(after.resources.custom.map(r => [r.id, r]));
  for (const [id, r] of afterRes) {
    if (!beforeRes.has(id)) rows.push({ label: `New resource: ${r.name} (${r.maximum})` });
  }
  for (const [id, r] of beforeRes) {
    if (!afterRes.has(id)) rows.push({ label: `Resource removed: ${r.name}` });
  }

  return rows;
}
