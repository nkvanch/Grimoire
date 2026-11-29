// src/components/CampaignRefusalNote.tsx
// Under a picker's option: why a campaign the character is in does not allow it (decision 8 of 2026-11-25; see
// store/campaignPackPolicy.ts useCampaignRefusal). Shown, never blocking: the option can still be taken.
import { Text, StyleSheet } from 'react-native';
import { Colors, FontSize } from '../theme';

export function CampaignRefusalNote({ reason }: { reason: string | null | undefined }) {
  if (!reason) return null;
  return <Text style={styles.txt}>⚠️ {reason}</Text>;
}

const styles = StyleSheet.create({
  txt: { fontSize: FontSize.xs, color: Colors.gold, marginTop: 2 },
});
