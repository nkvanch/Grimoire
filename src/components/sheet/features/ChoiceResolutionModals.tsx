import { View, Text } from 'react-native';
import { Pressable } from '../../AccessibleControls';
import { Modal } from '../../AppModal';
import { Entity, CampaignRules, ChoiceState } from '../../../engine/types';
import {
  applyExpertiseChoiceToEntity,
  applyToolChoiceToEntity,
  applyLanguageChoiceToEntity,
} from '../../../engine/levelingProficiencyChoices';
import { eligibleExpertiseOptions, eligibleToolOptions, eligibleLanguageOptions } from '../../../engine/choiceEligibility';
import { AsiFeatPicker } from '../../AsiFeatPicker';
import { SubclassPicker } from '../../SubclassPicker';
import { InfusionPicker } from '../../InfusionPicker';
import { FeaturePoolPicker } from '../../FeaturePoolPicker';
import { SpellChoicePicker } from '../../SpellChoicePicker';
import { RepeatedChoicePicker, RepeatedChoiceOption } from '../../RepeatedChoicePicker';
import { groupPendingSpellChoices } from '../../../content/creationProgress';
import { languageGroupLabels, languageGroups, toolGroupLabels, toolGroups } from '../../../content/vocabulary';
import { styles } from '../tabFeaturesStyles';
import { ChoicePickers } from './useChoicePickers';

// The picker modals the PENDING CHOICES rows open, one per choice kind.
export function ChoiceResolutionModals({
  entity,
  rules,
  onEntityUpdate,
  pendingChoices,
  spellGroups,
  pickers,
}: {
  entity: Entity;
  rules?: CampaignRules;
  onEntityUpdate?: (updated: Entity, label?: string) => void;
  pendingChoices: ChoiceState[];
  spellGroups: ReturnType<typeof groupPendingSpellChoices>;
  pickers: ChoicePickers;
}) {
  const {
    asiChoiceOpen,
    setAsiChoiceOpen,
    subclassChoiceOpen,
    setSubclassChoiceOpen,
    infusionChoiceOpen,
    setInfusionChoiceOpen,
    poolChoiceOpen,
    setPoolChoiceOpen,
    spellChoiceOpen,
    setSpellChoiceOpen,
    expertiseChoiceOpen,
    setExpertiseChoiceOpen,
    toolChoiceOpen,
    setToolChoiceOpen,
    languageChoiceOpen,
    setLanguageChoiceOpen,
    repeatedChoiceError,
    setRepeatedChoiceError,
  } = pickers;
  const { cantripPending, knownSpellPending } = spellGroups;
  return (
    <>
      {/* ASI / Feat resolution modal — REPEATED-CHOICE-1: chains through every
          remaining pending 'asi' choice instead of closing after one, so a
          character with N outstanding ASI/feat entitlements (e.g. direct
          high-level creation) resolves all of them in one continuous flow. */}
      <Modal visible={asiChoiceOpen !== null} animationType="slide" onRequestClose={() => setAsiChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === asiChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setAsiChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            const remainingAfterThis = pendingChoices.filter(c => c.definition.kind === 'asi' && c.id !== ch.id).length;
            return (
              <AsiFeatPicker
                entity={entity}
                choice={ch}
                rules={rules}
                onClose={() => setAsiChoiceOpen(null)}
                onResolved={(updated, label) => {
                  onEntityUpdate(updated, label);
                  const next = updated.choices.find(c => !c.resolved && c.definition.kind === 'asi');
                  setAsiChoiceOpen(next ? next.id : null);
                }}
                progressNote={
                  remainingAfterThis > 0
                    ? `${remainingAfterThis} more ASI/feat choice${remainingAfterThis === 1 ? '' : 's'} after this one`
                    : undefined
                }
                browseStateKey="feat:levelup"
              />
            );
          })()}
        </View>
      </Modal>

      {/* Subclass resolution modal */}
      <Modal visible={subclassChoiceOpen !== null} animationType="slide" onRequestClose={() => setSubclassChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === subclassChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setSubclassChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            return (
              <SubclassPicker
                entity={entity}
                choice={ch}
                rules={rules}
                onClose={() => setSubclassChoiceOpen(null)}
                onResolved={updated => {
                  onEntityUpdate(updated);
                  setSubclassChoiceOpen(null);
                }}
              />
            );
          })()}
        </View>
      </Modal>

      {/* Infusion resolution modal */}
      <Modal visible={infusionChoiceOpen !== null} animationType="slide" onRequestClose={() => setInfusionChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === infusionChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setInfusionChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            return (
              <InfusionPicker
                entity={entity}
                choice={ch}
                rules={rules}
                onClose={() => setInfusionChoiceOpen(null)}
                beforeCreate={() => setInfusionChoiceOpen(null)}
                onResolved={updated => {
                  onEntityUpdate(updated);
                  setInfusionChoiceOpen(null);
                }}
              />
            );
          })()}
        </View>
      </Modal>

      <Modal visible={poolChoiceOpen !== null} animationType="slide" onRequestClose={() => setPoolChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === poolChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setPoolChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            return (
              <FeaturePoolPicker
                entity={entity}
                choice={ch}
                rules={rules}
                onClose={() => setPoolChoiceOpen(null)}
                beforeCreate={() => setPoolChoiceOpen(null)}
                onResolved={updated => {
                  onEntityUpdate(updated);
                  setPoolChoiceOpen(null);
                }}
              />
            );
          })()}
        </View>
      </Modal>

      {/* Spell-choice resolution modal (known-spell casters gaining spells/cantrips on level-up) */}
      <Modal visible={spellChoiceOpen !== null} animationType="slide" onRequestClose={() => setSpellChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === spellChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setSpellChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            // SPELL-ACCUMULATION-2: chains through every remaining unresolved
            // choice in the SAME group (cantrip vs known-spell) as the one
            // just resolved — same "stay open, resolve one at a time" shape
            // as the ASI modal's REPEATED-CHOICE-1 chaining above, scoped to
            // one group so a cantrip pick never auto-opens a known-spell pick.
            const wasCantripChoice = ch.definition.id.includes('cantrip');
            const wasOwnPool = !!ch.definition.spellFilter;
            const remainingInGroup = wasOwnPool
              ? 0
              : (wasCantripChoice ? cantripPending : knownSpellPending).filter(c => c.id !== ch.id).length;
            return (
              <SpellChoicePicker
                entity={entity}
                choice={ch}
                rules={rules}
                onClose={() => setSpellChoiceOpen(null)}
                onResolved={updated => {
                  onEntityUpdate(updated);
                  const next = wasOwnPool
                    ? undefined
                    : updated.choices.find(
                        c =>
                          !c.resolved &&
                          c.definition.kind === 'spell' &&
                          !c.definition.spellFilter &&
                          c.definition.id.includes('cantrip') === wasCantripChoice,
                      );
                  setSpellChoiceOpen(next ? next.id : null);
                }}
                progressNote={
                  remainingInGroup > 0
                    ? `${remainingInGroup} more ${wasCantripChoice ? 'cantrip' : 'spell'} choice${remainingInGroup === 1 ? '' : 's'} after this one`
                    : undefined
                }
              />
            );
          })()}
        </View>
      </Modal>

      {/* Expertise resolution modal — item 3: eligible pool is skills the
          character is CURRENTLY trained in and not already expert in,
          computed live here (not inferred from display strings), further
          intersected with the choice's own literal pool if it has one
          (a restricted "choose 2 of these 3" Expertise grant). */}
      <Modal visible={expertiseChoiceOpen !== null} animationType="slide" onRequestClose={() => setExpertiseChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === expertiseChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setExpertiseChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            const options: RepeatedChoiceOption[] = eligibleExpertiseOptions(entity, ch.definition.pool);
            return (
              <RepeatedChoicePicker
                heading="Choose Expertise"
                prompt={ch.definition.prompt}
                requiredCount={ch.definition.count}
                options={options}
                searchable={false}
                emptyMessage="No eligible skills right now — Expertise requires existing proficiency. Resolve any pending skill-proficiency choices first."
                commitLabel={n => `Grant Expertise in ${n} Skill${n !== 1 ? 's' : ''} →`}
                error={repeatedChoiceError}
                onClose={() => setExpertiseChoiceOpen(null)}
                onCommit={sel => {
                  try {
                    onEntityUpdate(applyExpertiseChoiceToEntity(entity, ch.id, sel, rules));
                    setExpertiseChoiceOpen(null);
                  } catch (e) {
                    setRepeatedChoiceError(e instanceof Error ? e.message : String(e));
                  }
                }}
              />
            );
          })()}
        </View>
      </Modal>

      {/* Tool-proficiency resolution modal — grouped by ToolCategory, searchable
          (item 8: large registry). A restricted literal pool narrows the
          registry to just those options (item 12: filters only narrow the
          legal pool, never broaden it). */}
      <Modal visible={toolChoiceOpen !== null} animationType="slide" onRequestClose={() => setToolChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === toolChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setToolChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            const options: RepeatedChoiceOption[] = eligibleToolOptions(entity, ch.definition.pool);
            return (
              <RepeatedChoicePicker
                heading="Choose Tool Proficiency"
                prompt={ch.definition.prompt}
                requiredCount={ch.definition.count}
                options={options}
                groupLabels={toolGroupLabels()}
                groupOrder={toolGroups()}
                emptyMessage="No eligible tools right now — you may already be proficient with everything in this choice's pool."
                commitLabel={n => `Grant Proficiency in ${n} Tool${n !== 1 ? 's' : ''} →`}
                error={repeatedChoiceError}
                onClose={() => setToolChoiceOpen(null)}
                onCommit={sel => {
                  try {
                    onEntityUpdate(applyToolChoiceToEntity(entity, ch.id, sel, rules));
                    setToolChoiceOpen(null);
                  } catch (e) {
                    setRepeatedChoiceError(e instanceof Error ? e.message : String(e));
                  }
                }}
              />
            );
          })()}
        </View>
      </Modal>

      {/* Language resolution modal — grouped by LanguageCategory. Secret
          languages (Thieves' Cant, Druidic) are excluded from the default
          'all'-sentinel pool (item 13) but remain selectable when a choice's
          own literal pool explicitly includes them. */}
      <Modal visible={languageChoiceOpen !== null} animationType="slide" onRequestClose={() => setLanguageChoiceOpen(null)}>
        <View style={styles.asiModalRoot}>
          {(() => {
            const ch = entity.choices.find(c => c.id === languageChoiceOpen && !c.resolved);
            if (!ch || !rules || !onEntityUpdate) {
              return (
                <View style={styles.asiDone}>
                  <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
                  <Pressable style={styles.resolveBtn} onPress={() => setLanguageChoiceOpen(null)}>
                    <Text style={styles.resolveBtnTxt}>Close</Text>
                  </Pressable>
                </View>
              );
            }
            const options: RepeatedChoiceOption[] = eligibleLanguageOptions(entity, ch.definition.pool);
            return (
              <RepeatedChoicePicker
                heading="Choose Languages"
                prompt={ch.definition.prompt}
                requiredCount={ch.definition.count}
                options={options}
                groupLabels={languageGroupLabels()}
                groupOrder={languageGroups()}
                emptyMessage="No eligible languages right now — you may already know everything in this choice's pool."
                commitLabel={n => `Learn ${n} Language${n !== 1 ? 's' : ''} →`}
                error={repeatedChoiceError}
                onClose={() => setLanguageChoiceOpen(null)}
                onCommit={sel => {
                  try {
                    onEntityUpdate(applyLanguageChoiceToEntity(entity, ch.id, sel, rules));
                    setLanguageChoiceOpen(null);
                  } catch (e) {
                    setRepeatedChoiceError(e instanceof Error ? e.message : String(e));
                  }
                }}
              />
            );
          })()}
        </View>
      </Modal>
    </>
  );
}
