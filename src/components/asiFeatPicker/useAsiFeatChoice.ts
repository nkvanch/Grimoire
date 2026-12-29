import { useState, useEffect } from 'react';
import { applyAsiToEntity, applyFeatToEntity, ownScores } from '../../engine/levelingAsiFeats';
import { evaluatePrerequisite } from '../../engine/featPrereq';
import { asiMode as getAsiMode } from '../../engine/houseRules';
import { usePendingSelectionStore } from '../../store/pendingSelectionStore';
import { Entity, ChoiceState, CampaignRules, Ability, SkillName, Feat } from '../../engine/types';
import type { Mode } from './asiFeatPickerModel';
import { Alert, reportFailure } from '../../utils/alert';
import { capNeeded, planCapRaise, type CapRaise } from '../../engine/capRaise';
import { useCustomRuleProfileStore } from '../../store/customRuleProfileStore';
import { useCharacterStore } from '../../store/characterStore';

/**
 * What the player has picked so far (+2 / +1+1 abilities, or a feat and its own ability/skill choices) and the steps
 * that apply it: the "get anyway" prompt for an unmet prerequisite, the feat preview, and the 'both' rule's ASI-then-feat.
 */
export function useAsiFeatChoice({
  entity,
  choice,
  rules,
  onResolved,
  featOnly,
  ruleAsiMode,
  requireBoth,
  allFeats,
  prereqById,
  effectiveStats,
  maxScore,
  setSearch,
}: {
  entity: Entity;
  choice: ChoiceState;
  rules: CampaignRules;
  /** `label`: the history entry's text when the step is not an ordinary one (an overruled cap). */
  onResolved: (updated: Entity, label?: string) => void;
  featOnly: boolean;
  ruleAsiMode: ReturnType<typeof getAsiMode>;
  requireBoth: boolean;
  allFeats: Feat[];
  prereqById: Record<string, ReturnType<typeof evaluatePrerequisite>>;
  effectiveStats: Entity['stats'];
  maxScore: number;
  setSearch: (search: string) => void;
}) {
  const profiles = useCustomRuleProfileStore(s => s.profiles);
  const saveProfile = useCustomRuleProfileStore(s => s.save);
  const characters = useCharacterStore(s => s.characters);
  const [mode, setMode] = useState<Mode>(featOnly ? 'feat' : '+2');
  const [first, setFirst] = useState<Ability | null>(null);
  const [second, setSecond] = useState<Ability | null>(null);
  const [featId, setFeatId] = useState<string | null>(null);
  // When a player selects a feat whose prerequisite isn't met, we stash it here
  // to drive the "get anyway" confirmation popup.
  const [overridePrompt, setOverridePrompt] = useState<{ featId: string; reason: string } | null>(null);
  // For feats that grant "+1 to one of N abilities (your choice)", the player's pick.
  const [featAbility, setFeatAbility] = useState<Ability | null>(null);
  // For skill-granting feats: map of pick id -> chosen skill.
  const [featSkills, setFeatSkills] = useState<Record<string, SkillName>>({});
  // 'both' mode: after the ASI is applied we stash the updated entity here and
  // switch to the feat step; the feat is then applied on top of it.
  const [bothEntity, setBothEntity] = useState<Entity | null>(null);
  // Set by commitFeat() once a feat's effects have been computed but not
  // yet resolved — drives the FeatPreviewModal. See confirmPendingFeat().
  const [pendingFeat, setPendingFeat] = useState<{ before: Entity; after: Entity; feat: Feat } | null>(null);

  // When the table rule is feat-only (but not the creation featOnly prop),
  // force the feat path on mount.
  useEffect(() => {
    if (ruleAsiMode === 'feat_only' && !featOnly) setMode('feat');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // SAVE-AND-ADD-1: returning from "+ Create new homebrew feat" — select it
  // (same as tapping its row) rather than silently applying it, so the
  // player still confirms via the normal Take/Apply flow.
  useEffect(() => {
    const newId = usePendingSelectionStore.getState().consumePending('feat_picker');
    if (newId && allFeats.some(f => f.id === newId)) {
      setMode('feat');
      setFeatId(newId);
    }
  }, [allFeats]);

  function canApply(): boolean {
    if (mode === '+2') return first !== null;
    if (mode === '+1+1') return first !== null && second !== null && first !== second;
    // Feat mode: need a feat, and if it has an ability/skill choice, those too.
    if (featId === null) return false;
    const f = allFeats.find(x => x.id === featId);
    if (f?.abilityChoice && featAbility === null) return false;
    if (f?.skillChoice && f.skillChoice.picks.some(p => !featSkills[p.id])) return false;
    return true;
  }

  // Build the feature to apply: inject the chosen ability's stat_modifier and
  // any chosen skill proficiencies/expertise so they land through the pipeline.
  function featureToApply(f: Feat): Feat['feature'] {
    const extra: Feat['feature']['effects'] = [];
    if (f.abilityChoice && featAbility) {
      // ABILITY-CAP-1: clamp to remaining headroom under the effective cap —
      // same rule applyAsiToEntity() already enforces for the plain ASI
      // path (rules.maxAbilityScore, default Infinity when uncapped). A
      // feat's fixed bonus (e.g. Resilient's +1) must not push a score past
      // a house-ruled cap above 20 either.
      const headroom = Math.max(0, maxScore - effectiveStats[featAbility]);
      const amount = Math.min(f.abilityChoice.amount, headroom);
      if (amount > 0) {
        extra.push({
          type: 'stat_modifier',
          target: featAbility,
          operation: 'add',
          value: amount,
          condition: null,
        });
      }
    }
    if (f.skillChoice) {
      for (const pick of f.skillChoice.picks) {
        const sk = featSkills[pick.id];
        if (!sk) continue;
        extra.push({
          type: 'grant_proficiency',
          target: `skill:${sk}`,
          // 'add' = proficiency, 'multiply' = expertise (per the pipeline).
          operation: pick.mode === 'expertise' ? 'multiply' : 'add',
          value: null,
          condition: null,
        });
      }
    }
    if (extra.length === 0) return f.feature;
    return { ...f.feature, effects: [...f.feature.effects, ...extra] };
  }

  function commitFeat(id: string) {
    const feat = allFeats.find(f => f.id === id);
    if (!feat) return;
    // Block commit if an ability or skill choice is required but unmade. This
    // can happen via the "take anyway" popup, which bypasses canApply — close
    // the popup and select the feat so its inline pickers show.
    const needsAbility = !!feat.abilityChoice && !featAbility;
    const needsSkill = !!feat.skillChoice && feat.skillChoice.picks.some(p => !featSkills[p.id]);
    if (needsAbility || needsSkill) {
      setOverridePrompt(null);
      setFeatId(id);
      return;
    }
    // originalEntity is the true "before" for the preview — captured ahead of
    // the Resilient-style save-proficiency mutation below, so that mutation
    // shows up as a changed row instead of being silently baked into "before".
    const originalEntity = bothEntity ?? entity;
    // Resilient-style feats: the chosen ability also grants proficiency in that
    // ability's saving throws. Saving-throw proficiency is read directly from
    // entity.proficiencies.savingThrows (no effect path), so add it here before
    // the feat's feature and ability bonus are applied.
    let baseEntity = originalEntity;
    if (feat.abilityChoice?.grantsSaveProficiency && featAbility && !baseEntity.proficiencies.savingThrows.includes(featAbility)) {
      baseEntity = {
        ...baseEntity,
        proficiencies: {
          ...baseEntity.proficiencies,
          savingThrows: [...baseEntity.proficiencies.savingThrows, featAbility],
        },
      };
    }
    const updated = applyFeatToEntity(
      baseEntity,
      choice.id,
      choice.grantedAt,
      featureToApply(feat),
      feat.id,
      rules,
      feat.pendingChoices,
      feat.resources,
    );
    setOverridePrompt(null);
    setPendingFeat({ before: originalEntity, after: updated, feat });
  }

  // Confirming the preview is the only path that actually resolves the
  // choice — commitFeat() above only computes and previews it. Cancelling
  // the preview just clears pendingFeat, leaving the picker exactly as it
  // was (feat still selected, choices still visible) rather than resetting.
  function confirmPendingFeat() {
    if (!pendingFeat) return;
    setMode('+2');
    setFirst(null);
    setSecond(null);
    setFeatId(null);
    setSearch('');
    setFeatAbility(null);
    setFeatSkills({});
    setBothEntity(null);
    onResolved(pendingFeat.after);
    setPendingFeat(null);
  }

  // Tapping a feat row: if its prerequisite is unmet, raise the "get anyway"
  // popup instead of selecting immediately. Met feats select normally.
  function onFeatTap(id: string) {
    if (featId === id) {
      setFeatId(null);
      setFeatAbility(null);
      setFeatSkills({});
      return;
    }
    setFeatAbility(null);
    setFeatSkills({});
    const res = prereqById[id];
    if (res && !res.met) {
      setOverridePrompt({ featId: id, reason: res.reason });
      return;
    }
    setFeatId(id);
  }

  function handleApply() {
    if (!canApply()) return;

    if (mode === 'feat' && featId) {
      commitFeat(featId);
      return;
    }

    const increases: Partial<Record<Ability, number>> = {};
    if (mode === '+2' && first) {
      increases[first] = 2;
    } else if (mode === '+1+1' && first && second) {
      increases[first] = (increases[first] ?? 0) + 1;
      increases[second] = (increases[second] ?? 0) + 1;
    }
    // an ability at the cap: the improvement goes past it only when the person raises the cap for this character (from then on) or
    // overrules it for this improvement (the decisions of 2026-11-25: 1, widened, and 10)
    const own = ownScores(entity); // as the engine holds the cap: what an item gives does not count
    const pastCap = (Object.keys(increases) as Ability[]).filter(ab => own[ab] + (increases[ab] ?? 0) > maxScore);
    if (pastCap.length > 0) {
      const to = capNeeded(own, increases);
      Alert.alert(
        'Past the ability cap',
        `${pastCap.map(ab => `${ab.toUpperCase()} ${own[ab] + (increases[ab] ?? 0)}`).join(', ')}: the cap at this table is ${maxScore}. Raise the cap to ${to} for this character from now on, or Overrule it for this improvement only. The history says which.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: `Raise the cap to ${to}`, onPress: () => confirmCapRaise(increases, to) },
          { text: 'Overrule', onPress: () => finishAsi(increases, true) },
        ],
      );
      return;
    }
    finishAsi(increases, false);
  }

  /** The warning first: the cap is raised and, from capped preset rules, the character moves onto rules of its own (engine/capRaise.ts). */
  function confirmCapRaise(increases: Partial<Record<Ability, number>>, to: number) {
    const plan = planCapRaise(entity, maxScore, to, profiles, characters);
    Alert.alert(plan.movesOut ? 'Raise the cap: rules of its own' : 'Raise the cap', plan.warning, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Raise the cap', onPress: () => void raiseCap(increases, plan) },
    ]);
  }

  async function raiseCap(increases: Partial<Record<Ability, number>>, plan: CapRaise) {
    try {
      await saveProfile(plan.profile);
    } catch (e) {
      reportFailure('save the rules with the higher cap')(e);
      return;
    }
    const moved = { ...entity, customRuleProfileId: plan.profile.id };
    finishAsi(increases, false, { entity: moved, rules: { ...rules, maxAbilityScore: plan.to }, label: plan.label });
  }

  function finishAsi(
    increases: Partial<Record<Ability, number>>,
    overruleCap: boolean,
    raised?: { entity: Entity; rules: CampaignRules; label: string },
  ) {
    const asiUpdated = applyAsiToEntity(raised?.entity ?? entity, choice.id, increases, raised?.rules ?? rules, overruleCap);
    if (asiUpdated === entity) {
      // refused (engine/levelingAsiFeats.ts): the choice stays open
      Alert.alert('Nothing raised', 'None of these abilities can go higher at this table, so nothing was taken. Choose others, or a feat.');
      return;
    }

    if (requireBoth) {
      // ASI done — now require a feat. Stash the ASI-applied entity and move to
      // the feat step; commitFeat applies the feat on top before resolving.
      setBothEntity(asiUpdated);
      setMode('feat');
      setFirst(null);
      setSecond(null);
      return;
    }

    setMode('+2');
    setFirst(null);
    setSecond(null);
    setFeatId(null);
    setSearch('');
    onResolved(asiUpdated, raised?.label ?? (overruleCap ? 'Ability scores raised past the cap (overruled)' : undefined));
  }

  return {
    mode,
    setMode,
    first,
    setFirst,
    second,
    setSecond,
    featId,
    setFeatId,
    overridePrompt,
    setOverridePrompt,
    featAbility,
    setFeatAbility,
    featSkills,
    setFeatSkills,
    bothEntity,
    pendingFeat,
    setPendingFeat,
    canApply,
    commitFeat,
    confirmPendingFeat,
    onFeatTap,
    handleApply,
  };
}
