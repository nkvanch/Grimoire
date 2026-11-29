import { View, Text } from 'react-native';
import { Pressable } from '../../AccessibleControls';
import { DraftTrait, TraitEffectKind } from '../../../engine/types';
import { styles } from '../traitEditorStyles';

const ALL_EFFECT_KIND_GROUPS: { group: string; kinds: { key: TraitEffectKind; label: string }[] }[] = [
  {
    group: 'Stats & Combat',
    kinds: [
      { key: 'ability_score', label: 'Ability score bonus' },
      { key: 'unarmored_defense', label: 'Unarmored Defense (AC formula)' },
      { key: 'ac_bonus', label: 'AC bonus (+N, stacks)' },
      { key: 'stat_bonus', label: 'Speed, initiative, saves & more' },
    ],
  },
  {
    group: 'Proficiencies',
    kinds: [
      { key: 'skill_proficiency', label: 'Skill proficiency' },
      { key: 'tool_proficiency', label: 'Tool/kit proficiency' },
      { key: 'gear_proficiency', label: 'Weapon/armor proficiency' },
    ],
  },
  {
    group: 'Senses & Movement',
    kinds: [
      { key: 'sense', label: 'Grants a sense' },
      { key: 'movement', label: 'Grants movement' },
      { key: 'movement_condition', label: 'Movement conditions' },
    ],
  },
  {
    group: 'Damage Response',
    kinds: [
      { key: 'damage_resistance', label: 'Resistance' },
      { key: 'damage_immunity', label: 'Immunity' },
      { key: 'damage_vulnerability', label: 'Vulnerability' },
      { key: 'condition_immunity', label: 'Condition immunity' },
    ],
  },
  { group: 'Advantage/Reminders', kinds: [{ key: 'advantage_disadvantage', label: 'Advantage/Disadvantage' }] },
  { group: 'Spellcasting', kinds: [{ key: 'spell_grant', label: 'Grants spells' }] },
  { group: 'Limited-Use Ability', kinds: [{ key: 'resource_ability', label: 'Limited-use ability' }] },
  { group: 'Flavor Only', kinds: [{ key: 'none', label: 'Flavor only' }] },
];

/** The "Mechanical effect" chips, grouped, minus the kinds the caller excluded. */
export function EffectKindPicker({
  trait,
  set,
  excludeKinds,
}: {
  trait: DraftTrait;
  set: (patch: Partial<DraftTrait>) => void;
  excludeKinds?: TraitEffectKind[];
}) {
  const excluded = new Set(excludeKinds ?? []);
  const EFFECT_KIND_GROUPS = ALL_EFFECT_KIND_GROUPS.map(g => ({ ...g, kinds: g.kinds.filter(k => !excluded.has(k.key)) })).filter(
    g => g.kinds.length > 0,
  );

  return (
    <>
      <Text style={styles.fieldLabel}>Mechanical effect</Text>
      {EFFECT_KIND_GROUPS.map(g => (
        <View key={g.group} style={styles.effectGroupBlock}>
          <Text style={styles.effectGroupLabel}>{g.group}</Text>
          <View style={styles.chipWrap}>
            {g.kinds.map(k => (
              <Pressable
                key={k.key}
                style={[styles.chip, trait.effectKind === k.key && styles.chipActive]}
                onPress={() => set({ effectKind: k.key })}
              >
                <Text style={[styles.chipTxt, trait.effectKind === k.key && styles.chipTxtActive]}>{k.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </>
  );
}
