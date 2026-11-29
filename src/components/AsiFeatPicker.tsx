// src/components/AsiFeatPicker.tsx
// Shared Ability Score Improvement / Feat picker.
// Presentational + applies the choice through the engine's ASI/feat helpers,
// then hands the updated entity back via onResolved. Used by the creation
// level-up screen and the in-play (sheet) level-up modal so the two never drift.
import { useMemo } from 'react';
import { View, Text } from 'react-native';
import { ScrollView } from './Lists';
import { Pressable, TextInput } from './AccessibleControls';
import { applyStatModifiers, collectAllEffects } from '../engine/pipeline';
import { asiMode as getAsiMode, featsEnabled } from '../engine/houseRules';
import { Entity, ChoiceState, CampaignRules } from '../engine/types';
import { FeatPreviewModal } from './FeatPreviewModal';
import { ActiveFilterChips } from './FilterChipRow';
import { SortControl } from './SortControl';
import { Colors } from '../theme';
import { styles } from './asiFeatPicker/asiFeatPickerStyles';
import { useFeatBrowseState } from './asiFeatPicker/useFeatBrowseState';
import { useFeatCatalog } from './asiFeatPicker/useFeatCatalog';
import { useAsiFeatChoice } from './asiFeatPicker/useAsiFeatChoice';
import { AsiModeTabs } from './asiFeatPicker/AsiModeTabs';
import { FeatFilterPanel } from './asiFeatPicker/FeatFilterPanel';
import { FeatRow } from './asiFeatPicker/FeatRow';
import { AbilityIncreaseGrid } from './asiFeatPicker/AbilityIncreaseGrid';
import { PrereqOverrideModal } from './asiFeatPicker/PrereqOverrideModal';

export { filterFeatsByRuleset } from './asiFeatPicker/asiFeatPickerModel';

export function AsiFeatPicker({
  entity,
  choice,
  rules,
  onResolved,
  onClose,
  featOnly = false,
  progressNote,
  onCreateNewFeat,
  browseStateKey,
}: {
  entity:     Entity;
  choice:     ChoiceState;
  rules:      CampaignRules;
  /** `label`: the history entry's text when the step is not an ordinary one (an overruled cap). */
  onResolved: (updated: Entity, label?: string) => void;
  onClose?:   () => void;
  /** When true, only the Feat path is shown (used for feats taken at creation). */
  featOnly?:  boolean;
  /** REPEATED-CHOICE-1: optional note shown under the heading when this
   *  picker is one of a CHAIN of pending choices being resolved back-to-back
   *  (e.g. "2 more ASI/feat choices after this one") — callers that chain
   *  multiple ChoiceState resolutions through one picker instance pass this
   *  so the player knows more are coming without needing to bounce back to
   *  a list in between. */
  progressNote?: string;
  /** SAVE-AND-ADD-1: opens the homebrew feat builder (e.g. `() =>
   *  router.push('/homebrew/feat-builder')`). Left to the caller rather
   *  than importing `useRouter` directly in this shared component — this
   *  file is imported by non-route consumers (e.g. TabExploration.tsx)
   *  whose Jest tests don't transform expo-router's ESM output, so a
   *  module-level `expo-router` import here breaks those tests. Button is
   *  hidden entirely when omitted. */
  onCreateNewFeat?: () => void;
  /** BROWSE-STATE-1: context-aware persistence key for this picker's own
   *  search/filters/sort (e.g. "feat:creation", "feat:levelup", "feat:live")
   *  — different hosting contexts get their own state so a filter set while
   *  leveling up doesn't leak into the in-play "+Feat" ad-hoc picker, etc.
   *  Omitted entirely = no persistence (safe default for any caller not
   *  yet updated to pass one). */
  browseStateKey?: string;
}) {
  // The table's ASI rule controls which paths are offered. featOnly (a feat
  // taken at creation, not an ASI level) always forces the feat path.
  const ruleAsiMode = featOnly ? 'feat_only' : getAsiMode(rules);
  // 'both' = the player gets an ASI AND a feat at this level. We collect the ASI
  // first, then require a feat before applying both together.
  const requireBoth = ruleAsiMode === 'both';
  // Which top-level paths the mode picker exposes.
  const showAsiTabs  = ruleAsiMode === 'asi_or_feat' || ruleAsiMode === 'asi_only' || ruleAsiMode === 'both';
  const showFeatTab  = ruleAsiMode === 'asi_or_feat' || ruleAsiMode === 'feat_only';
  const browse = useFeatBrowseState(browseStateKey);
  const { search, setSearch, sort, setSort, filtersOpen, setFiltersOpen, activeFilterChips, clearAllFilters } = browse;
  const { allFeats, homebrewFeatIds, prereqById, availableSources, sortOptions, filteredFeats } = useFeatCatalog(entity, browse);

  const maxScore = rules.maxAbilityScore ?? Infinity;
  // EFFECTIVE scores (base + racial/feat effects) — must match what the sheet's
  // Abilities tab shows, and the PHB cap of 20 applies to the effective score.
  const effectiveStats = useMemo(
    () => applyStatModifiers(entity.stats, collectAllEffects(entity)),
    [entity],
  );

  const {
    mode, setMode, first, setFirst, second, setSecond, featId, setFeatId,
    overridePrompt, setOverridePrompt, featAbility, setFeatAbility, featSkills, setFeatSkills,
    bothEntity, pendingFeat, setPendingFeat,
    canApply, commitFeat, confirmPendingFeat, onFeatTap, handleApply,
  } = useAsiFeatChoice({
    entity, choice, rules, onResolved, featOnly, ruleAsiMode, requireBoth,
    allFeats, prereqById, effectiveStats, maxScore, setSearch,
  });

  // the table turned feats off (the desktop refuses a feat pick the same way)
  if (featOnly && !featsEnabled(rules)) {
    return (
      <View style={[styles.container, styles.content]}>
        <View style={styles.headerRow}>
          <Text style={styles.heading}>Choose a Feat</Text>
          {onClose && <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close"><Text style={styles.close}>✕</Text></Pressable>}
        </View>
        <Text style={styles.sub}>Feats are off at this table. The house rules can turn them on.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.headerRow}>
        <Text style={styles.heading}>{featOnly ? 'Choose a Feat' : 'Ability Score Improvement'}</Text>
        {onClose && (
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>✕</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.sub}>{choice.definition.prompt}</Text>
      {progressNote && <Text style={styles.progressNote}>{progressNote}</Text>}

      {/* Mode picker — visibility depends on the table's ASI rule. */}
      {!featOnly && (showAsiTabs || showFeatTab) && (
        <AsiModeTabs
          mode={mode} setMode={setMode} setFirst={setFirst} setSecond={setSecond} setFeatId={setFeatId}
          requireBoth={requireBoth} bothEntity={bothEntity} showAsiTabs={showAsiTabs} showFeatTab={showFeatTab}
        />
      )}

      {mode === 'feat' ? (
        <>
          <View style={styles.searchRow}>
            <TextInput
              style={[styles.search, styles.searchFlex]}
              placeholder="Search feats…"
              placeholderTextColor={Colors.textSecondary}
              value={search}
              onChangeText={setSearch}
            />
          </View>
          <View style={styles.controlsRow}>
            <Pressable
              style={[styles.filtersToggle, filtersOpen && styles.filtersToggleActive]}
              onPress={() => setFiltersOpen(v => !v)}
            >
              <Text style={[styles.filtersToggleTxt, filtersOpen && styles.filtersToggleTxtActive]}>Filters</Text>
            </Pressable>
            <SortControl options={sortOptions} value={sort} onChange={setSort} />
          </View>
          {onCreateNewFeat && (
            <Pressable style={styles.createFeatBtn} onPress={onCreateNewFeat}>
              <Text style={styles.createFeatBtnTxt}>+ Create new homebrew feat</Text>
            </Pressable>
          )}
          {filtersOpen && <FeatFilterPanel browse={browse} availableSources={availableSources} />}
          <ActiveFilterChips chips={activeFilterChips} onClearAll={clearAllFilters} />
          <View style={styles.featList}>
            {filteredFeats.map(f => (
              <FeatRow
                key={f.id}
                f={f} selected={featId === f.id} prereq={prereqById[f.id]} homebrewFeatIds={homebrewFeatIds} entity={entity}
                featAbility={featAbility} setFeatAbility={setFeatAbility} featSkills={featSkills} setFeatSkills={setFeatSkills}
                effectiveStats={effectiveStats} maxScore={maxScore} canApply={canApply} onFeatTap={onFeatTap} commitFeat={commitFeat}
              />
            ))}
            {filteredFeats.length === 0 && (
              <Text style={styles.featEmpty}>
                {activeFilterChips.length > 0
                  ? 'No feats match your filters.'
                  : `No feats match "${search}".`}
              </Text>
            )}
          </View>
        </>
      ) : (
        <AbilityIncreaseGrid
          mode={mode} first={first} second={second} setFirst={setFirst} setSecond={setSecond}
          effectiveStats={effectiveStats} maxScore={maxScore}
        />
      )}

      {mode !== 'feat' && (
        <Pressable
          style={[styles.applyBtn, !canApply() && styles.applyBtnDisabled]}
          onPress={handleApply}
          disabled={!canApply()}
        >
          <Text style={styles.applyBtnTxt}>Apply Improvement →</Text>
        </Pressable>
      )}

      {/* "Get anyway" override popup for feats whose prerequisite isn't met. */}
      <PrereqOverrideModal
        overridePrompt={overridePrompt} setOverridePrompt={setOverridePrompt} allFeats={allFeats} commitFeat={commitFeat}
      />

      <FeatPreviewModal
        visible={pendingFeat !== null}
        before={pendingFeat?.before ?? null}
        after={pendingFeat?.after ?? null}
        feat={pendingFeat?.feat ?? null}
        onConfirm={confirmPendingFeat}
        onCancel={() => setPendingFeat(null)}
      />
    </ScrollView>
  );
}
