import { Dispatch, SetStateAction } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../Lists';
import { Pressable } from '../../AccessibleControls';
import { Modal } from '../../AppModal';
import { Colors, Spacing, Radius, Fonts, FontSize, FontWeight } from '../../../theme';

export type ChangePrompt = { lines: string[]; className: string; onConfirm: () => void };

// Custom-styled class-change confirmation (replaces native Alert)
export function ClassChangeModal({
  changePrompt,
  setChangePrompt,
}: {
  changePrompt: ChangePrompt | null;
  setChangePrompt: Dispatch<SetStateAction<ChangePrompt | null>>;
}) {
  return (
    <Modal visible={!!changePrompt} transparent animationType="fade" onRequestClose={() => setChangePrompt(null)}>
      <View style={ccStyles.backdrop}>
        <View style={ccStyles.sheet}>
          <Text style={ccStyles.title}>Change Class?</Text>
          {changePrompt && (
            <ScrollView style={ccStyles.body} showsVerticalScrollIndicator={false}>
              {changePrompt.lines.map((line, i) => {
                if (line === '') return <View key={i} style={ccStyles.spacer} />;
                if (line.startsWith('•')) {
                  return (
                    <Text key={i} style={ccStyles.bullet}>
                      {line}
                    </Text>
                  );
                }
                if (line === 'This will remove:') {
                  return (
                    <Text key={i} style={ccStyles.sectionLabel}>
                      {line}
                    </Text>
                  );
                }
                return (
                  <Text key={i} style={ccStyles.line}>
                    {line}
                  </Text>
                );
              })}
            </ScrollView>
          )}
          <View style={ccStyles.btnRow}>
            <Pressable style={ccStyles.cancelBtn} onPress={() => setChangePrompt(null)}>
              <Text style={ccStyles.cancelTxt}>Cancel</Text>
            </Pressable>
            <Pressable style={ccStyles.confirmBtn} onPress={() => changePrompt?.onConfirm()}>
              <Text style={ccStyles.confirmTxt}>Switch to {changePrompt?.className}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ── Class-change confirmation modal styles ───────────────────────────────────
const ccStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#000000bb',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  sheet: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.gold + '44',
    padding: Spacing.lg,
    width: '100%',
    maxHeight: '75%',
    gap: Spacing.md,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, textAlign: 'center' },
  body: { maxHeight: 320 },
  line: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 20 },
  sectionLabel: { fontSize: FontSize.lg, fontFamily: Fonts.display, color: Colors.textPrimary, marginTop: 2 },
  bullet: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 20, paddingLeft: Spacing.sm },
  spacer: { height: Spacing.xs },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
  cancelBtn: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.surface,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  cancelTxt: { color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  confirmBtn: {
    flex: 1,
    backgroundColor: Colors.red,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  confirmTxt: { color: Colors.onAccent, fontWeight: FontWeight.bold, fontSize: FontSize.md, textAlign: 'center' },
});
