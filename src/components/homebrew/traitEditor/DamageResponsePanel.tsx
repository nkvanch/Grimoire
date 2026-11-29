import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { COMMON_DAMAGE_TYPES, IMMUNITY_CONDITIONS } from '../../../content/traitCompiler';
import { Colors } from '../../../theme';
import { styles } from '../traitEditorStyles';

/** Panels for the "Damage Response" effect kinds: resistance, immunity, vulnerability, condition immunity. */
export function DamageResponsePanel({ trait, set }: { trait: DraftTrait; set: (patch: Partial<DraftTrait>) => void }) {
  return (
    <>
      {trait.effectKind === 'condition_immunity' && (
        <View style={styles.effectPanel}>
          <View style={styles.chipWrap}>
            {IMMUNITY_CONDITIONS.map(c => (
              <Pressable
                key={c.key}
                style={[styles.chip, (trait.conditionImmunityTarget ?? '') === c.key && styles.chipActive]}
                onPress={() => set({ conditionImmunityTarget: c.key })}
              >
                <Text style={[styles.chipTxt, (trait.conditionImmunityTarget ?? '') === c.key && styles.chipTxtActive]}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.effectNote}>The character can't be given this condition (the app refuses to apply it).</Text>
        </View>
      )}

      {(trait.effectKind === 'damage_resistance' ||
        trait.effectKind === 'damage_immunity' ||
        trait.effectKind === 'damage_vulnerability') && (
        <View style={styles.effectPanel}>
          <Text style={styles.inlineLabel}>Damage type</Text>
          <TextInput
            style={styles.input}
            value={trait.damageType}
            onChangeText={v => set({ damageType: v })}
            placeholder="Search or type your own — e.g. fire"
            placeholderTextColor={Colors.textDim}
          />
          {(() => {
            const q = trait.damageType.trim().toLowerCase();
            const matches =
              q.length >= 1
                ? COMMON_DAMAGE_TYPES.filter(n => n.includes(q) && n !== trait.damageType).slice(0, 13)
                : COMMON_DAMAGE_TYPES.filter(n => n !== trait.damageType);
            return (
              <View style={styles.chipWrap}>
                {matches.map(name => (
                  <Pressable key={name} style={styles.chip} onPress={() => set({ damageType: name })}>
                    <Text style={styles.chipTxt}>{name}</Text>
                  </Pressable>
                ))}
              </View>
            );
          })()}
        </View>
      )}
    </>
  );
}
