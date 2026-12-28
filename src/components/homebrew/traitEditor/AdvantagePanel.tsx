import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { Colors } from '../../../theme';
import { styles } from '../traitEditorStyles';
import { allSkills, skillPickLabel } from '../../../content/vocabulary';

/** Panel for the advantage/disadvantage reminder: direction plus what it applies to. */
export function AdvantagePanel({ trait, set }: { trait: DraftTrait; set: (patch: Partial<DraftTrait>) => void }) {
  if (trait.effectKind !== 'advantage_disadvantage') return null;
  return (
    <View style={styles.effectPanel}>
      <View style={styles.chipWrap}>
        <Pressable
          style={[styles.chip, trait.advDirection === 'advantage' && styles.chipActive]}
          onPress={() => set({ advDirection: 'advantage' })}
        >
          <Text style={[styles.chipTxt, trait.advDirection === 'advantage' && styles.chipTxtActive]}>Advantage</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, trait.advDirection === 'disadvantage' && styles.chipActive]}
          onPress={() => set({ advDirection: 'disadvantage' })}
        >
          <Text style={[styles.chipTxt, trait.advDirection === 'disadvantage' && styles.chipTxtActive]}>Disadvantage</Text>
        </Pressable>
      </View>
      <Text style={styles.inlineLabel}>Applies to</Text>
      <TextInput
        style={styles.input}
        value={trait.advTarget}
        onChangeText={v => set({ advTarget: v })}
        placeholder="e.g. Wisdom saving throws against being frightened"
        placeholderTextColor={Colors.textDim}
      />
      <Text style={styles.inlineLabel}>Or pick what it rolls for</Text>
      <View style={styles.chipWrap}>
        {(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map(ab => (
          <Pressable
            key={ab}
            style={[styles.chip, trait.advTarget === `ability_check:${ab}` && styles.chipActive]}
            onPress={() => set({ advTarget: `ability_check:${ab}` })}
          >
            <Text style={[styles.chipTxt, trait.advTarget === `ability_check:${ab}` && styles.chipTxtActive]}>
              {ab.toUpperCase()} checks
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.chipWrap}>
        {allSkills().map(({ id: sk }) => (
          <Pressable
            key={sk}
            style={[styles.chip, trait.advTarget === `skill:${sk}` && styles.chipActive]}
            onPress={() => set({ advTarget: `skill:${sk}` })}
          >
            <Text style={[styles.chipTxt, trait.advTarget === `skill:${sk}` && styles.chipTxtActive]}>{skillPickLabel(sk)}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.effectNote}>
        Shown to the player as a reminder wherever the character's saves/checks appear — like every other roll in this app, dice aren't
        auto-rolled, so this doesn't change the roll button itself, just makes sure you don't forget to roll 2d20 and take the{' '}
        {trait.advDirection === 'advantage' ? 'higher' : 'lower'}. Two exact forms are rolled for you on the Exploration skill list:
        skill:perception (one skill) and ability_check:str (every check using that ability).
      </Text>
    </View>
  );
}
