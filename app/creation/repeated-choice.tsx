// app/creation/repeated-choice.tsx
// CHOICE-EXPANSION-1: shared creation-flow screen for Expertise/Tool/Language
// choices — one file instead of three near-identical screens, parametrized
// by `?kind=`. Mirrors level-up.tsx's own REPEATED-CHOICE-1 pattern exactly:
// stays on-screen resolving one choice of this kind at a time until none
// remain, THEN returns to the hub — never bounces back to the hub between
// individual choices within the same kind.
//
// Every kind shares two behaviors on top of the above:
//   1. The completion count is capped at however many distinct options are
//      actually eligible right now (effectiveRequiredCount, leveling.ts),
//      so a choice asking for more than exist can still complete instead of
//      permanently blocking creation.
//   2. Once every choice of the kind is resolved, the screen stays reachable
//      (from the hub's "Current Progress" list, which lets you tap ANY
//      section regardless of done-state) as an EDIT view of the picks,
//      rather than bouncing back to the hub. With more than one such choice,
//      a row of buttons names each by its picks.
import { useEffect, useRef, useState } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useCharacterStore } from '../../src/store/characterStore';
import { applyExpertiseChoiceToEntity, applyToolChoiceToEntity, applyLanguageChoiceToEntity, effectiveRequiredCount, withExpertiseChoiceGrantStripped, withProficiencyChoiceGrantStripped } from '../../src/engine/levelingProficiencyChoices';
import { eligibleExpertiseOptions, eligibleToolOptions, eligibleLanguageOptions } from '../../src/engine/choiceEligibility';
import { languageGroupLabels, languageGroups, toolGroupLabels, toolGroups } from '../../src/content/vocabulary';
import { pickNames } from '../../src/content/creationPicks';
import { RepeatedChoicePicker, RepeatedChoiceOption } from '../../src/components/RepeatedChoicePicker';
import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from '../../src/components/AccessibleControls';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { Alert } from '../../src/utils/alert';

type Kind = 'expertise' | 'tool' | 'language';

const KIND_CONFIG: Record<Kind, {
  heading: string;
  searchable?: boolean;
  groupLabels?: Record<string, string>;
  groupOrder?: string[];
  eligible: typeof eligibleExpertiseOptions;
  emptyMessage: string;
  commitLabel: (n: number) => string;
  apply: typeof applyExpertiseChoiceToEntity;
}> = {
  expertise: {
    heading: 'Choose Expertise', searchable: false,
    eligible: eligibleExpertiseOptions,
    emptyMessage: 'No eligible skills right now — Expertise requires existing proficiency. Resolve any pending skill-proficiency choices first.',
    commitLabel: n => `Grant Expertise in ${n} Skill${n !== 1 ? 's' : ''} →`,
    apply: applyExpertiseChoiceToEntity,
  },
  tool: {
    heading: 'Choose Tool Proficiency',
    // read when shown: the books' groups and the packs' (decision 5)
    get groupLabels() { return toolGroupLabels(); },
    get groupOrder() { return toolGroups(); },
    eligible: eligibleToolOptions,
    emptyMessage: "No eligible tools right now — you may already be proficient with everything in this choice's pool.",
    commitLabel: n => `Grant Proficiency in ${n} Tool${n !== 1 ? 's' : ''} →`,
    apply: applyToolChoiceToEntity,
  },
  language: {
    heading: 'Choose Languages',
    get groupLabels() { return languageGroupLabels(); },
    get groupOrder() { return languageGroups(); },
    eligible: eligibleLanguageOptions,
    emptyMessage: "No eligible languages right now — you may already know everything in this choice's pool.",
    commitLabel: n => `Learn ${n} Language${n !== 1 ? 's' : ''} →`,
    apply: applyLanguageChoiceToEntity,
  },
};

/**
 * `legalOptions` (computed against the
 * grant-stripped entity — see withExpertiseChoiceGrantStripped, leveling.ts)
 * already correctly excludes a selection that's stale for a REAL reason
 * (e.g. an earlier proficiency choice changed since, so the skill isn't
 * trained at all anymore). This merges the choice's CURRENT selections back
 * in ONLY for display/repair purposes — so the user can see and deselect a
 * now-invalid pick — never as a legality signal. The caller must keep
 * `legalOptions` (not this merged result) as the source of truth for
 * effectiveRequired/completion — see requiredCount's own comment below.
 * Harmless no-op for a not-yet-resolved choice (selections is empty).
 */
function mergeStaleSelections(legalOptions: RepeatedChoiceOption[], selections: string[], names: string[]): RepeatedChoiceOption[] {
  const known = new Set(legalOptions.map(o => o.id));
  const stale = selections.map((id, i) => ({ id, label: names[i], sublabel: 'No longer eligible' })).filter(o => !known.has(o.id));
  return stale.length === 0 ? legalOptions : [...legalOptions, ...stale];
}

export default function RepeatedChoiceScreen() {
  const router   = useRouter();
  const { kind: kindParam } = useLocalSearchParams<{ kind: string }>();
  const kind: Kind = (kindParam === 'tool' || kindParam === 'language') ? kindParam : 'expertise';
  const config = KIND_CONFIG[kind];
  const isExpertise = kind === 'expertise';

  const draft    = useCharacterStore(s => s.draft);
  const setDraft = useCharacterStore(s => s.setDraft);
  const rules    = useCharacterStore(s => s.rules);
  const [error, setError] = useState<string | null>(null);

  const allOfKind = draft?.choices.filter(c => c.definition.kind === kind) ?? [];
  const pending    = allOfKind.filter(c => !c.resolved);
  // Once nothing of this kind is pending, the choices stay reachable for editing: the one tapped, else the last.
  const [editId, setEditId] = useState<string | null>(null);
  const editableResolved = pending.length === 0 && allOfKind.length > 0
    ? allOfKind.find(c => c.id === editId) ?? allOfKind[allOfKind.length - 1]
    : null;
  const choice = pending[0] ?? editableResolved ?? null;

  // Distinguishes "this choice JUST became fully resolved during this visit"
  // (auto-advance to the hub, exactly like before this closure) from "I
  // navigated here directly while it was ALREADY resolved" (a deliberate
  // reopen from the hub's Current Progress list — stay and show the edit
  // view). Captured once, on the first render this screen has a real draft,
  // and never recomputed afterward.
  const arrivedAlreadyResolvedRef = useRef<boolean | null>(null);
  if (arrivedAlreadyResolvedRef.current === null && draft) {
    arrivedAlreadyResolvedRef.current = editableResolved !== null;
  }
  const isEditReentry = arrivedAlreadyResolvedRef.current === true;

  useEffect(() => {
    if (!draft) router.replace('/creation/name');
    // Auto-advance to the hub once nothing of this kind is pending anymore
    // — UNLESS this visit is a deliberate reopen of already-resolved
    // choices (isEditReentry), in which case the screen stays put
    // showing the edit view instead of bouncing straight back.
    else if (pending.length === 0 && !isEditReentry) router.dismissTo('/creation/hub');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id, pending.length, isEditReentry]);

  if (!draft || !choice) return null;

  // Eligibility is computed against the GRANT-STRIPPED entity — the exact
  // same input each kind's own apply function will validate against — never
  // the raw, un-stripped draft. This is what makes `legalOptions` an
  // accurate answer to "what could this choice legally select right now",
  // including correctly EXCLUDING a selection that's stale for a reason
  // other than "this choice's own grant is in the way" (e.g. an earlier
  // proficiency choice changed since — see withExpertiseChoiceGrantStripped/
  // withProficiencyChoiceGrantStripped's own doc comments, leveling.ts). A
  // no-op for a not-yet-resolved choice regardless of kind, so this is
  // safe to call unconditionally.
  const strippedDraft = isExpertise
    ? withExpertiseChoiceGrantStripped(draft, choice.id, rules)
    : withProficiencyChoiceGrantStripped(draft, choice.id, rules);
  const legalOptions: RepeatedChoiceOption[] = config.eligible(strippedDraft, choice.definition.pool);
  // `displayOptions` additionally includes the choice's CURRENT selections
  // purely so a genuinely-stale pick stays visible/removable — see
  // mergeStaleSelections' own doc comment. NEVER used for legality/count —
  // that's `legalOptions` alone, below.
  const displayOptions = choice.resolved
    ? mergeStaleSelections(legalOptions, choice.selections, pickNames(draft, choice))
    : legalOptions;
  // Tool/Language deadlock closure: the effective completion count is
  // capped by how many options are actually LEGAL right now — never by how
  // many are merely DISPLAYED (a stale selection must never inflate this)
  // — for ALL THREE kinds now, not just Expertise. This is the actual fix
  // for the "requested > eligible" deadlock: capping only the ENGINE's own
  // validation (leveling.ts) without also capping what the PICKER requires
  // would leave the picker's own commit gate permanently disabled, since it
  // would still wait for the full nominal count that can never be reached.
  const requiredCount = effectiveRequiredCount(choice.definition.count, legalOptions.length);
  const legalOptionIds = new Set(legalOptions.map(o => o.id));

  return (
    <View style={styles.container}>
      {pending.length > 1 && (
        <Text style={styles.progressNote}>{pending.length - 1} more {kind} choice{pending.length - 1 === 1 ? '' : 's'} after this one</Text>
      )}
      {isEditReentry && (
        <Text style={styles.progressNote}>Editing your current selection — tap a row to change it.</Text>
      )}
      {isEditReentry && allOfKind.length > 1 && (
        <View style={styles.choices}>
          {allOfKind.map(c => (
            <Pressable key={c.id} style={[styles.choiceBtn, c.id === choice.id && styles.choiceBtnOn]} onPress={() => setEditId(c.id)}
              accessibilityState={{ selected: c.id === choice.id }}>
              <Text style={styles.choiceTxt}>{pickNames(draft, c).join(', ') || 'Nothing picked'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <RepeatedChoicePicker
        key={choice.id}
        heading={config.heading}
        prompt={choice.definition.prompt}
        requiredCount={requiredCount}
        nominalCount={choice.definition.count}
        options={displayOptions}
        legalOptionIds={legalOptionIds}
        initialSelected={choice.resolved ? choice.selections : undefined}
        searchable={config.searchable}
        groupLabels={config.groupLabels}
        groupOrder={config.groupOrder}
        emptyMessage={config.emptyMessage}
        commitLabel={config.commitLabel}
        error={error}
        onClose={isEditReentry ? () => router.dismissTo('/creation/hub') : undefined}
        onCommit={(sel) => {
          try {
            setDraft(config.apply(draft, choice.id, sel, rules));
            setError(null);
            // Stay on this screen — the navigation effect above only leaves
            // for the hub once `pending` (re-derived from the updated
            // draft) is actually empty AND this wasn't a deliberate reopen
            // (REPEATED-CHOICE-1's own auto-advance pattern, preserved for
            // the first-time-completion case).
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            setError(msg);
            Alert.alert('Could not resolve choice', msg);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  progressNote: {
    fontSize: FontSize.sm, color: Colors.textDim, fontWeight: FontWeight.bold,
    textAlign: 'center', paddingTop: Spacing.md,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  choiceBtn: { borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md },
  choiceBtnOn: { borderColor: Colors.gold },
  choiceTxt: { fontSize: FontSize.sm, color: Colors.textPrimary },
});
