import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../Lists';
import { Pressable } from '../../AccessibleControls';
import { useState, useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useCharacterStore } from '../../../store/characterStore';
import { useHomebrewStore } from '../../../store/homebrewStore';
import { Ability, Feature, BACKGROUND_CHOICE_PREFIX } from '../../../engine/types';
import { applyBackgroundOriginFeat, revokeBackgroundOriginFeat } from '../../../engine/levelingBackground';
import { queueChoice } from '../../../engine/levelingGrants';
import { applyGrant } from '../../../engine/levelingGrants';
import { revokeResourceSource } from '../../../engine/entitlements';
import { applyStatModifiers, collectAllEffects } from '../../../engine/pipeline';
import { backgroundSkillGrants } from '../../../content/backgrounds/backgroundBrowse';
import { useSafeGoBack } from '../../../hooks/useSafeGoBack';
import { NonSrdBadge, isNonSrd } from '../../NonSrdBadge';
import { EditionBadge, OtherEditionNote } from '../../EditionBadge';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../../theme';
import { SafeBottomView } from '../../SafeBottomView';
import { PersonalityPicker } from './PersonalityPicker';
import { styles } from './backgroundStyles';

// ── BG_DETAIL — flavor-only data for the 13 PHB backgrounds ────────────────
// FILTER-METADATA-2: this table used to ALSO carry skillProficiencies/
// toolProficiencies — those were retired from here. Skill proficiencies
// are already real, structured data on each Background's own Feature
// effects (see backgroundSkillGrants(), imported above); tool
// proficiencies are now a real field, Background.toolProficiencies (see
// src/content/backgrounds/index.ts). What's left here — the class-feature
// name and the personality trait/ideal/bond/flaw picker options — is
// genuinely UI-only flavor text with no mechanical meaning, so it stays a
// screen-local table; nothing here is treated as authoritative content
// metadata anymore.
const BG_DETAIL: Record<
  string,
  {
    feature: string;
    traits: string[];
    ideals: string[];
    bonds: string[];
    flaws: string[];
  }
> = {
  acolyte: {
    feature: 'Shelter of the Faithful',
    traits: ['I idolize a particular hero of my faith and constantly refer to their deeds.', 'I see omens in every event and action.'],
    ideals: ['Tradition', 'Charity', 'Change', 'Power'],
    bonds: ['I owe my life to the priest who took me in when my parents died.'],
    flaws: ['I am inflexible in my thinking.'],
  },
  charlatan: {
    feature: 'False Identity',
    traits: ['I fall in and out of love easily and am always pursuing someone.', 'I have a joke for every occasion.'],
    ideals: ['Independence', 'Fairness', 'Charity', 'Creativity'],
    bonds: ['I fleeced the wrong person and must work to repay my debt.'],
    flaws: ["I can't resist a pretty face."],
  },
  criminal: {
    feature: 'Criminal Contact',
    traits: ['I always have a plan for when things go wrong.', 'I am always calm, no matter what the situation.'],
    ideals: ['Honor', 'Freedom', 'Charity', 'Redemption'],
    bonds: ["I'm trying to pay off an old debt I owe to a generous benefactor."],
    flaws: ["When I see something valuable, I can't think of anything but how to steal it."],
  },
  entertainer: {
    feature: 'By Popular Demand',
    traits: ['I know a story relevant to almost every situation.', 'I love a good insult, even one directed at me.'],
    ideals: ['Beauty', 'Tradition', 'Creativity', 'Greed'],
    bonds: ['I want to be famous, whatever it takes.'],
    flaws: ["I'm a sucker for a pretty face."],
  },
  folk_hero: {
    feature: 'Rustic Hospitality',
    traits: [
      'I judge people by their actions, not their words.',
      "I'm confident in my own abilities and do what I can to instill confidence in others.",
    ],
    ideals: ['Respect', 'Fairness', 'Freedom', 'Might'],
    bonds: ['I protect those who cannot protect themselves.'],
    flaws: ['The tyrant who rules my land will stop at nothing to see me captured or dead.'],
  },
  guild_artisan: {
    feature: 'Guild Membership',
    traits: ['I believe that anything worth doing is worth doing right.', "I'm rude to people who slack off at their work."],
    ideals: ['Community', 'Generosity', 'Freedom', 'Aspiration'],
    bonds: ['The workshop where I learned my trade is the most important place in the world to me.'],
    flaws: ["I'll do anything to get my hands on something rare or priceless."],
  },
  hermit: {
    feature: 'Discovery',
    traits: [
      "I've been isolated for so long that I rarely speak, preferring gestures and the occasional grunt.",
      'I am utterly serene, even in the face of disaster.',
    ],
    ideals: ['Greater Good', 'Logic', 'Free Thinking', 'Self-Knowledge'],
    bonds: ['I entered seclusion to hide from those who might still be hunting me.'],
    flaws: ["I like keeping secrets and won't share them with anyone."],
  },
  noble: {
    feature: 'Position of Privilege',
    traits: [
      'My eloquent flattery makes everyone I talk to feel like the most wonderful and important person in the world.',
      'The common folk love me for my kindness and generosity.',
    ],
    ideals: ['Respect', 'Responsibility', 'Independence', 'Power'],
    bonds: ['I will face any challenge to win the approval of my family.'],
    flaws: ['I secretly believe that everyone is beneath me.'],
  },
  outlander: {
    feature: 'Wanderer',
    traits: ["I'm driven by a wanderlust that led me away from home.", 'I watch over my friends as if they were a litter of newborn pups.'],
    ideals: ['Change', 'Greater Good', 'Independence', 'Might'],
    bonds: ['My family, clan, or tribe is the most important thing in my life.'],
    flaws: ['I am slow to trust members of other races, tribes, and societies.'],
  },
  sage: {
    feature: 'Researcher',
    traits: [
      'I use polysyllabic words that convey the impression of great erudition.',
      "I've read every book in the world's greatest libraries — or I like to boast that I have.",
    ],
    ideals: ['Knowledge', 'Beauty', 'Logic', 'Power'],
    bonds: ['I have an ancient text that holds terrible secrets that must not fall into the wrong hands.'],
    flaws: ['I am easily distracted by the promise of information.'],
  },
  sailor: {
    feature: "Ship's Passage",
    traits: ['My friends know they can rely on me, no matter what.', 'I work hard so that I can play hard when the work is done.'],
    ideals: ['Respect', 'Fairness', 'Freedom', 'Mastery'],
    bonds: ["I'm loyal to my captain first, everything else second."],
    flaws: ["I follow orders, even if I think they're wrong."],
  },
  soldier: {
    feature: 'Military Rank',
    traits: [
      'I am always polite and respectful.',
      'I face problems head-on.',
      'I have a crude sense of humor.',
      'I enjoy being strong and like breaking things.',
    ],
    ideals: ['Greater Good', 'Responsibility', 'Independence', 'Might'],
    bonds: ['I would still lay down my life for the people I served with.', 'Someone saved my life. I owe them.'],
    flaws: ['I made a terrible mistake in battle that haunts me.', 'I obey the law even if the law causes misery.'],
  },
  urchin: {
    feature: 'City Secrets',
    traits: ['I hide scraps of food and trinkets away in my pockets.', 'I ask a lot of questions.'],
    ideals: ['Respect', 'Community', 'Change', 'Aspiration'],
    bonds: ['I escaped my life of poverty by robbing an important person.'],
    flaws: ["If I'm outnumbered, I will run away from a fight."],
  },
};

/** Background detail page with personality trait selectors, shown inline by the background screen. */
export function BackgroundDetail({ id }: { id: string }) {
  const router = useRouter();
  const safeGoBack = useSafeGoBack('/(tabs)');
  const draft = useCharacterStore(s => s.draft);
  const setDraft = useCharacterStore(s => s.setDraft);
  const rules = useCharacterStore(s => s.rules);
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);
  const homebrewBackgroundIds = useHomebrewStore(s => s.backgrounds).map(b => b.id);

  // getMergedContentDB() (not a raw official-first concat) so a homebrew
  // background sharing an official id correctly wins — same
  // homebrew-wins-on-collision precedent used everywhere else content
  // merges happen (e.g. race-detail.tsx).
  const bg = getMergedContentDB().backgrounds.find(b => b.id === id);
  const detail = BG_DETAIL[id];
  // FIXED (disclosed pre-existing bug): the "Homebrew" tag used to be
  // driven by `!detail` (no BG_DETAIL entry) — an official-but-undetailed
  // background (e.g. a future official 2024 background with no personality
  // table yet) would incorrectly show "Homebrew". Real membership check.
  const isHomebrew = !!bg && homebrewBackgroundIds.includes(bg.id);
  // FILTER-METADATA-2: skill proficiencies read straight from the
  // background's own Feature effects — real for both official AND
  // homebrew backgrounds, not just the 13 with a BG_DETAIL entry.
  const skillProficiencies = bg ? backgroundSkillGrants(bg) : [];
  const toolProficiencies = bg?.toolProficiencies ?? [];

  const [trait, setTrait] = useState('');
  const [ideal, setIdeal] = useState('');
  const [bond, setBond] = useState('');
  const [flaw, setFlaw] = useState('');

  // Flexible ability score choice — the 2024 background-grants-ASI mechanic
  // (species lost the flat ASI in that revision). Same pattern as
  // race-detail.tsx's flexAsi, minus subrace/ancestry (backgrounds have
  // neither) — see Background.flexibleAsi's doc comment.
  const flexAsi = bg?.flexibleAsi ?? null;
  const [flexSubMode, setFlexSubMode] = useState<'2_1' | '3x1'>('2_1');
  const [flexPicks, setFlexPicks] = useState<Ability[]>([]);
  const flexRequiredCount = !flexAsi ? 0 : flexAsi.mode.kind === 'two_distinct_plus_one' ? 2 : flexSubMode === '2_1' ? 2 : 3;
  const flexComplete = !flexAsi || flexPicks.length === flexRequiredCount;
  const flexAbilityOptions: Ability[] =
    flexAsi?.mode.kind === 'two_one_or_three_one' && flexAsi.mode.restrictTo
      ? flexAsi.mode.restrictTo
      : ['str', 'dex', 'con', 'int', 'wis', 'cha'];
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
    return flexSubMode === '3x1' ? 1 : idx === 0 ? 2 : 1;
  }

  // Fix: navigate in useEffect, never during render
  useEffect(() => {
    if (!bg || !draft) safeGoBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checked once on arrival: saving clears the draft while this screen is still in the stack
  }, []);

  if (!bg || !draft) return null;

  function selectBackground() {
    // Strip old background's skill proficiencies before applying the new
    // one's, so changing background doesn't stack skills from both.
    // FILTER-METADATA-2: previously a hardcoded, background-id-keyed
    // BG_SKILL_MAP duplicating BG_DETAIL's own skillProficiencies (and only
    // covering the 13 official backgrounds). Replaced with the same
    // effect-derivation the grant side already used — one source of truth,
    // and it now correctly untrains a PREVIOUS homebrew background's
    // skills too, which the old hardcoded map never could.
    const prevBgId = draft!.identity.backgroundId;
    const prevBg = prevBgId ? getMergedContentDB().backgrounds.find(b => b.id === prevBgId) : undefined;
    const prevSkills = prevBg ? backgroundSkillGrants(prevBg) : [];

    let updatedSkills = { ...draft!.skills.skills };
    for (const key of prevSkills) {
      if (updatedSkills[key]) {
        updatedSkills = { ...updatedSkills, [key]: { ...updatedSkills[key], trained: false } };
      }
    }

    let updated = {
      ...revokeBackgroundOriginFeat(draft!),
      identity: { ...draft!.identity, backgroundId: bg!.id },
      // Remove old background features; new ones applied below.
      features: draft!.features.filter(f => f.source.kind !== 'background'),
      skills: { skills: updatedSkills },
      // CHOICE-AUTHORING-1: sweep any still-unresolved choice queued from a
      // PREVIOUSLY-selected background (going back and re-picking during
      // creation) — same BACKGROUND_CHOICE_PREFIX convention swapBackground
      // uses for the live-play path.
      choices: draft!.choices.filter(c => c.resolved || !c.definition.id.startsWith(BACKGROUND_CHOICE_PREFIX)),
    };
    if (prevBgId) updated = revokeResourceSource(updated, 'background', prevBgId);

    // Apply background features via the grant pipeline
    for (const feature of bg!.features) {
      updated = applyGrant(updated, { kind: 'feature', value: { ...feature, isActive: true } }, 0);
    }

    // ...and any choices this background queues rather than auto-resolves
    // (e.g. "choose one artisan's tool") — same pending-choice objects the
    // leveling system produces, just queued here, mirroring race-detail.tsx's
    // identical pendingChoices handling.
    for (const choice of bg!.pendingChoices ?? []) {
      updated = queueChoice(updated, choice, 0, undefined, { kind: 'background', id: bg!.id });
    }

    // ...and the Origin feat the (2024) background names: granted for real, with this background as
    // its source so changing the background removes it again.
    // Looked up across editions, as the background itself is: a 2024 background on a 2014 character still names its feat.
    if (bg!.originFeat) {
      updated = applyBackgroundOriginFeat(
        updated,
        bg!,
        (getMergedContentDB().feats ?? []).find(f => f.id === bg!.originFeat),
      );
    }

    // ...and the flexible ability score choice, compiled into one generated
    // Feature — mirrors race-detail.tsx's identical flexAsi compilation.
    // ABILITY-CAP-1: clamp each pick to headroom under the effective cap
    // (rules.maxAbilityScore), same rule the plain ASI path already
    // enforces, so a house rule allowing scores above 20 doesn't get
    // silently bypassed by a background's flexible ASI.
    if (flexAsi && flexPicks.length > 0) {
      const maxScore = rules.maxAbilityScore ?? Infinity;
      const effectiveBefore = applyStatModifiers(updated.stats, collectAllEffects(updated));
      const flexFeature: Feature = {
        id: `${bg!.id}_flexible_asi`,
        name: 'Ability Score Increase',
        description: flexAsi.prompt,
        source: { kind: 'background', refId: bg!.id },
        level: null,
        actions: [],
        choices: [],
        passive: true,
        effects: flexPicks.map((ab, idx) => {
          const headroom = Math.max(0, maxScore - effectiveBefore[ab]);
          return {
            type: 'stat_modifier' as const,
            target: ab,
            operation: 'add' as const,
            value: Math.min(flexAmountFor(idx), headroom),
            condition: null,
          };
        }),
      };
      updated = applyGrant(updated, { kind: 'feature', value: { ...flexFeature, isActive: true } }, 0);
    }

    // Mark this background's skill proficiencies as trained so they appear
    // correctly on the skill-selection screen — driven by the background's
    // own feature effects (same list `skillProficiencies` above renders),
    // not a hardcoded per-id table. Works identically for official and
    // homebrew backgrounds.
    for (const key of backgroundSkillGrants(bg!)) {
      if (updated.skills.skills[key]) {
        updated = {
          ...updated,
          skills: {
            skills: {
              ...updated.skills.skills,
              [key]: { ...updated.skills.skills[key], trained: true },
            },
          },
        };
      }
    }

    // Personality stored in notes alongside other creation flags
    const existing = (() => {
      try {
        return JSON.parse(updated.notes || '{}');
      } catch {
        return {};
      }
    })();
    updated = { ...updated, notes: JSON.stringify({ ...existing, trait, ideal, bond, flaw }) };
    setDraft(updated);
    router.push('/creation/hub');
  }

  return (
    <>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.headingRow}>
          <Text style={styles.heading}>{bg.name}</Text>
          {isHomebrew && (
            <View style={styles.homebrewTag}>
              <Text style={styles.homebrewTagTxt}>Homebrew</Text>
            </View>
          )}
          {!isHomebrew && <EditionBadge item={bg} official />}
          {!isHomebrew && isNonSrd(bg.srd, bg.rulesetId) && <NonSrdBadge />}
        </View>
        {!isHomebrew && <OtherEditionNote item={bg} />}
        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Skill Proficiencies</Text>
        {skillProficiencies.length === 0 ? (
          <Text style={styles.emptyNote}>This background grants no skill proficiencies.</Text>
        ) : (
          skillProficiencies.map((s, i) => (
            <Text key={i} style={styles.bullet}>
              {s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
            </Text>
          ))
        )}

        <View style={styles.divider} />
        <Text style={styles.sectionTitle}>Tool Proficiencies</Text>
        {toolProficiencies.length === 0 ? (
          <Text style={styles.emptyNote}>This background grants no tool proficiencies.</Text>
        ) : (
          toolProficiencies.map((t, i) => (
            <Text key={i} style={styles.bullet}>
              {t}
            </Text>
          ))
        )}

        {detail && (
          <>
            <View style={styles.divider} />
            <Text style={styles.sectionTitle}>Feature</Text>
            <Text style={styles.featureText}>{detail.feature}</Text>

            <View style={styles.divider} />
            <Text style={styles.sectionTitle}>Personality</Text>

            <PersonalityPicker label="Trait" options={detail.traits} value={trait} onChange={setTrait} />
            <PersonalityPicker label="Ideal" options={detail.ideals} value={ideal} onChange={setIdeal} />
            <PersonalityPicker label="Bond" options={detail.bonds} value={bond} onChange={setBond} />
            <PersonalityPicker label="Flaw" options={detail.flaws} value={flaw} onChange={setFlaw} />
          </>
        )}

        {!detail && (
          <>
            <View style={styles.divider} />
            <Text style={styles.sectionTitle}>Features</Text>
            {bg.features.length === 0 ? (
              <Text style={styles.emptyNote}>This background grants no features.</Text>
            ) : (
              bg.features.map(f => (
                <View key={f.id} style={styles.featureBlock}>
                  <Text style={styles.featureName}>{f.name}</Text>
                  <Text style={styles.featureText}>{f.description}</Text>
                </View>
              ))
            )}
            <View style={styles.divider} />
            <Text style={styles.sub}>
              Traits, ideals, bonds, and flaws aren't predefined for this background — jot yours down on the Notes tab after creation.
            </Text>
          </>
        )}

        {flexAsi && (
          <>
            <View style={styles.divider} />
            <Text style={styles.sectionTitle}>{flexAsi.prompt}</Text>
            {flexAsi.mode.kind === 'two_one_or_three_one' && (
              <View style={flexStyles.subModeRow}>
                <Pressable
                  style={[flexStyles.subModeBtn, flexSubMode === '2_1' && flexStyles.subModeBtnActive]}
                  onPress={() => {
                    setFlexSubMode('2_1');
                    setFlexPicks([]);
                  }}
                >
                  <Text style={[flexStyles.subModeTxt, flexSubMode === '2_1' && flexStyles.subModeTxtActive]}>+2 / +1</Text>
                </Pressable>
                <Pressable
                  style={[flexStyles.subModeBtn, flexSubMode === '3x1' && flexStyles.subModeBtnActive]}
                  onPress={() => {
                    setFlexSubMode('3x1');
                    setFlexPicks(flexAbilityOptions.length === 3 ? [...flexAbilityOptions] : []);
                  }}
                >
                  <Text style={[flexStyles.subModeTxt, flexSubMode === '3x1' && flexStyles.subModeTxtActive]}>+1 / +1 / +1</Text>
                </Pressable>
              </View>
            )}
            <View style={flexStyles.abilityRow}>
              {flexAbilityOptions.map(ab => {
                const idx = flexPicks.indexOf(ab);
                const picked = idx !== -1;
                return (
                  <Pressable
                    key={ab}
                    style={[flexStyles.abilityBtn, picked && flexStyles.abilityBtnActive]}
                    onPress={() => toggleFlexPick(ab)}
                  >
                    <Text style={[flexStyles.abilityTxt, picked && flexStyles.abilityTxtActive]}>
                      {ab.toUpperCase()}
                      {picked ? ` +${flexAmountFor(idx)}` : ''}
                    </Text>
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
            style={[styles.selectBtn, !flexComplete && styles.selectBtnDisabled]}
            onPress={selectBackground}
            disabled={!flexComplete}
          >
            <Text style={styles.selectBtnText}>Select Background</Text>
          </Pressable>
        </View>
      </SafeBottomView>
    </>
  );
}

const flexStyles = StyleSheet.create({
  subModeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  subModeBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  subModeBtnActive: { backgroundColor: Colors.gold + '33', borderColor: Colors.gold },
  subModeTxt: { fontSize: FontSize.sm, color: Colors.textSecondary },
  subModeTxtActive: { color: Colors.gold, fontWeight: FontWeight.bold },
  abilityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  abilityBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  abilityBtnActive: { backgroundColor: Colors.gold + '33', borderColor: Colors.gold },
  abilityTxt: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  abilityTxtActive: { color: Colors.gold },
});
