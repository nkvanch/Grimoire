import { View, Text } from 'react-native';
import { Pressable } from '../AccessibleControls';
import { Entity, Ability } from '../../engine/types';
import type { Mode } from './asiFeatPickerModel';
import { styles } from './asiFeatPickerStyles';

/** The "+2 one / +1 two / Feat" tabs; which ones show depends on the table's ASI rule. */
export function AsiModeTabs({
  mode,
  setMode,
  setFirst,
  setSecond,
  setFeatId,
  requireBoth,
  bothEntity,
  showAsiTabs,
  showFeatTab,
}: {
  mode: Mode;
  setMode: (mode: Mode) => void;
  setFirst: (a: Ability | null) => void;
  setSecond: (a: Ability | null) => void;
  setFeatId: (id: string | null) => void;
  requireBoth: boolean;
  /** Set once the 'both' rule's ASI step is done. */
  bothEntity: Entity | null;
  showAsiTabs: boolean;
  showFeatTab: boolean;
}) {
  return (
    <>
      {requireBoth && (
        <Text style={styles.bothHint}>
          {bothEntity
            ? 'Ability increase applied — now choose a feat to finish.'
            : 'This table grants BOTH an ability increase AND a feat. Choose your increase first.'}
        </Text>
      )}
      <View style={styles.modeRow}>
        {showAsiTabs && (
          <>
            <Pressable
              style={[styles.modeBtn, mode === '+2' && styles.modeBtnActive]}
              onPress={() => {
                setMode('+2');
                setFirst(null);
                setSecond(null);
                setFeatId(null);
              }}
              disabled={requireBoth && !!bothEntity}
            >
              <Text style={[styles.modeBtnTxt, mode === '+2' && styles.modeBtnTxtActive]}>+2 one</Text>
            </Pressable>
            <Pressable
              style={[styles.modeBtn, mode === '+1+1' && styles.modeBtnActive]}
              onPress={() => {
                setMode('+1+1');
                setFirst(null);
                setSecond(null);
                setFeatId(null);
              }}
              disabled={requireBoth && !!bothEntity}
            >
              <Text style={[styles.modeBtnTxt, mode === '+1+1' && styles.modeBtnTxtActive]}>+1 two</Text>
            </Pressable>
          </>
        )}
        {(showFeatTab || requireBoth) && (
          <Pressable
            style={[styles.modeBtn, mode === 'feat' && styles.modeBtnActive]}
            onPress={() => {
              if (!requireBoth || bothEntity) setMode('feat');
              setFirst(null);
              setSecond(null);
            }}
            disabled={requireBoth && !bothEntity}
          >
            <Text style={[styles.modeBtnTxt, mode === 'feat' && styles.modeBtnTxtActive]}>Feat</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}
