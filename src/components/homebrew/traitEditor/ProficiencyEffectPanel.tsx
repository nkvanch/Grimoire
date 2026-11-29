import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { traitSkills, ARMOR_PROFICIENCIES, WEAPON_PROFICIENCIES } from '../../../content/traitCompiler';
import { allTools } from '../../../content/vocabulary';
import { Colors } from '../../../theme';
import { NAME_INPUT } from '../../nameInput';
import { styles } from '../traitEditorStyles';

/** Panels for the "Proficiencies" effect kinds: weapon/armor, skill, tool or kit. */
export function ProficiencyEffectPanel({ trait, set }: { trait: DraftTrait; set: (patch: Partial<DraftTrait>) => void }) {
  return (
    <>
      {trait.effectKind === 'gear_proficiency' && (
        <View style={styles.effectPanel}>
          <View style={styles.chipWrap}>
            {(['armor', 'weapon'] as const).map(k => (
              <Pressable
                key={k}
                style={[styles.chip, (trait.gearKind ?? 'armor') === k && styles.chipActive]}
                onPress={() => set({ gearKind: k, gearName: k === 'armor' ? 'heavy' : 'martial' })}
              >
                <Text style={[styles.chipTxt, (trait.gearKind ?? 'armor') === k && styles.chipTxtActive]}>
                  {k === 'armor' ? 'Armor' : 'Weapon'}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.chipWrap}>
            {((trait.gearKind ?? 'armor') === 'armor' ? ARMOR_PROFICIENCIES : WEAPON_PROFICIENCIES).map(o => (
              <Pressable
                key={o.key}
                style={[styles.chip, (trait.gearName ?? '') === o.key && styles.chipActive]}
                onPress={() => set({ gearName: o.key })}
              >
                <Text style={[styles.chipTxt, (trait.gearName ?? '') === o.key && styles.chipTxtActive]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
          {(trait.gearKind ?? 'armor') === 'weapon' && (
            <>
              <Text style={styles.inlineLabel}>Or a specific weapon</Text>
              <TextInput
                {...NAME_INPUT}
                style={styles.input}
                value={trait.gearName ?? ''}
                onChangeText={v => set({ gearName: v })}
                placeholder="e.g. rapier, longbow"
                placeholderTextColor={Colors.textDim}
              />
            </>
          )}
        </View>
      )}

      {trait.effectKind === 'skill_proficiency' && (
        <View style={styles.effectPanel}>
          <View style={styles.chipWrap}>
            {traitSkills().map(s => (
              <Pressable
                key={s.id}
                style={[styles.chip, trait.skillTarget === s.id && styles.chipActive]}
                onPress={() => set({ skillTarget: s.id })}
              >
                <Text style={[styles.chipTxt, trait.skillTarget === s.id && styles.chipTxtActive]}>{s.label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={styles.toggleRow} onPress={() => set({ skillExpertise: !trait.skillExpertise })}>
            <View style={[styles.checkbox, trait.skillExpertise && styles.checkboxChecked]} />
            <Text style={styles.toggleTxt}>Double proficiency (expertise) instead of normal</Text>
          </Pressable>
          <Text style={styles.effectNote}>
            Grants proficiency (or expertise) in this skill generally -- the engine can't enforce a narrower condition like "only for checks
            about dragons," so a trait like that is proficiency in the skill plus a flavor note in the description explaining the narrative
            reason.
          </Text>
        </View>
      )}

      {trait.effectKind === 'tool_proficiency' && (
        <View style={styles.effectPanel}>
          <Text style={styles.inlineLabel}>Tool or kit name</Text>
          <TextInput
            {...NAME_INPUT}
            style={styles.input}
            value={trait.toolName}
            onChangeText={v => set({ toolName: v })}
            placeholder="Search or type your own — e.g. Thieves' Tools"
            placeholderTextColor={Colors.textDim}
          />
          {(() => {
            const q = trait.toolName.trim().toLowerCase();
            // every tool the vocabulary knows, the books' and the packs' (decision 5)
            const matches =
              q.length >= 2
                ? allTools()
                    .map(t => t.name)
                    .filter(n => n.toLowerCase().includes(q) && n !== trait.toolName)
                    .slice(0, 12)
                : [];
            if (matches.length === 0) return null;
            return (
              <View style={styles.searchResults}>
                {matches.map(name => (
                  <Pressable key={name} style={styles.searchResultRow} onPress={() => set({ toolName: name })}>
                    <Text style={styles.searchResultTxt}>{name}</Text>
                    <Text style={styles.searchResultAdd}>Use</Text>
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
