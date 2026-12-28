import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { ABILITIES, STAT_BONUS_TARGETS, STAT_OP_LABELS } from '../../../content/traitCompiler';
import { Colors } from '../../../theme';
import { styles } from '../traitEditorStyles';

/** Panels for the "Stats & Combat" effect kinds: ability score, Unarmored Defense, AC bonus, other stats. */
export function StatEffectPanel({
  trait,
  set,
  onItem = false,
}: {
  trait: DraftTrait;
  set: (patch: Partial<DraftTrait>) => void;
  /** The effect goes on an item, so what changes that item is offered too. */
  onItem?: boolean;
}) {
  return (
    <>
      {trait.effectKind === 'ability_score' && (
        <View style={styles.effectPanel}>
          <View style={styles.chipWrap}>
            {ABILITIES.map(a => (
              <Pressable
                key={a}
                style={[styles.chip, trait.abilityTarget === a && styles.chipActive]}
                onPress={() => set({ abilityTarget: a })}
              >
                <Text style={[styles.chipTxt, trait.abilityTarget === a && styles.chipTxtActive]}>{a.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Bonus:</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.abilityAmount}
              onChangeText={v => set({ abilityAmount: v })}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>
      )}

      {trait.effectKind === 'unarmored_defense' && (
        <View style={styles.effectPanel}>
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Base AC:</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.unarmoredBase}
              onChangeText={v => set({ unarmoredBase: v })}
              keyboardType="number-pad"
            />
          </View>
          <Text style={styles.inlineLabel}>Add these ability modifiers</Text>
          <View style={styles.chipWrap}>
            {ABILITIES.map(a => {
              const active = trait.unarmoredAbilities.includes(a);
              return (
                <Pressable
                  key={a}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() =>
                    set({
                      unarmoredAbilities: active ? trait.unarmoredAbilities.filter(x => x !== a) : [...trait.unarmoredAbilities, a],
                    })
                  }
                >
                  <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{a.toUpperCase()}</Text>
                </Pressable>
              );
            })}
          </View>
          {trait.unarmoredAbilities.map(a => (
            <View key={a} style={styles.rowInline}>
              <Text style={styles.inlineLabel}>{a.toUpperCase()} cap:</Text>
              <TextInput
                style={[styles.input, styles.smallInput]}
                value={trait.unarmoredCaps[a] ?? ''}
                onChangeText={v => set({ unarmoredCaps: { ...trait.unarmoredCaps, [a]: v } })}
                keyboardType="number-pad"
                placeholder="uncapped"
                placeholderTextColor={Colors.textDim}
              />
            </View>
          ))}
          <Text style={styles.effectNote}>
            AC = base + the selected modifiers, each capped if you set one (blank means uncapped) -- e.g. Barbarian's Unarmored Defense is
            10 + DEX + CON, both uncapped.
          </Text>
        </View>
      )}

      {trait.effectKind === 'ac_bonus' && (
        <View style={styles.effectPanel}>
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>AC bonus:</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={trait.acBonusAmount}
              onChangeText={v => set({ acBonusAmount: v })}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <Text style={styles.effectNote}>
            Adds straight to AC on top of whatever's already providing the base -- armor, Unarmored Defense, or the default 10 + DEX. Use a
            negative number for a penalty. For a trait that REPLACES the whole AC formula instead (like Monk's Unarmored Defense itself),
            use "Unarmored Defense (AC formula)" above.
          </Text>
        </View>
      )}

      {trait.effectKind === 'stat_bonus' &&
        (() => {
          const spec = STAT_BONUS_TARGETS.find(s => s.key === (trait.statTarget ?? 'speed')) ?? STAT_BONUS_TARGETS[0];
          const op = spec.ops.includes(trait.statOperation ?? 'add') ? (trait.statOperation ?? 'add') : 'add';
          return (
            <View style={styles.effectPanel}>
              <Text style={styles.inlineLabel}>Which stat</Text>
              <View style={styles.chipWrap}>
                {STAT_BONUS_TARGETS.filter(s => onItem || !s.onItem).map(s => (
                  <Pressable
                    key={s.key}
                    style={[styles.chip, spec.key === s.key && styles.chipActive]}
                    onPress={() =>
                      set({ statTarget: s.key, statOperation: s.ops.includes(trait.statOperation ?? 'add') ? trait.statOperation : 'add' })
                    }
                  >
                    <Text style={[styles.chipTxt, spec.key === s.key && styles.chipTxtActive]}>{s.label}</Text>
                  </Pressable>
                ))}
              </View>
              {spec.key === 'saving_throw' && (
                <View style={styles.chipWrap}>
                  {(['all', ...ABILITIES] as const).map(a => (
                    <Pressable
                      key={a}
                      style={[styles.chip, (trait.statSaveAbility ?? 'all') === a && styles.chipActive]}
                      onPress={() => set({ statSaveAbility: a })}
                    >
                      <Text style={[styles.chipTxt, (trait.statSaveAbility ?? 'all') === a && styles.chipTxtActive]}>
                        {a === 'all' ? 'All saves' : a.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {spec.ops.length > 1 && (
                <View style={styles.chipWrap}>
                  {spec.ops.map(o => (
                    <Pressable key={o} style={[styles.chip, op === o && styles.chipActive]} onPress={() => set({ statOperation: o })}>
                      <Text style={[styles.chipTxt, op === o && styles.chipTxtActive]}>{STAT_OP_LABELS[o]}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <View style={styles.rowInline}>
                <Text style={styles.inlineLabel}>{op === 'scale' ? 'Multiplier:' : op === 'set' ? 'Set to:' : 'Bonus:'}</Text>
                <TextInput
                  style={[styles.input, styles.smallInput]}
                  value={trait.statAmount ?? ''}
                  onChangeText={v => set({ statAmount: v })}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <Text style={styles.effectNote}>
                {op === 'scale'
                  ? 'Multiplies the finished value, after every bonus (2 doubles it, 0.5 halves it, rounded down).'
                  : op === 'set'
                    ? 'Replaces the normal value (the highest "set" wins; bonuses still add on top).'
                    : 'Adds to the stat. Use a negative number for a penalty.'}
              </Text>
            </View>
          );
        })()}
    </>
  );
}
