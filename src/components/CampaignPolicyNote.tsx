// src/components/CampaignPolicyNote.tsx
// Decision 8 of 2026-11-25: on a character's sheet, what it holds that a campaign it is in does not allow, per campaign, in the desktop's
// words ('Not allowed by "<campaign>": …'). A notice only: the content keeps working.
import { View, Text, StyleSheet } from 'react-native';
import type { Entity } from '../engine/types';
import { useCampaignStore } from '../store/campaignStore';
import { campaignNotAllowed, useInstalledPacks } from '../store/campaignPackPolicy';
import { Colors, Spacing, Radius, FontSize } from '../theme';

export function CampaignPolicyNote({ entity }: { entity: Entity }) {
  useCampaignStore(s => s.campaigns); // re-read when the campaigns change
  const packs = useInstalledPacks(s => s.packs);
  const notes = campaignNotAllowed(entity, packs);
  if (notes.length === 0) return null;
  return (
    <View style={styles.box} testID="campaign-policy-note">
      {notes.map(n => (
        <Text key={n.campaignId} style={styles.txt}>
          ⚠️ Not allowed by "{n.name}": {n.rows.map(r => r.name).join(', ')}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.gold,
    backgroundColor: Colors.gold + '18',
    gap: 2,
  },
  txt: { fontSize: FontSize.xs, color: Colors.textPrimary },
});
