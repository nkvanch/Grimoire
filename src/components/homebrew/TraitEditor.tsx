// src/components/homebrew/TraitEditor.tsx
// Shared "trait/feature effect" authoring UI — originally built inside
// app/homebrew/race-builder.tsx for racial traits, extracted so class-builder,
// subrace-builder, and subclass-builder can all author real mechanical effects
// (ability score bonus, skill/tool proficiency, advantage/disadvantage, sense,
// movement, limited-use resource ability) instead of flavor-text-only fields.
// The actual compilation logic (buildTraitFeature, buildSubrace, etc.) lives
// in src/content/traitCompiler.ts — a plain-TS module with zero React/RN
// imports, so src/content/classes/progressions.ts (the class progression
// compiler) can use it without pulling UI code into the content layer. This
// file re-exports that logic alongside the React components that edit it.
import { useState } from 'react';
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { ScrollView } from '../Lists';
import { Pressable, TextInput } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { DraftTrait, TraitEffectKind } from '../../engine/types';
import {
  ABILITIES, SENSE_TYPES, MOVE_TYPES, traitSkills, ACTION_TYPES, RECHARGE_TYPES,
  COMMON_TOOLS, COMMON_DAMAGE_TYPES, SPEED_ZEROING_CONDITIONS,
  toId, disambiguateId, newDraftTrait, buildTraitFeature, newDraftSubrace, buildSubrace,
  STAT_BONUS_TARGETS, EFFECT_KIND_LABELS,
} from '../../content/traitCompiler';
import type { MoveType, DraftSubrace } from '../../content/traitCompiler';
import { SafeBottomView } from '../SafeBottomView';
import { TraitAdvancedEditor } from './TraitAdvancedEditor';
import type { ResourceChoice } from '../../content/classes/knownResources';
import { Colors, Spacing } from '../../theme';
import { NAME_INPUT } from '../nameInput';
import { styles } from './traitEditorStyles';
import { RaiseResourceEditor } from './TraitFieldEditors';
import { useSpellGrantSearch } from './traitEditor/useSpellGrantSearch';
import { EffectKindPicker } from './traitEditor/EffectKindPicker';
import { StatEffectPanel } from './traitEditor/StatEffectPanel';
import { ProficiencyEffectPanel } from './traitEditor/ProficiencyEffectPanel';
import { DamageResponsePanel } from './traitEditor/DamageResponsePanel';
import { AdvantagePanel } from './traitEditor/AdvantagePanel';
import { SenseMovementPanel } from './traitEditor/SenseMovementPanel';
import { SpellGrantPanel } from './traitEditor/SpellGrantPanel';
import { LimitedUsePanel } from './traitEditor/LimitedUsePanel';

export {
  ABILITIES, SENSE_TYPES, MOVE_TYPES, traitSkills, ACTION_TYPES, RECHARGE_TYPES,
  COMMON_TOOLS, COMMON_DAMAGE_TYPES, SPEED_ZEROING_CONDITIONS,
  toId, disambiguateId, newDraftTrait, buildTraitFeature, newDraftSubrace, buildSubrace, EFFECT_KIND_LABELS,
};
export type { MoveType, DraftSubrace };

export function TraitEditorModal({ trait, visible, onChange, onDone, onDelete, excludeKinds, resourceChoices, allowRaise, onItem }: {
  trait: DraftTrait | null;
  visible: boolean;
  onChange: (t: DraftTrait) => void;
  onDone: () => void;
  onDelete: () => void;
  /**
   * Hides effect kinds the caller's content type has no path for. E.g. a
   * Feat only ever applies ONE Feature (no resource/extra-feature carrying
   * path — see leveling.ts's applyFeatToEntity), so 'resource_ability' and
   * 'spell_grant' (which buildTraitFeature can return a resource/extra
   * Features for) would silently drop that part of the effect if offered.
   */
  excludeKinds?: TraitEffectKind[];
  /** Resources this feature may spend from or raise: the class's own pools and pools other features in this build create. */
  resourceChoices?: ResourceChoice[];
  /** The effect goes on an item (an infusion), so it can change that item. */
  onItem?: boolean;
  /** Offer "raises a resource at this level" (class and subclass features, where the trait has a level). */
  allowRaise?: boolean;
}) {
  // Hooks must run unconditionally every render (this component instance
  // stays mounted while `trait` toggles null <-> non-null as the caller
  // opens/closes different traits) — so these live above the early return.
  const spellSearch = useSpellGrantSearch();

  if (!trait) return null;
  const set = (patch: Partial<DraftTrait>) => onChange({ ...trait, ...patch });
  // The trait's own pool is never offered to itself.
  const choices = (resourceChoices ?? []).filter(c => c.id !== `local:${trait.localId}`);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        {/* SCROLL-TOUCH-1: backdrop is a sibling, not an ancestor, of the sheet (see TabInventory AddItemModal) */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessible={false} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ width: '100%' }}>
        <View style={styles.traitModalSheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.traitModalTitle}>{trait.name}</Text>

            <Text style={styles.fieldLabel}>Description (optional)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={trait.description}
              onChangeText={v => set({ description: v })}
              placeholder="What this trait does, in your own words…"
              placeholderTextColor={Colors.textDim}
              multiline textAlignVertical="top"
            />

            <EffectKindPicker trait={trait} set={set} excludeKinds={excludeKinds} />
            <StatEffectPanel trait={trait} set={set} onItem={onItem} />
            <ProficiencyEffectPanel trait={trait} set={set} />
            <DamageResponsePanel trait={trait} set={set} />
            <AdvantagePanel trait={trait} set={set} />
            <SenseMovementPanel trait={trait} set={set} />
            <SpellGrantPanel trait={trait} set={set} search={spellSearch} />
            <LimitedUsePanel trait={trait} set={set} choices={choices} />

            {allowRaise && <RaiseResourceEditor trait={trait} set={set} choices={choices} />}

            <TraitAdvancedEditor trait={trait} set={set} />

            <SafeBottomView>
              <View style={styles.traitModalBtnRow}>
                <Pressable style={styles.traitDeleteBtn} onPress={onDelete}>
                  <Text style={styles.traitDeleteTxt}>Delete Trait</Text>
                </Pressable>
                <Pressable style={styles.traitDoneBtn} onPress={onDone}>
                  <Text style={styles.traitDoneTxt}>Done</Text>
                </Pressable>
              </View>
            </SafeBottomView>
          </ScrollView>
        </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

// ── Trait list + add-by-name flow ─────────────────────────────────────────────

export function TraitListEditor({ traits, onChange, excludeKinds }: {
  traits: DraftTrait[];
  onChange: (traits: DraftTrait[]) => void;
  /** Forwarded to the per-trait TraitEditorModal — see its own doc comment. */
  excludeKinds?: TraitEffectKind[];
}) {
  const [newName, setNewName] = useState('');
  const [openTraitId, setOpenTraitId] = useState<string | null>(null);

  function addTrait() {
    const name = newName.trim();
    if (!name) return;
    const t = newDraftTrait(name);
    onChange([...traits, t]);
    setNewName('');
    setOpenTraitId(t.localId); // auto-open the editor — "description page should pop out"
  }

  function updateTrait(t: DraftTrait) {
    onChange(traits.map(x => x.localId === t.localId ? t : x));
  }
  function deleteTrait(localId: string) {
    onChange(traits.filter(x => x.localId !== localId));
    setOpenTraitId(null);
  }

  const openTrait = traits.find(t => t.localId === openTraitId) ?? null;

  return (
    <View style={{ gap: Spacing.xs }}>
      {traits.map(t => (
        <Pressable key={t.localId} style={styles.traitCard} onPress={() => setOpenTraitId(t.localId)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.traitCardName}>{t.name}</Text>
            <Text style={styles.traitCardMeta}>
              {(t.effectKind === 'none' ? (t.mechanicsSummary ?? 'Flavor only') :
               t.effectKind === 'ability_score' ? `+${t.abilityAmount || 0} ${t.abilityTarget.toUpperCase()}` :
               t.effectKind === 'unarmored_defense' ? `AC = ${t.unarmoredBase} + ${t.unarmoredAbilities.map(a => a.toUpperCase()).join('+') || '—'}` :
               t.effectKind === 'ac_bonus' ? `AC ${parseInt(t.acBonusAmount, 10) >= 0 ? '+' : ''}${t.acBonusAmount || 0}` :
               t.effectKind === 'skill_proficiency' ? `${t.skillExpertise ? 'Expertise' : 'Proficiency'}: ${t.skillTarget}` :
               t.effectKind === 'tool_proficiency' ? `Proficiency: ${t.toolName || '(unnamed tool)'}` :
               t.effectKind === 'advantage_disadvantage' ? `${t.advDirection === 'advantage' ? 'Advantage' : 'Disadvantage'}: ${t.advTarget || '(unspecified)'}` :
               t.effectKind === 'sense' ? `${t.senseType} ${t.senseRange}ft` :
               t.effectKind === 'movement' ? `${t.moveType} ${t.moveRange}ft` :
               t.effectKind === 'movement_condition' ? `Immune to slow from ${t.moveCondTargets.length} condition${t.moveCondTargets.length !== 1 ? 's' : ''}` :
               t.effectKind === 'damage_resistance' ? `Resist ${t.damageType || '(unspecified)'}` :
               t.effectKind === 'damage_immunity' ? `Immune to ${t.damageType || '(unspecified)'}` :
               t.effectKind === 'damage_vulnerability' ? `Vulnerable to ${t.damageType || '(unspecified)'}` :
               t.effectKind === 'spell_grant' ? `${t.spellGrantCantripId ? '1 cantrip' : '0 cantrips'} + ${t.spellGrants.length} leveled spell${t.spellGrants.length !== 1 ? 's' : ''}` :
               t.effectKind === 'stat_bonus' ? `${STAT_BONUS_TARGETS.find(s => s.key === (t.statTarget ?? 'speed'))?.label ?? 'Stat'}: ${t.statOperation === 'scale' ? '×' : t.statOperation === 'set' ? '= ' : (parseFloat(t.statAmount ?? '') >= 0 ? '+' : '')}${t.statAmount ?? ''}` :
               t.effectKind === 'gear_proficiency' ? `Proficiency: ${(t.gearName ?? '') || '(unset)'} ${t.gearKind === 'weapon' ? 'weapons' : 'armor'}` :
               t.effectKind === 'condition_immunity' ? `Immune to ${t.conditionImmunityTarget || '(unset)'}` :
               `${t.uses}/${t.recharge === 'other' ? (t.rechargeOther || 'other') : t.recharge === 'short_rest' ? 'short rest' : 'long rest'}`)
               + (t.limitedUse && t.effectKind !== 'resource_ability' && t.effectKind !== 'spell_grant'
                   ? ` · ${t.uses}/${t.recharge === 'other' ? (t.rechargeOther || 'other') : t.recharge === 'short_rest' ? 'short rest' : 'long rest'}`
                   : '')}
            </Text>
          </View>
          <Text style={styles.traitCardCaret}>{'>'}</Text>
        </Pressable>
      ))}
      <View style={styles.senseInputRow}>
        <TextInput {...NAME_INPUT}
          style={[styles.input, { flex: 1 }]}
          value={newName}
          onChangeText={setNewName}
          placeholder="Name, e.g. Steady Gait"
          placeholderTextColor={Colors.textDim}
          onSubmitEditing={addTrait}
        />
        <Pressable style={styles.senseAddBtn} onPress={addTrait}>
          <Text style={styles.senseAddTxt}>Add</Text>
        </Pressable>
      </View>

      <TraitEditorModal
        trait={openTrait}
        visible={!!openTrait}
        onChange={updateTrait}
        onDone={() => setOpenTraitId(null)}
        onDelete={() => openTrait && deleteTrait(openTrait.localId)}
        excludeKinds={excludeKinds}
      />
    </View>
  );
}
