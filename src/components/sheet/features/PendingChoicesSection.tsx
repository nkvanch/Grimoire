import { useState } from 'react';
import { View, Text } from 'react-native';
import { Pressable } from '../../AccessibleControls';
import { Entity, CampaignRules, ChoiceState } from '../../../engine/types';
import { resolveChoice } from '../../../engine/levelingResolveChoice';
import { spellProgressFor, groupPendingSpellChoices } from '../../../content/creationProgress';
import { allSkillOptions, skillAbilityTag } from '../../../content/vocabulary';
import { Alert } from '../../../utils/alert';
import { styles } from '../tabFeaturesStyles';
import { CollapsibleGroup } from './CollapsibleGroup';
import { ChoicePickers } from './useChoicePickers';

// allSkillOptions() comes from ../../../content/vocabulary (the books' skills and the packs') — some subclass
// features (e.g. Bard College of Lore's Additional Proficiencies) grant
// "choose N of ANY skill" and mark it with the pool:'all' sentinel rather
// than a literal option array (same convention as spellChoice() in
// classes/index.ts).

// Pending level-up / creation choices, each with the button that opens its picker (or inline chips for a skill choice).
export function PendingChoicesSection({
  entity,
  rules,
  onEntityUpdate,
  pendingChoices,
  canResolve,
  spellGroups,
  pickers,
}: {
  entity: Entity;
  rules?: CampaignRules;
  onEntityUpdate?: (updated: Entity) => void;
  pendingChoices: ChoiceState[];
  canResolve: boolean;
  spellGroups: ReturnType<typeof groupPendingSpellChoices>;
  pickers: ChoicePickers;
}) {
  const {
    setAsiChoiceOpen,
    setSubclassChoiceOpen,
    setInfusionChoiceOpen,
    setPoolChoiceOpen,
    setSpellChoiceOpen,
    setExpertiseChoiceOpen,
    setToolChoiceOpen,
    setLanguageChoiceOpen,
    setRepeatedChoiceError,
  } = pickers;
  const [skillSelections, setSkillSelections] = useState<Record<string, string[]>>({});

  // REPEATED-CHOICE-1: total ASI/Feat entitlements still outstanding — shown
  // on the resolve button so a directly-created high-level character (e.g.
  // 3 queued ASI-or-feat choices from levels 4/8/12) sees the real count up
  // front, and the resolve flow (ChoiceResolutionModals) chains through all of them without
  // bouncing back to this list in between.
  const asiPendingCount = pendingChoices.filter(c => c.definition.kind === 'asi').length;

  // SPELL-ACCUMULATION-2: a known-spell caster (Wizard/Sorcerer/Bard/Warlock/
  // Ranger/...) queues one small kind:'spell' ChoiceDefinition PER LEVEL that
  // grants a new cantrip/known spell (see src/content/classes/index.ts). A
  // directly-created or fast-leveled character can have several of these
  // unresolved at once, and rendering one PENDING CHOICES row per underlying
  // ChoiceState — same bug app/creation/spells.tsx's SPELL-ACCUMULATION-1
  // already fixed for the creation flow — produced a stack of separate
  // "Choose Spells" rows here on the sheet instead of one cumulative prompt.
  // Fixed the same way: group by cantrip vs known-spell (same id.includes
  // ('cantrip') convention spells.tsx/creationProgress.ts already use), show
  // ONE row per non-empty group with the combined pick-count, and chain the
  // resolution modal through every remaining choice in that group — same
  // "stay open, resolve one at a time" pattern the ASI modal (ChoiceResolutionModals) already
  // uses for REPEATED-CHOICE-1.
  const { cantripPending, knownSpellPending } = spellGroups;
  const cantripPrimaryId = cantripPending[0]?.id;
  const knownSpellPrimaryId = knownSpellPending[0]?.id;
  const cantripPendingTotal = cantripPending.reduce((sum, c) => sum + c.definition.count, 0);
  const knownSpellPendingTotal = knownSpellPending.reduce((sum, c) => sum + c.definition.count, 0);

  function toggleSkill(choiceId: string, optionId: string, count: number) {
    setSkillSelections(prev => {
      const cur = prev[choiceId] ?? [];
      if (cur.includes(optionId)) return { ...prev, [choiceId]: cur.filter(o => o !== optionId) };
      if (cur.length >= count) return prev;
      return { ...prev, [choiceId]: [...cur, optionId] };
    });
  }

  function confirmSkillChoice(choiceId: string) {
    if (!rules || !onEntityUpdate) return;
    const sel = skillSelections[choiceId] ?? [];
    const choice = entity.choices.find(c => c.id === choiceId);
    // resolveChoice() only resolves against a literal pool array — substitute
    // in the resolved 'all' skill list first, same as the creation-time
    // resolver in app/creation/skills.tsx does.
    const target =
      choice?.definition.pool === 'all'
        ? {
            ...entity,
            choices: entity.choices.map(c => (c.id === choiceId ? { ...c, definition: { ...c.definition, pool: allSkillOptions() } } : c)),
          }
        : entity;
    try {
      onEntityUpdate(resolveChoice(target, choiceId, sel, rules));
      setSkillSelections(prev => ({ ...prev, [choiceId]: [] }));
    } catch (e) {
      Alert.alert('Could not resolve choice', e instanceof Error ? e.message : String(e));
    }
  }

  if (pendingChoices.length === 0) return null;
  return (
    <CollapsibleGroup title={`Pending choices (${pendingChoices.length})`}>
      {pendingChoices.map(c => {
        const def = c.definition;
        const isSkill = def.kind === 'skill' && (Array.isArray(def.pool) || def.pool === 'all');
        const skillPool =
          def.pool === 'all'
            ? allSkillOptions()
            : Array.isArray(def.pool)
              ? (def.pool as { id: string; label: string; value: unknown }[])
              : [];
        const sel = skillSelections[c.id] ?? [];

        // SPELL-ACCUMULATION-2: only the first unresolved choice in each
        // group (cantrip / known-spell) renders a row — the rest are
        // folded into that row's aggregated count and resolved via the
        // same modal's chaining, never shown individually.
        // A spell choice with its own pool rules (Magical Secrets, Blessed Warrior, Pact of the Tome, Mystic
        // Arcanum) is never folded into the class's cantrip/spell groups: it keeps its own row.
        const ownSpellPool = def.kind === 'spell' && !!def.spellFilter;
        if (def.kind === 'spell' && !ownSpellPool && c.id !== cantripPrimaryId && c.id !== knownSpellPrimaryId) {
          return null;
        }
        const isCantripGroup = def.kind === 'spell' && !ownSpellPool && c.id === cantripPrimaryId;
        const spellGroupTotal = isCantripGroup ? cantripPendingTotal : knownSpellPendingTotal;
        // spellProgressFor is the same authoritative done/total calculation
        // app/creation/spells.tsx's "Selected X/Y" header uses — reused here
        // so the sheet and creation flow report identical entitlement math,
        // not a second display-only calculation (item 23's own rule).
        const spellProgress = def.kind === 'spell' && !ownSpellPool ? spellProgressFor(entity) : null;
        const spellGroupProgress = isCantripGroup ? spellProgress?.cantrips : spellProgress?.spells;
        const spellGroupPrompt =
          def.kind === 'spell' && spellGroupProgress
            ? `Selected ${spellGroupProgress.done} / ${spellGroupProgress.total} ${isCantripGroup ? 'cantrips' : 'known spells'}.`
            : def.prompt;

        return (
          <View key={c.id} style={styles.pendingRow}>
            <Text style={styles.pendingPrompt}>{spellGroupPrompt}</Text>
            {def.kind === 'spell' && !ownSpellPool ? (
              <Text style={styles.pendingMeta}>
                {(isCantripGroup ? cantripPending : knownSpellPending).length > 1
                  ? `Across levels ${(isCantripGroup ? cantripPending : knownSpellPending).map(x => x.grantedAt).join(', ')}`
                  : `From level ${c.grantedAt}`}{' '}
                · pick {spellGroupTotal} total
              </Text>
            ) : (
              <Text style={styles.pendingMeta}>
                From level {c.grantedAt} · pick {def.count}
              </Text>
            )}

            {def.kind === 'asi' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => setAsiChoiceOpen(c.id)}
              >
                <Text style={styles.resolveBtnTxt}>
                  Resolve — ASI or Feat{asiPendingCount > 1 ? ` (${asiPendingCount} pending)` : ''} →
                </Text>
              </Pressable>
            )}

            {def.kind === 'subclass' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => setSubclassChoiceOpen(c.id)}
              >
                <Text style={styles.resolveBtnTxt}>Resolve — Choose {def.subclassLabel ?? 'Subclass'} →</Text>
              </Pressable>
            )}

            {def.kind === 'infusion' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => setInfusionChoiceOpen(c.id)}
              >
                <Text style={styles.resolveBtnTxt}>Resolve — Learn Infusions →</Text>
              </Pressable>
            )}

            {def.kind === 'feature_pool' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => setPoolChoiceOpen(c.id)}
              >
                <Text style={styles.resolveBtnTxt}>Resolve — Choose →</Text>
              </Pressable>
            )}

            {def.kind === 'spell' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => setSpellChoiceOpen(c.id)}
              >
                <Text style={styles.resolveBtnTxt}>
                  Resolve — Choose {def.spellFilter?.label ?? (def.id.includes('cantrip') ? 'Cantrips' : 'Spells')} →
                </Text>
              </Pressable>
            )}

            {def.kind === 'expertise' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => {
                  setRepeatedChoiceError(null);
                  setExpertiseChoiceOpen(c.id);
                }}
              >
                <Text style={styles.resolveBtnTxt}>Resolve — Choose Expertise →</Text>
              </Pressable>
            )}

            {def.kind === 'tool' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => {
                  setRepeatedChoiceError(null);
                  setToolChoiceOpen(c.id);
                }}
              >
                <Text style={styles.resolveBtnTxt}>Resolve — Choose Tool Proficiency →</Text>
              </Pressable>
            )}

            {def.kind === 'language' && (
              <Pressable
                style={[styles.resolveBtn, !canResolve && styles.resolveBtnDisabled]}
                disabled={!canResolve}
                onPress={() => {
                  setRepeatedChoiceError(null);
                  setLanguageChoiceOpen(c.id);
                }}
              >
                <Text style={styles.resolveBtnTxt}>Resolve — Choose Language →</Text>
              </Pressable>
            )}

            {isSkill && (
              <>
                <View style={styles.chipRow}>
                  {skillPool.map(opt => {
                    const selected = sel.includes(opt.id);
                    const skillName = String(opt.value);
                    const alreadyTrained = entity.skills.skills[skillName as keyof typeof entity.skills.skills]?.trained === true;
                    return (
                      <Pressable
                        key={opt.id}
                        style={[styles.chip, selected && styles.chipSelected, alreadyTrained && styles.chipDisabled]}
                        disabled={alreadyTrained || !canResolve}
                        onPress={() => toggleSkill(c.id, opt.id, def.count)}
                      >
                        <Text style={[styles.chipTxt, selected && styles.chipTxtSelected]}>
                          {opt.label}
                          {skillAbilityTag(skillName) ? ` (${skillAbilityTag(skillName)})` : ''}
                          {alreadyTrained ? ' ✓' : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Pressable
                  style={[styles.resolveBtn, (sel.length !== def.count || !canResolve) && styles.resolveBtnDisabled]}
                  disabled={sel.length !== def.count || !canResolve}
                  onPress={() => confirmSkillChoice(c.id)}
                >
                  <Text style={styles.resolveBtnTxt}>
                    Confirm ({sel.length}/{def.count})
                  </Text>
                </Pressable>
              </>
            )}

            {def.kind !== 'asi' &&
              def.kind !== 'subclass' &&
              def.kind !== 'infusion' &&
              def.kind !== 'feature_pool' &&
              def.kind !== 'spell' &&
              def.kind !== 'expertise' &&
              def.kind !== 'tool' &&
              def.kind !== 'language' &&
              !isSkill && (
                // CHOICE-EXPANSION-1 item 17/16: a genuinely unsupported kind
                // (e.g. 'custom', which carries no structured meaning
                // anywhere in this schema today — see leveling.ts's
                // canAutoResolve/resolveChoice) stays visible here rather
                // than disappearing; validateEntity also surfaces it as an
                // 'unresolved_choice_kind' Issue (header badge), so it isn't
                // ONLY this one line of text.
                <Text style={styles.pendingNote}>
                  This choice type ("{def.kind}") has no in-app picker yet — resolve it with your DM for now. Nothing has been silently
                  skipped.
                </Text>
              )}
          </View>
        );
      })}
    </CollapsibleGroup>
  );
}
