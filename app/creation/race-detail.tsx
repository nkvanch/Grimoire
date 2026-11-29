// app/creation/race-detail.tsx
// Race detail with back button. Strips old race features before applying new ones.
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useEffect, useState } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useCharacterStore } from '../../src/store/characterStore';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { useCampaignStore } from '../../src/store/campaignStore';
import { useBrowseStateStore } from '../../src/store/browseStateStore';
import { usePendingSelectionStore } from '../../src/store/pendingSelectionStore';
import { bannedContentIds } from '../../src/engine/packDiagnostics';
import { loadInstalledPacks } from '../../src/store/savedData';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { queueChoice } from '../../src/engine/levelingGrants';
import { applyGrant } from '../../src/engine/levelingGrants';
import { revokeEntitlementsFromSource, revokeEntitlementsFromChoice } from '../../src/engine/entitlements';
import { allLanguages } from '../../src/content/vocabulary';
import { recomputeDerived, applyStatModifiers, collectAllEffects } from '../../src/engine/pipeline';
import { Entity, Ability, Feature, RACE_CHOICE_PREFIX } from '../../src/engine/types';
import { NonSrdBadge, isNonSrd } from '../../src/components/NonSrdBadge';
import { EditionBadge, OtherEditionNote } from '../../src/components/EditionBadge';
import { FilterSection, MultiSelectChipRow, OfficialHomebrewChipRow, ActiveFilterChips } from '../../src/components/FilterChipRow';
import { SortControl } from '../../src/components/SortControl';
import { SubraceOwnTrait, SUBRACE_OWN_TRAIT_LABELS, subraceOwnTraits, subraceSortOptions } from '../../src/content/races/subraceBrowse';
import { sortByOption } from '../../src/content/contentQuery';
import { currentContentExposure, exposedSubraces } from '../../src/content/contentExposure';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { SafeBottomView } from '../../src/components/SafeBottomView';
import { RecordDetailPicture } from '../../src/components/RecordPicture';

const ABILITY_LABELS: { key: Ability; label: string }[] = [
  { key: 'str', label: 'STR' }, { key: 'dex', label: 'DEX' }, { key: 'con', label: 'CON' },
  { key: 'int', label: 'INT' }, { key: 'wis', label: 'WIS' }, { key: 'cha', label: 'CHA' },
];

const RACE_DETAIL: Record<string, {
  description: string; size: string; speed: number; languages: string[]; age?: string;
}> = {
  human: {
    description: 'Humans are the most adaptable and ambitious people among the common races. Whatever drives them, humans are the innovators, the achievers, and the pioneers of the worlds.',
    size: 'Medium', speed: 30,
    languages: ['Common', 'One extra language of your choice'],
  },
  elf: {
    description: 'Elves are a magical people of otherworldly grace, living in places of ethereal beauty — in the midst of ancient forests or in silvery spires glittering with faerie light.',
    size: 'Medium', speed: 30,
    languages: ['Common', 'Elvish'],
  },
  dwarf: {
    description: 'Bold and hardy, dwarves are known as skilled warriors, miners, and workers of stone and metal. They live in mountain kingdoms rich with ancient grandeur.',
    size: 'Medium', speed: 25,
    languages: ['Common', 'Dwarvish'],
  },
  halfling: {
    description: "The comforts of home are the goals of most halflings' lives — a place to settle in peace and quiet, far from marauding monsters and clashing armies.",
    size: 'Small', speed: 25,
    languages: ['Common', 'Halfling'],
  },
  dragonborn: {
    description: 'Born of dragons, as their name proclaims, the dragonborn walk proudly through a world that greets them with fearful incomprehension.',
    size: 'Medium', speed: 30,
    languages: ['Common', 'Draconic'],
  },
  gnome: {
    description: "A gnome's energy and enthusiasm for living shines through every inch of his or her tiny body. Gnomes average slightly over 3 feet tall and weigh 40 to 45 pounds.",
    size: 'Small', speed: 25,
    languages: ['Common', 'Gnomish'],
  },
  half_elf: {
    description: 'Walking in two worlds but truly belonging to neither, half-elves combine what some say are the best qualities of their elf and human parents.',
    size: 'Medium', speed: 30,
    languages: ['Common', 'Elvish', 'One extra language of your choice'],
  },
  half_orc: {
    description: "Half-orcs' orcish blood gives them a resilient nature and fierce physical power. They make excellent warriors and have a hardy constitution.",
    size: 'Medium', speed: 30,
    languages: ['Common', 'Orc'],
  },
  tiefling: {
    description: 'Tieflings are derived from human bloodlines, and in the broadest possible sense, they still look human. However, their infernal heritage has left a visible mark upon them.',
    size: 'Medium', speed: 30,
    languages: ['Common', 'Infernal'],
  },
};

/**
 * Strips everything granted by the previously-selected race (or subrace) so that
 * changing race in the wizard does not accumulate stale features/choices.
 */
function clearRaceFeatures(entity: Entity): Entity {
  // Choice ids that originated from the current race's features (if any).
  const raceChoiceIds = new Set(
    entity.features
      .filter(f => f.source.kind === 'race')
      .flatMap(f => f.choices.map(c => c.id)),
  );
  const isRaceChoice = (c: Entity['choices'][number]) => raceChoiceIds.has(c.definition.id) || c.definition.id.startsWith(RACE_CHOICE_PREFIX);
  // The languages the previous race spoke (granted in selectRace) go with it, and so does whatever its swept choices
  // granted (the extra language a High Elf picked), or the re-queued choice could not offer that pick again.
  if (entity.identity.raceId) entity = revokeEntitlementsFromSource(entity, 'race', entity.identity.raceId);
  for (const c of entity.choices.filter(isRaceChoice)) entity = revokeEntitlementsFromChoice(entity, c.id);
  return {
    ...entity,
    features: entity.features.filter(f => f.source.kind !== 'race'),
    // Race.pendingChoices/Subrace.pendingChoices (e.g. Variant Human's skill
    // choice) are namespaced with the RACE_CHOICE_PREFIX below precisely so
    // they can be swept here on race change/re-selection, same as feature-
    // sourced choices already are via raceChoiceIds.
    choices: entity.choices.filter(c => !isRaceChoice(c)),
  };
}

// Build mode is fixed for the app's lifetime; same module-level read the Compendium uses.
const CONTENT_EXPOSURE = currentContentExposure();

export default function RaceDetailScreen() {
  const router   = useRouter();
  const safeGoBack = useSafeGoBack('/(tabs)');
  const { id }   = useLocalSearchParams<{ id: string }>();
  const draft    = useCharacterStore(s => s.draft);
  const setDraft = useCharacterStore(s => s.setDraft);
  const rules    = useCharacterStore(s => s.rules);
  // getMergedContentDB() (not a raw globalContentDB+homebrewRaces concat) so
  // standalone subraces attached to an OFFICIAL race — via the subrace
  // builder, see src/store/homebrewStore.ts — are visible here too, not just
  // subraces nested inside a race the player authored themselves. Select the
  // FUNCTION reference and call it in the render body — selecting the call's
  // result directly hands useSyncExternalStore a new object every render,
  // which it reads as "the store changed" and infinite-loops.
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);
  // Item 15 (campaign content manifest) — the ONE real consumer wired up as
  // a proof slice; the other creation screens (class/background/feats/
  // spells) still show the unfiltered library, a disclosed, separate
  // follow-up. "Which campaign" is the device's currently active campaign
  // (activeCampaign), the same implicit "current campaign governs
  // creation" assumption `rules` above already relies on — a character
  // draft isn't itself campaign-scoped until added to one.
  const activeCampaign = useCampaignStore(s => s.activeCampaign);
  const [installedPacks, setInstalledPacks] = useState<Awaited<ReturnType<typeof loadInstalledPacks>>>([]);
  useEffect(() => {
    loadInstalledPacks().then(setInstalledPacks).catch(e => console.error('[race-detail] loadInstalledPacks failed:', e));
  }, []);
  const banned = bannedContentIds(installedPacks, activeCampaign?.bannedPackIds ?? []);
  const mergedRaces = getMergedContentDB(undefined, banned).races;
  const homebrewRaceIds = useHomebrewStore(s => s.races).map(r => r.id);
  // Standalone homebrew subraces (attached to a race via subrace-builder —
  // see homebrewStore.getMergedContentDB's attachment logic). A subrace
  // nested inside a homebrew RACE is homebrew too even if it isn't in this
  // array (it was authored as part of that race, not standalone) — see
  // isHomebrewSubrace below, which checks both.
  const standaloneHomebrewSubraceIds = new Set(useHomebrewStore(s => s.subraces).map(sr => sr.id));

  const race   = mergedRaces.find(r => r.id === id);
  // Races self-describe via race.description/age/size/languages (see the
  // Race type's doc comment) — merged per-field with the legacy hardcoded
  // table (which predates those fields and only ever covered the original
  // 9 PHB races) rather than all-or-nothing, so a race missing just one
  // field still shows everything else instead of blanking the whole
  // section. Speed isn't a stored field at all — it's read directly off
  // the race's own base Speed feature (the same stat_modifier effect the
  // engine itself applies), so this display can never drift from what the
  // character actually gets; falls back to 30 for races with no explicit
  // Speed feature (i.e. the SRD default).
  const fallback = id ? RACE_DETAIL[id] : null;
  const speedFromFeatures = race?.features
    .flatMap(f => f.effects)
    .find(e => e.type === 'stat_modifier' && e.target === 'speed' && e.operation === 'set')
    ?.value as number | undefined;
  const detail = race
    ? {
        description: race.description ?? fallback?.description ?? '',
        size:        race.size ?? fallback?.size ?? '',
        speed:       speedFromFeatures ?? fallback?.speed ?? 30,
        languages:   race.languages ?? fallback?.languages ?? [],
        age:         race.age ?? fallback?.age,
      }
    : null;

  // Subrace selection — mandatory when the race defines subraces.
  const [subRaceId, setSubRaceId] = useState<string | null>(null);
  // Ancestry selection — a same-screen, always-required choice within the
  // race itself (e.g. Dragonborn's Draconic Ancestry), independent of and
  // resolved alongside subrace. See Race.ancestryChoice's doc comment.
  const [ancestryId, setAncestryId] = useState<string | null>(null);
  const [expandedFeature, setExpandedFeature] = useState<string | null>(null);
  // CREATION-FILTERS-1: subrace search — races like Elf/Human/Tiefling have
  // with no way to narrow the list before this; only shown once the list
  // is actually long enough to need it.
  // BROWSE-STATE-1: keyed per-race (not a single shared "subrace_picker"
  // key) — each race's subrace list is entirely different, so sharing one
  // key across races would leave e.g. a Dwarf-scoped search string ("Hill")
  // showing "no results match" the moment the player opens Elf instead.
  const subraceScreenKey = `subrace_picker:${id}`;
  const savedSubraceBrowse = useBrowseStateStore.getState().getBrowseState(subraceScreenKey);
  const [subraceSearch, setSubraceSearch] = useState(savedSubraceBrowse.search ?? '');
  // SHARED-QUERY-1: Parent Race/Game/Ruleset are deliberately NOT filter
  // controls here — this screen is already scoped to one specific race
  // (context determines Parent Race), matching the same rule applied to
  // Subclass in class-detail.tsx. "Own changes/grants" are the subrace's
  // OWN contribution only — see subraceBrowse.ts's header comment for why
  // that's automatically true (Subrace never stores the parent's features).
  const [subraceOfficialFilter, setSubraceOfficialFilter] = useState<'all' | 'official' | 'homebrew'>(
    (savedSubraceBrowse.filters?.officialFilter as 'all' | 'official' | 'homebrew') ?? 'all'
  );
  const [subraceTraitFilter, setSubraceTraitFilter] = useState<Set<SubraceOwnTrait>>(
    new Set((savedSubraceBrowse.filters?.traitFilter as SubraceOwnTrait[] | undefined) ?? [])
  );
  const [subraceFiltersOpen, setSubraceFiltersOpen] = useState(false);
  const [subraceSort, setSubraceSort] = useState(savedSubraceBrowse.sort ?? 'name_asc');

  useEffect(() => {
    useBrowseStateStore.getState().setBrowseState(subraceScreenKey, {
      search: subraceSearch, sort: subraceSort,
      filters: { officialFilter: subraceOfficialFilter, traitFilter: Array.from(subraceTraitFilter) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subraceSearch, subraceOfficialFilter, subraceTraitFilter, subraceSort]);

  // NESTED-HOMEBREW-1: auto-select a subrace just created via "+ Create New
  // Homebrew Subrace" (see the button below) once its builder saves and
  // returns here. Plain effect, not useFocusEffect — this consume path
  // only sets local `subRaceId` state, it never itself navigates (unlike
  // race.tsx's own consumer, which replaces the route), so there's no
  // competing-navigation race to lose.
  const pendingSubrace = usePendingSelectionStore(s => s.pending.subrace_picker);
  useEffect(() => {
    if (!pendingSubrace) return;
    const newId = usePendingSelectionStore.getState().consumePending('subrace_picker');
    if (newId) setSubRaceId(newId);
  }, [pendingSubrace]);
  const isHomebrewSubrace = (sr: { id: string }) =>
    !!race && (homebrewRaceIds.includes(race.id) || standaloneHomebrewSubraceIds.has(sr.id));
  // SRD-only builds list only SRD-tagged subraces of an otherwise-public race
  // (shared rule in contentExposure.ts); full builds and homebrew are unchanged.
  const allSubraces      = exposedSubraces(race?.subraces, CONTENT_EXPOSURE, isHomebrewSubrace);
  const availableSubraceTraits = Array.from(new Set(allSubraces.flatMap(sr => Array.from(subraceOwnTraits(sr)))))
    .map(t => ({ id: t, label: SUBRACE_OWN_TRAIT_LABELS[t] }));
  const subraceSortOpts = subraceSortOptions(isHomebrewSubrace);
  const subraces = sortByOption(
    allSubraces
      .filter(sr => !subraceSearch.trim() || sr.name.toLowerCase().includes(subraceSearch.trim().toLowerCase()))
      .filter(sr => subraceOfficialFilter === 'all' || (subraceOfficialFilter === 'homebrew') === isHomebrewSubrace(sr))
      .filter(sr => subraceTraitFilter.size === 0 || Array.from(subraceTraitFilter).some(t => subraceOwnTraits(sr).has(t))),
    subraceSortOpts,
    subraceSort,
  );
  const subraceActiveChips = [
    ...(subraceOfficialFilter !== 'all' ? [{ key: 'official', label: subraceOfficialFilter === 'official' ? 'Official' : 'Homebrew', onClear: () => setSubraceOfficialFilter('all') }] : []),
    ...Array.from(subraceTraitFilter).map(t => ({ key: `trait_${t}`, label: SUBRACE_OWN_TRAIT_LABELS[t], onClear: () => setSubraceTraitFilter(prev => { const n = new Set(prev); n.delete(t); return n; }) })),
  ];
  const hasSubraces      = allSubraces.length > 0;
  const subracesOptional = !!race?.subracesOptional;
  const chosenSubraceForUi = subraces.find(s => s.id === subRaceId) ?? null;
  // Metallic/Gem Dragonborn each choose from their own 5-color list instead
  // of the base 10) — the two never combine. See Subrace.ancestryChoice.
  const ancestryDef      = chosenSubraceForUi?.ancestryChoice ?? race?.ancestryChoice;
  const ancestryOptions  = ancestryDef?.options ?? [];
  const hasAncestry      = ancestryOptions.length > 0;
  // Flexible ability score choice (Half-Elf/Variant Human's "+1 to two
  // +1 to three different"). See Race.flexibleAsi's doc comment. Subrace-
  // scoped ones (Variant Human) only activate once that subrace is picked.
  const flexAsi = chosenSubraceForUi?.flexibleAsi ?? race?.flexibleAsi ?? null;
  const [flexSubMode, setFlexSubMode] = useState<'2_1' | '3x1'>('2_1');
  const [flexPicks, setFlexPicks] = useState<Ability[]>([]);
  const flexRequiredCount = !flexAsi ? 0
    : flexAsi.mode.kind === 'two_distinct_plus_one' || flexAsi.mode.kind === 'two_and_one' ? 2
    : flexSubMode === '2_1' ? 2 : 3;
  const flexComplete = !flexAsi || flexPicks.length === flexRequiredCount;
  const flexExcluded = flexAsi?.mode.kind === 'two_distinct_plus_one' ? (flexAsi.mode.exclude ?? []) : [];
  function toggleFlexPick(ab: Ability) {
    setFlexPicks(prev => {
      if (prev.includes(ab)) return prev.filter(a => a !== ab);
      if (prev.length >= flexRequiredCount) return prev;
      return [...prev, ab];
    });
  }
  function flexAmountFor(idx: number): number {
    if (!flexAsi) return 0;
    if (flexAsi.mode.kind === 'two_distinct_plus_one') return 1;
    if (flexAsi.mode.kind === 'two_and_one') return idx === 0 ? 2 : 1;
    return flexSubMode === '3x1' ? 1 : (idx === 0 ? 2 : 1);
  }
  const canSelect        = (!hasSubraces || subRaceId !== null || subracesOptional)
                          && (!hasAncestry || ancestryId !== null)
                          && flexComplete;

  useEffect(() => {
    if (!race || !draft) safeGoBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checked once on arrival: saving clears the draft while this screen is still in the stack
  }, []);

  // Clear a stale flex-ASI pick / ancestry pick if the player switches
  // subrace — a different subrace (or none) may not carry the same
  // flexibleAsi shape/count, or may override ancestryChoice with its own
  // different option list.
  useEffect(() => {
    setFlexPicks([]);
    setAncestryId(null);
  }, [subRaceId]);

  if (!race || !draft) return null;

  function selectRace() {
    // Strip old race features first so re-selection or changing race doesn't stack.
    // Subrace features also carry source.kind === 'race', so they are cleared too.
    let updated = clearRaceFeatures(draft!);
    const chosenSubrace = hasSubraces ? chosenSubraceForUi : null;
    updated = {
      ...updated,
      identity: {
        ...updated.identity,
        raceId:    race!.id,
        subRaceId: chosenSubrace ? chosenSubrace.id : null,
      },
    };
    // Apply base race features... applyGrant's 3rd param OVERWRITES
    // Feature.level with whatever's passed — feature.level ?? 0 (not a
    // hardcoded 0) so an authored unlock level (e.g. a spell_grant trait's
    // leveled spell) actually survives onto the entity instead of always
    // being zeroed. See actionCards.ts's generateAllActionCards level-gate.
    // A chosen subrace's replacesBaseFeatureIds (e.g. Variant Human
    // replacing the flat all-abilities-+1 ASI with its own flexibleAsi
    // choice) skips those specific base features rather than stacking.
    const replacedIds = new Set(chosenSubrace?.replacesBaseFeatureIds ?? []);
    for (const feature of race!.features) {
      if (replacedIds.has(feature.id)) continue;
      updated = applyGrant(updated, { kind: 'feature', value: { ...feature, isActive: true } }, feature.level ?? 0);
    }
    // ...and any resource pools the base race grants (e.g. a limited-use
    // racial ability) — same applyGrant mechanism classes already use for
    // their own resource grants, just called directly at race-selection
    // time instead of through the leveling system.
    for (const resource of race!.resources ?? []) {
      // Explicit source (not inferred from classId) — at race-selection time
      // entity.identity.classId may already be set if the player picked
      // class before race, which would otherwise mistag this as class-owned
      // and cause it to be wiped on a later class change.
      updated = applyGrant(updated, { kind: 'resource', value: resource }, 0, undefined, { kind: 'race', id: race!.id });
    }
    // ...then the chosen subrace's features (e.g. Hill Dwarf WIS +1, Mountain Dwarf STR +2).
    if (chosenSubrace) {
      for (const feature of chosenSubrace.features) {
        updated = applyGrant(updated, { kind: 'feature', value: { ...feature, isActive: true } }, feature.level ?? 0);
      }
      for (const resource of chosenSubrace.resources ?? []) {
        updated = applyGrant(updated, { kind: 'resource', value: resource }, 0, undefined, { kind: 'subrace', id: chosenSubrace.id });
      }
    }
    // ...and the chosen ancestry option's feature (e.g. Dragonborn's chosen
    // dragon color — breath weapon + resistance bundled in one Feature) —
    // and/or a queued choice (e.g. Half-Elf Versatility's "Skill
    // Versatility" option, which can't be a single fixed Feature).
    const chosenAncestry = hasAncestry ? ancestryOptions.find(a => a.id === ancestryId) ?? null : null;
    if (chosenAncestry?.feature) {
      updated = applyGrant(updated, { kind: 'feature', value: { ...chosenAncestry.feature, isActive: true } }, chosenAncestry.feature.level ?? 0);
    }
    if (chosenAncestry?.pendingChoice) {
      updated = queueChoice(updated, chosenAncestry.pendingChoice, 0);
    }
    // ...and the flexible ability score choice, compiled into one generated
    // Feature (mirrors every other racial ASI's stat_modifier-effects shape).
    // ABILITY-CAP-1: clamp each pick to headroom under the effective cap.
    if (flexAsi && flexPicks.length > 0) {
      const maxScore = rules.maxAbilityScore ?? Infinity;
      const effectiveBefore = applyStatModifiers(updated.stats, collectAllEffects(updated));
      const flexFeature: Feature = {
        id: `${race!.id}_flexible_asi`,
        name: 'Ability Score Increase',
        description: flexAsi.prompt,
        source: { kind: 'race', refId: race!.id },
        level: null, actions: [], choices: [], passive: true,
        effects: flexPicks.map((ab, idx) => {
          const headroom = Math.max(0, maxScore - effectiveBefore[ab]);
          return { type: 'stat_modifier' as const, target: ab, operation: 'add' as const, value: Math.min(flexAmountFor(idx), headroom), condition: null };
        }),
      };
      updated = applyGrant(updated, { kind: 'feature', value: { ...flexFeature, isActive: true } }, 0);
    }
    // ...and any choices the base race or chosen subrace queue rather than
    // auto-resolve (e.g. Variant Human's "one skill of your choice") — same
    // pending-choice objects the leveling system produces, just queued here.
    for (const choice of [...(race!.pendingChoices ?? []), ...(chosenSubrace?.pendingChoices ?? [])]) {
      updated = queueChoice(updated, choice, 0);
    }
    // ...and the languages every member of the race speaks. Entries that are not a language ("One extra language of
    // your choice") are the race's own queued choices above.
    const spoken = allLanguages().filter(l => detail!.languages.some(n => n.toLowerCase() === l.name.toLowerCase())).map(l => l.id);
    if (spoken.length > 0) {
      updated = applyGrant(updated, { kind: 'proficiency', value: { languages: spoken } }, 0, undefined, { kind: 'race', id: race!.id });
    }
    const contentDB = getMergedContentDB(updated.rulesetId);
    updated = recomputeDerived(updated, rules, {
      classDefs: contentDB.classes, homebrewSpells: contentDB.spells, races: contentDB.races, items: contentDB.items,
    });
    setDraft(updated);
    router.push('/creation/hub');
  }

  return (
    <>
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >

      <View style={styles.headingRow}>
        <Text style={styles.heading}>{race.name}</Text>
        {!homebrewRaceIds.includes(race.id) && <EditionBadge item={race} official />}
        {!homebrewRaceIds.includes(race.id) && isNonSrd(race.srd, race.rulesetId) && <NonSrdBadge />}
      </View>
      <RecordDetailPicture record={race} />
      {!homebrewRaceIds.includes(race.id) && <OtherEditionNote item={race} />}
      <View style={styles.divider} />

      {detail && (
        <>
          {detail.description ? <Text style={styles.description}>{detail.description}</Text> : null}
          <View style={styles.divider} />
          {detail.age ? <InfoRow label="Age" value={detail.age} /> : null}
          {detail.size ? <InfoRow label="Size"  value={detail.size} /> : null}
          <InfoRow label="Speed" value={`${detail.speed} feet`} />
          {detail.languages.length > 0 && (
            <>
              <View style={styles.divider} />
              <Text style={styles.sectionTitle}>Languages</Text>
              {detail.languages.map((l, i) => <Text key={i} style={styles.bullet}>• {l}</Text>)}
            </>
          )}
        </>
      )}

      {race.features.length > 0 && (
        <>
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>Features</Text>
          {race.features.map(f => {
            const open = expandedFeature === f.id;
            return (
              <View key={f.id} style={styles.featureRow}>
                <Pressable
                  style={styles.featureHeader}
                  onPress={() => setExpandedFeature(open ? null : f.id)}
                  disabled={!f.description}
                >
                  <Text style={styles.featureName}>{f.name}</Text>
                  {f.description ? (
                    <Text style={styles.featureCaret}>{open ? '▲' : '▼'}</Text>
                  ) : null}
                </Pressable>
                {open && f.description ? (
                  <Text style={styles.featureDesc}>{f.description}</Text>
                ) : null}
              </View>
            );
          })}
        </>
      )}

      {/* Subrace picker — mandatory when the race has subraces */}
      {hasSubraces && (
        <>
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>
            Choose a Subrace{subracesOptional ? ' (optional)' : ''}
          </Text>
          <Pressable
            style={styles.createHomebrewBtn}
            onPress={() => router.push(`/homebrew/subrace-builder?parentId=${race.id}`)}
          >
            <Text style={styles.createHomebrewBtnTxt}>+ Create New Homebrew Subrace</Text>
          </Pressable>
          {allSubraces.length > 6 && (
            <View style={styles.subraceSearchRow}>
              <TextInput
                style={[styles.subraceSearch, styles.subraceSearchFlex]}
                placeholder={`Search ${allSubraces.length} subraces…`}
                placeholderTextColor={Colors.textDim}
                value={subraceSearch}
                onChangeText={setSubraceSearch}
              />
            </View>
          )}
          {allSubraces.length > 1 && (
            <View style={styles.controlsRow}>
              {allSubraces.length > 6 && (
                <Pressable
                  style={[styles.subraceFiltersToggle, subraceFiltersOpen && styles.subraceFiltersToggleActive]}
                  onPress={() => setSubraceFiltersOpen(o => !o)}
                >
                  <Text style={[styles.subraceFiltersToggleTxt, subraceFiltersOpen && styles.subraceFiltersToggleTxtActive]}>Filters</Text>
                </Pressable>
              )}
              <SortControl options={subraceSortOpts} value={subraceSort} onChange={setSubraceSort} />
            </View>
          )}
          {subraceFiltersOpen && (
            <View style={styles.subraceFilterPanel}>
              {/* Only shown when this race actually mixes official + homebrew
                  subraces — a pure-official or pure-homebrew race has nothing
                  to filter on this axis. */}
              {allSubraces.some(isHomebrewSubrace) && allSubraces.some(sr => !isHomebrewSubrace(sr)) && (
                <FilterSection label="Official / Homebrew">
                  <OfficialHomebrewChipRow value={subraceOfficialFilter} onChange={setSubraceOfficialFilter} />
                </FilterSection>
              )}
              <FilterSection label="Own Changes / Grants">
                <MultiSelectChipRow options={availableSubraceTraits} values={subraceTraitFilter} onChange={setSubraceTraitFilter} scrollable />
              </FilterSection>
            </View>
          )}
          <ActiveFilterChips
            chips={subraceActiveChips}
            onClearAll={() => { setSubraceOfficialFilter('all'); setSubraceTraitFilter(new Set()); }}
          />
          {subraces.length === 0 && (
            <Text style={styles.noResultsTxt}>No subraces match your search.</Text>
          )}
          {subraces.map(sr => {
            const isSel = subRaceId === sr.id;
            const bonusText = summarizeBonuses(sr);
            const keyFeatures = sr.features
              .filter(f => !f.name.startsWith('Ability Score'))
              .map(f => f.name);
            return (
              <Pressable
                key={sr.id}
                style={[styles.subraceCard, isSel && styles.subraceCardSelected]}
                onPress={() => setSubRaceId(isSel ? null : sr.id)}
              >
                <View style={styles.subraceHeader}>
                  <View style={[styles.radio, isSel && styles.radioSelected]} />
                  <Text style={[styles.subraceName, isSel && styles.subraceNameSelected]}>{sr.name}</Text>
                </View>
                {bonusText ? <Text style={styles.subraceBonus}>{bonusText}</Text> : null}
                {keyFeatures.length > 0 && (
                  <Text style={styles.subraceFeatures}>{keyFeatures.join(' · ')}</Text>
                )}
              </Pressable>
            );
          })}
        </>
      )}

      {/* Ancestry picker — mandatory when the race (or the chosen subrace,
          which overrides it — see Subrace.ancestryChoice) defines one. */}
      {hasAncestry && (
        <>
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>{ancestryDef!.prompt}</Text>
          {ancestryOptions.map(a => {
            const isSel = ancestryId === a.id;
            return (
              <Pressable
                key={a.id}
                style={[styles.subraceCard, isSel && styles.subraceCardSelected]}
                onPress={() => setAncestryId(isSel ? null : a.id)}
              >
                <View style={styles.subraceHeader}>
                  <View style={[styles.radio, isSel && styles.radioSelected]} />
                  <Text style={[styles.subraceName, isSel && styles.subraceNameSelected]}>{a.name}</Text>
                </View>
                <Text style={styles.subraceFeatures}>{a.blurb}</Text>
              </Pressable>
            );
          })}
        </>
      )}

      {/* Flexible ability score picker — e.g. Half-Elf/Variant Human's
          "+1 to two abilities of your choice". Placed after the subrace
          picker since a subrace-scoped flexibleAsi (Variant Human) only
          appears once that subrace is actually selected above. */}
      {flexAsi && (
        <>
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>{flexAsi.prompt}</Text>
          {flexAsi.mode.kind === 'two_one_or_three_one' && (
            <View style={styles.flexSubModeRow}>
              {(['2_1', '3x1'] as const).map(sm => (
                <Pressable
                  key={sm}
                  style={[styles.flexSubModeBtn, flexSubMode === sm && styles.flexSubModeBtnActive]}
                  onPress={() => { setFlexSubMode(sm); setFlexPicks([]); }}
                >
                  <Text style={[styles.flexSubModeTxt, flexSubMode === sm && styles.flexSubModeTxtActive]}>
                    {sm === '2_1' ? '+2 one, +1 different' : '+1 to three'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.abilityGrid}>
            {ABILITY_LABELS.filter(a => !flexExcluded.includes(a.key)).map(({ key, label }) => {
              const idx = flexPicks.indexOf(key);
              const isSelected = idx !== -1;
              const disabled = !isSelected && flexPicks.length >= flexRequiredCount;
              return (
                <Pressable
                  key={key}
                  style={[styles.abilityBtn, isSelected && styles.abilityBtnSelected, disabled && styles.abilityBtnDisabled]}
                  disabled={disabled}
                  onPress={() => toggleFlexPick(key)}
                >
                  <Text style={styles.abilityLabel}>{label}</Text>
                  {isSelected && <Text style={styles.abilityBonus}>+{flexAmountFor(idx)}</Text>}
                </Pressable>
              );
            })}
          </View>
        </>
      )}

    </ScrollView>
    <SafeBottomView>
      <View style={styles.footer}>
        <Pressable
          style={[styles.selectBtn, !canSelect && styles.selectBtnDisabled]}
          onPress={selectRace}
          disabled={!canSelect}
        >
          <Text style={styles.selectBtnText}>
            {hasSubraces && !subRaceId && !subracesOptional ? 'Choose a subrace to continue'
              : hasAncestry && !ancestryId ? 'Choose an ancestry to continue'
              : !flexComplete ? 'Choose ability scores to continue'
              : 'Select Race'}
          </Text>
        </Pressable>
      </View>
    </SafeBottomView>
    </>
  );
}

const ABILITY_NAMES: Record<string, string> = {
  str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA',
};

/** Builds a short "+1 WIS, speed 35" summary from a subrace's stat effects. */
function summarizeBonuses(sr: { features: { effects: { type: string; target: string; operation: string; value: unknown }[] }[] }): string {
  const parts: string[] = [];
  for (const f of sr.features) {
    for (const e of f.effects) {
      if (e.type !== 'stat_modifier' || typeof e.value !== 'number') continue;
      if (e.target === 'speed') {
        parts.push(e.operation === 'set' ? `Speed ${e.value}` : `Speed +${e.value}`);
      } else if (ABILITY_NAMES[e.target]) {
        parts.push(`+${e.value} ${ABILITY_NAMES[e.target]}`);
      }
    }
  }
  return parts.join(', ');
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content:   { padding: Spacing.lg },
  footer:    { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  backBtn:   { marginBottom: Spacing.md },
  backBtnText: { fontSize: FontSize.md, color: Colors.gold, fontWeight: FontWeight.bold },
  headingRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.md },
  heading: { fontSize: FontSize.xxl, fontWeight: FontWeight.black, color: Colors.textPrimary, textAlign: 'center' },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.lg },
  description: { fontSize: FontSize.md, color: Colors.textSecondary, lineHeight: 22 },
  sectionTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm },
  createHomebrewBtn: {
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.gold,
    paddingVertical: Spacing.sm, alignItems: 'center', marginBottom: Spacing.md,
  },
  createHomebrewBtnTxt: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold },
  subraceSearch: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    fontSize: FontSize.sm, color: Colors.textPrimary,
  },
  subraceSearchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.xs, marginBottom: Spacing.sm },
  subraceSearchFlex: { flex: 1 },
  subraceFiltersToggle: {
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: Colors.surface, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm,
  },
  subraceFiltersToggleActive: { borderColor: Colors.gold, backgroundColor: Colors.gold + '22' },
  subraceFiltersToggleTxt: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  subraceFiltersToggleTxtActive: { color: Colors.gold },
  noResultsTxt: { fontSize: FontSize.sm, color: Colors.textDim, fontStyle: 'italic', marginBottom: Spacing.sm },
  subraceFilterPanel: { marginBottom: Spacing.xs },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs, borderBottomWidth: 1, borderBottomColor: Colors.border },
  infoLabel: { fontSize: FontSize.md, color: Colors.textSecondary },
  infoValue: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  bullet:      { fontSize: FontSize.md, color: Colors.textPrimary, marginBottom: Spacing.xs },
  featureRow:  { marginBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border, paddingBottom: Spacing.xs },
  featureHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 },
  featureName: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.bold, flex: 1 },
  featureCaret: { fontSize: FontSize.xs, color: Colors.textDim, marginLeft: Spacing.sm },
  featureDesc: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4, lineHeight: 19 },
  selectBtn: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  selectBtnDisabled: { backgroundColor: Colors.goldDim },
  selectBtnText: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.bg },

  subraceCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  subraceCardSelected: { borderColor: Colors.gold },
  subraceHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border },
  radioSelected: { borderColor: Colors.gold, backgroundColor: Colors.gold },
  subraceName: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  subraceNameSelected: { color: Colors.gold },
  subraceBonus: { fontSize: FontSize.sm, color: Colors.green, marginTop: Spacing.xs, marginLeft: 28 },
  subraceFeatures: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2, marginLeft: 28 },

  flexSubModeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  flexSubModeBtn: {
    flex: 1, alignItems: 'center', paddingVertical: Spacing.sm,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  flexSubModeBtnActive: { borderColor: Colors.gold, backgroundColor: Colors.gold + '22' },
  flexSubModeTxt: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  flexSubModeTxtActive: { color: Colors.gold },

  abilityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  abilityBtn: {
    width: 72, alignItems: 'center', paddingVertical: Spacing.sm,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  abilityBtnSelected: { borderColor: Colors.gold, backgroundColor: Colors.gold + '22' },
  abilityBtnDisabled: { opacity: 0.4 },
  abilityLabel: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  abilityBonus: { fontSize: FontSize.xs, color: Colors.green, fontWeight: FontWeight.bold, marginTop: 2 },
});
