import { Dispatch, SetStateAction } from 'react';
import { Text, View } from 'react-native';
import { ResourceBlock } from '../../../engine/types';
import { Pressable } from '../../AccessibleControls';
import { HitDie } from '../../Pieces';
import { styles } from '../tabCharacterStyles';

export function HpSection({ setHpOpen, isDying, hp, resources, setManualHpOpen, setMaxHpOpen, handleClearTempHp, setTempHpOpen }: {
  setHpOpen: Dispatch<SetStateAction<boolean>>;
  isDying: boolean;
  /** what damage reaches now: the character's hit points, or a beast form's own (hitPointsAtRisk) */
  hp: { current: number; maximum: number; ofForm: boolean };
  resources: ResourceBlock;
  setManualHpOpen: Dispatch<SetStateAction<boolean>>;
  setMaxHpOpen: Dispatch<SetStateAction<boolean>>;
  handleClearTempHp: () => void;
  setTempHpOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <>
      {/* HP Block */}
      <Pressable style={styles.hpBlock} onPress={() => setHpOpen(true)} accessibilityLabel={`${hp.ofForm ? 'Hit points of the form' : 'Hit points'}: ${hp.current} of ${hp.maximum}`} accessibilityHint="Damage or heal">
        <HitDie value={hp.current} maximum={hp.maximum} size={148} />
        <Text style={styles.hpMax}>
          of {hp.maximum} hit points{hp.ofForm ? ' of the form' : ''}
          {resources.hp.temp > 0 && <Text style={styles.hpTemp}>  +{resources.hp.temp} temp</Text>}
        </Text>
        {isDying
          ? <Text style={styles.dyingTxt}>💀 Dying — Roll Death Saves below</Text>
          : <Text style={styles.hpTapHint}>{hp.ofForm ? `Your own: ${resources.hp.current} of ${resources.hp.maximum}. ` : ''}Tap to damage / heal</Text>
        }
      </Pressable>

      {/* HP utility row: manual set + temporary HP */}
      {!isDying && (
        <View style={styles.hpUtilRow}>
          <View style={styles.hpUtilBtns}>
            <Pressable style={styles.hpUtilBtn} onPress={() => setManualHpOpen(true)}>
              <Text style={styles.hpUtilTxt}>✎ Set HP</Text>
            </Pressable>
            <Pressable style={styles.hpUtilBtn} onPress={() => setMaxHpOpen(true)}>
              <Text style={styles.hpUtilTxt}>✎ Set Max</Text>
            </Pressable>
          </View>
          <View style={styles.tempHpControls}>
            <Text style={styles.tempHpLabel}>Temp HP: {resources.hp.temp}</Text>
            <Pressable style={styles.resBtn} onPress={handleClearTempHp} disabled={resources.hp.temp <= 0}>
              <Text style={[styles.resBtnTxt, resources.hp.temp <= 0 && styles.disabled]}>−</Text>
            </Pressable>
            <Pressable style={styles.resBtn} onPress={() => setTempHpOpen(true)}>
              <Text style={styles.resBtnTxt}>+</Text>
            </Pressable>
          </View>
        </View>
      )}
    </>
  );
}
