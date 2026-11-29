import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { ACTION_TYPES, RECHARGE_TYPES } from '../../../content/traitCompiler';
import type { ResourceChoice } from '../../../content/classes/knownResources';
import { Colors } from '../../../theme';
import { styles } from '../traitEditorStyles';
import { RechargeHint, SpendsFromEditor, SaveDcEditor, UsesScalingEditor, ActionTypePicker } from '../TraitFieldEditors';

/**
 * How the trait is used: the "Limited-use ability" panel, or, for every other effect kind except spell grants,
 * the at-will and limited-use toggles that sit under the effect's own panel.
 */
export function LimitedUsePanel({
  trait,
  set,
  choices,
}: {
  trait: DraftTrait;
  set: (patch: Partial<DraftTrait>) => void;
  choices: ResourceChoice[];
}) {
  return (
    <>
      {trait.effectKind === 'resource_ability' && (
        <View style={styles.effectPanel}>
          <Text style={styles.inlineLabel}>Action type</Text>
          <View style={styles.chipWrap}>
            {ACTION_TYPES.map(a => (
              <Pressable
                key={a.key}
                style={[styles.chip, trait.actionType === a.key && styles.chipActive]}
                onPress={() => set({ actionType: a.key })}
              >
                <Text style={[styles.chipTxt, trait.actionType === a.key && styles.chipTxtActive]}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
          {trait.actionType === 'other' && (
            <TextInput
              style={styles.input}
              value={trait.actionTypeOther}
              onChangeText={v => set({ actionTypeOther: v })}
              placeholder="e.g. Reflexive, Special"
              placeholderTextColor={Colors.textDim}
            />
          )}
          <SpendsFromEditor trait={trait} set={set} choices={choices} />
          <Text style={styles.inlineLabel}>Recharges on</Text>
          <View style={styles.chipWrap}>
            {RECHARGE_TYPES.map(r => (
              <Pressable
                key={r.key}
                style={[styles.chip, trait.recharge === r.key && styles.chipActive]}
                onPress={() => set({ recharge: r.key })}
              >
                <Text style={[styles.chipTxt, trait.recharge === r.key && styles.chipTxtActive]}>{r.label}</Text>
              </Pressable>
            ))}
          </View>
          {trait.recharge === 'other' && (
            <TextInput
              style={styles.input}
              value={trait.rechargeOther}
              onChangeText={v => set({ rechargeOther: v })}
              placeholder="e.g. once per encounter"
              placeholderTextColor={Colors.textDim}
            />
          )}
          <RechargeHint recharge={trait.recharge} />
          <SaveDcEditor trait={trait} set={set} />
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Uses per recharge:</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.uses}
              onChangeText={v => set({ uses: v })}
              keyboardType="number-pad"
            />
          </View>
          <UsesScalingEditor trait={trait} set={set} />
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Dice (optional):</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.healDice}
              onChangeText={v => set({ healDice: v })}
              placeholder="e.g. 1d8"
              placeholderTextColor={Colors.textDim}
            />
          </View>
          <Text style={styles.effectNote}>
            Uses a dedicated limited-use pool (like Chi Pulse's "1/rest") rather than literally spending a hit die -- the engine doesn't
            have a generic way for a racial trait to tie into the hit-dice pool specifically, so this is a disclosed simplification, not a
            hidden one.
          </Text>
        </View>
      )}

      {trait.effectKind !== 'resource_ability' && trait.effectKind !== 'spell_grant' && (
        <View style={styles.effectPanel}>
          <Pressable
            style={styles.toggleRow}
            onPress={() => set({ atWill: !trait.atWill, ...(trait.atWill ? {} : { limitedUse: false }) })}
          >
            <View style={[styles.checkbox, trait.atWill && styles.checkboxChecked]} />
            <Text style={styles.toggleTxt}>Usable as an action, with no limit -- a card with nothing to track</Text>
          </Pressable>
          {trait.atWill && !trait.limitedUse && (
            <>
              {!trait.spendsResourceId?.trim() && <ActionTypePicker trait={trait} set={set} />}
              <SaveDcEditor trait={trait} set={set} />
              <Text style={styles.effectNote}>
                Shows as a card you can use as often as the action economy allows, like Cunning Action. The card reminds you of the effect;
                it does not count uses.
              </Text>
            </>
          )}
          {!trait.limitedUse && <SpendsFromEditor trait={trait} set={set} choices={choices} />}
          <Pressable
            style={styles.toggleRow}
            onPress={() => set({ limitedUse: !trait.limitedUse, ...(trait.limitedUse ? {} : { atWill: false }) })}
          >
            <View style={[styles.checkbox, trait.limitedUse && styles.checkboxChecked]} />
            <Text style={styles.toggleTxt}>Limited use -- tracked with a counter, not always-on</Text>
          </Pressable>
          {trait.limitedUse && (
            <>
              <Text style={styles.inlineLabel}>Action type</Text>
              <View style={styles.chipWrap}>
                {ACTION_TYPES.map(a => (
                  <Pressable
                    key={a.key}
                    style={[styles.chip, trait.actionType === a.key && styles.chipActive]}
                    onPress={() => set({ actionType: a.key })}
                  >
                    <Text style={[styles.chipTxt, trait.actionType === a.key && styles.chipTxtActive]}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
              {trait.actionType === 'other' && (
                <TextInput
                  style={styles.input}
                  value={trait.actionTypeOther}
                  onChangeText={v => set({ actionTypeOther: v })}
                  placeholder="e.g. Reflexive, Special"
                  placeholderTextColor={Colors.textDim}
                />
              )}
              <Text style={styles.inlineLabel}>Recharges on</Text>
              <View style={styles.chipWrap}>
                {RECHARGE_TYPES.map(r => (
                  <Pressable
                    key={r.key}
                    style={[styles.chip, trait.recharge === r.key && styles.chipActive]}
                    onPress={() => set({ recharge: r.key })}
                  >
                    <Text style={[styles.chipTxt, trait.recharge === r.key && styles.chipTxtActive]}>{r.label}</Text>
                  </Pressable>
                ))}
              </View>
              {trait.recharge === 'other' && (
                <TextInput
                  style={styles.input}
                  value={trait.rechargeOther}
                  onChangeText={v => set({ rechargeOther: v })}
                  placeholder="e.g. once per encounter"
                  placeholderTextColor={Colors.textDim}
                />
              )}
              <RechargeHint recharge={trait.recharge} />
              <SaveDcEditor trait={trait} set={set} />
              <View style={styles.rowInline}>
                <Text style={styles.inlineLabel}>Uses per recharge:</Text>
                <TextInput
                  style={[styles.input, styles.smallInput]}
                  value={trait.uses}
                  onChangeText={v => set({ uses: v })}
                  keyboardType="number-pad"
                />
              </View>
              <UsesScalingEditor trait={trait} set={set} />
              <Text style={styles.effectNote}>
                Adds a dedicated limited-use pool on top of whichever effect is picked above -- e.g. Resistance + 3/short rest makes it a
                triggered "use it up to 3 times" ability instead of always-on.
              </Text>
            </>
          )}
        </View>
      )}
    </>
  );
}
