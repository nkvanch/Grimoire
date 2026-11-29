import { View, Text } from 'react-native';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { Feat } from '../../engine/types';
import { styles } from './asiFeatPickerStyles';

/** "Get anyway" override popup for feats whose prerequisite isn't met. */
export function PrereqOverrideModal({
  overridePrompt,
  setOverridePrompt,
  allFeats,
  commitFeat,
}: {
  overridePrompt: { featId: string; reason: string } | null;
  setOverridePrompt: (prompt: null) => void;
  allFeats: Feat[];
  commitFeat: (id: string) => void;
}) {
  return (
    <Modal visible={overridePrompt !== null} transparent animationType="fade" onRequestClose={() => setOverridePrompt(null)}>
      <View style={styles.ovBackdrop}>
        <View style={styles.ovSheet}>
          <Text style={styles.ovTitle}>Prerequisite not met</Text>
          {overridePrompt &&
            (() => {
              const f = allFeats.find(x => x.id === overridePrompt.featId);
              return (
                <>
                  <Text style={styles.ovFeatName}>{f?.name}</Text>
                  <Text style={styles.ovReason}>{overridePrompt.reason}</Text>
                  <Text style={styles.ovNote}>
                    Your DM may allow this anyway (homebrew, a story reason, or a requirement the app can't verify). Take it regardless?
                  </Text>
                  <View style={styles.ovBtnRow}>
                    <Pressable style={styles.ovCancel} onPress={() => setOverridePrompt(null)}>
                      <Text style={styles.ovCancelTxt}>Cancel</Text>
                    </Pressable>
                    <Pressable style={styles.ovConfirm} onPress={() => commitFeat(overridePrompt.featId)}>
                      <Text style={styles.ovConfirmTxt}>Take anyway</Text>
                    </Pressable>
                  </View>
                </>
              );
            })()}
        </View>
      </View>
    </Modal>
  );
}
