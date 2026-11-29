import { View, Text } from 'react-native';
import { Pressable } from '../AccessibleControls';
import { Entity, Ability } from '../../engine/types';
import { ABILITIES } from './asiFeatPickerModel';
import type { Mode } from './asiFeatPickerModel';
import { styles } from './asiFeatPickerStyles';

/** The six ability buttons of the +2 / +1+1 paths, each showing its effective score and the result. */
export function AbilityIncreaseGrid({
  mode,
  first,
  second,
  setFirst,
  setSecond,
  effectiveStats,
  maxScore,
}: {
  mode: Mode;
  first: Ability | null;
  second: Ability | null;
  setFirst: (a: Ability | null) => void;
  setSecond: (a: Ability | null) => void;
  effectiveStats: Entity['stats'];
  maxScore: number;
}) {
  return (
    <>
      <Text style={styles.pickLabel}>
        {mode === '+2' ? 'Pick one ability to increase by 2:' : first === null ? 'Pick first ability (+1):' : 'Pick second ability (+1):'}
      </Text>

      <View style={styles.abilityGrid}>
        {ABILITIES.map(({ key, label }) => {
          const score = effectiveStats[key];
          const isFirst = first === key;
          const isSecond = second === key;
          const isSelected = isFirst || isSecond;
          const maxed = score >= maxScore;
          const plus = mode === '+2' ? (isFirst ? 2 : 0) : isFirst ? 1 : isSecond ? 1 : 0;
          // an ability at the cap can still be picked: the improvement then asks to overrule the cap (useAsiFeatChoice)
          const newScore = maxed ? score + plus : Math.min(maxScore, score + plus);

          return (
            <Pressable
              key={key}
              style={[styles.abilityBtn, isSelected && styles.abilityBtnSelected, maxed && styles.abilityBtnMaxed]}
              onPress={() => {
                if (mode === '+2') {
                  setFirst(key);
                } else {
                  if (first === null) {
                    setFirst(key);
                  } else if (second === null && key !== first) {
                    setSecond(key);
                  } else if (key === first) {
                    setFirst(second);
                    setSecond(null);
                  } else if (key === second) {
                    setSecond(null);
                  }
                }
              }}
            >
              <Text style={styles.abilityLabel}>{label}</Text>
              <Text style={styles.abilityScore}>
                {score}
                {isSelected && plus > 0 ? <Text style={styles.abilityIncrease}> → {newScore}</Text> : null}
              </Text>
              {maxed && <Text style={styles.abilityMaxed}>Max</Text>}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
