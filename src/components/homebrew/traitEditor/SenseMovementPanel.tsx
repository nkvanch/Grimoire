import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { SENSE_TYPES, MOVE_TYPES, SPEED_ZEROING_CONDITIONS } from '../../../content/traitCompiler';
import { Colors } from '../../../theme';
import { styles } from '../traitEditorStyles';

/** Panels for the "Senses & Movement" effect kinds: a sense, a movement type, movement conditions. */
export function SenseMovementPanel({ trait, set }: { trait: DraftTrait; set: (patch: Partial<DraftTrait>) => void }) {
  return (
    <>
      {trait.effectKind === 'sense' && (
        <View style={styles.effectPanel}>
          <View style={styles.chipWrap}>
            {SENSE_TYPES.map(s => (
              <Pressable
                key={s.key}
                style={[styles.chip, trait.senseType === s.key && styles.chipActive]}
                onPress={() => set({ senseType: s.key })}
              >
                <Text style={[styles.chipTxt, trait.senseType === s.key && styles.chipTxtActive]}>{s.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Range (ft):</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.senseRange}
              onChangeText={v => set({ senseRange: v })}
              keyboardType="number-pad"
            />
          </View>
        </View>
      )}

      {trait.effectKind === 'movement' && (
        <View style={styles.effectPanel}>
          <View style={styles.chipWrap}>
            {MOVE_TYPES.map(m => (
              <Pressable
                key={m.key}
                style={[styles.chip, trait.moveType === m.key && styles.chipActive]}
                onPress={() => set({ moveType: m.key })}
              >
                <Text style={[styles.chipTxt, trait.moveType === m.key && styles.chipTxtActive]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Speed (ft):</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.moveRange}
              onChangeText={v => set({ moveRange: v })}
              keyboardType="number-pad"
            />
          </View>
        </View>
      )}

      {trait.effectKind === 'movement_condition' && (
        <View style={styles.effectPanel}>
          <Text style={styles.inlineLabel}>Immune to being slowed by</Text>
          <View style={styles.chipWrap}>
            {SPEED_ZEROING_CONDITIONS.map(c => {
              const active = trait.moveCondTargets.includes(c.key);
              return (
                <Pressable
                  key={c.key}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() =>
                    set({
                      moveCondTargets: active ? trait.moveCondTargets.filter(x => x !== c.key) : [...trait.moveCondTargets, c.key],
                    })
                  }
                >
                  <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.inlineLabel}>Flavor note (not mechanically enforced)</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={trait.moveCondFlavor}
            onChangeText={v => set({ moveCondFlavor: v })}
            placeholder="e.g. ignores difficult terrain"
            placeholderTextColor={Colors.textDim}
            multiline
            textAlignVertical="top"
          />
          <Text style={styles.effectNote}>
            The chips above are real and enforced (your speed won't drop to 0 from those conditions). Difficult terrain and similar movement
            rules aren't tracked anywhere in the engine, so a note about them here is reminder-only, same honest tradeoff as "Flavor only"
            traits elsewhere in this app.
          </Text>
        </View>
      )}
    </>
  );
}
