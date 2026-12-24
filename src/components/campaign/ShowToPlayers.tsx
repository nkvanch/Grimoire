// src/components/campaign/ShowToPlayers.tsx
// The phone held up to the table: a page's name, its picture and what the players may know, or the picture alone. The DM's own text is
// never handed to this screen, and nothing on it is a link.
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CampaignPage } from '../../engine/types';
import { Colors, Fonts, FontSize, Spacing } from '../../theme';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { ScrollView } from '../Lists';
import { PagePicture, useCampaignPicture, ZoomPicture } from './PagePicture';
import { PageText } from './PageText';

export type Shown = Pick<CampaignPage, 'name' | 'picture' | 'forPlayers'>;

function PictureAlone({ picture, name }: { picture: string; name: string }) {
  const uri = useCampaignPicture(picture);
  if (uri === null) return <Text style={styles.missing}>This picture is not on this device.</Text>;
  return uri ? <ZoomPicture uri={uri} label={name} /> : null;
}

export function ShowToPlayers({ shown, pictureOnly, onClose }: { shown: Shown | null; pictureOnly: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={shown !== null} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: insets.top }]} testID="shown-to-players">
        {shown && pictureOnly && shown.picture ? <PictureAlone picture={shown.picture} name={shown.name} /> : null}
        {shown && !pictureOnly ? (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.name} accessibilityRole="header">
              {shown.name}
            </Text>
            {shown.picture ? <PagePicture name={shown.picture} label={shown.name} /> : null}
            {shown.forPlayers ? <PageText text={shown.forPlayers} large /> : null}
          </ScrollView>
        ) : null}
        <Pressable style={styles.close} onPress={onClose} testID="shown-close">
          <Text style={styles.closeTxt}>Close</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, gap: Spacing.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  name: { fontSize: FontSize.hero, fontFamily: Fonts.display, color: Colors.textPrimary },
  missing: { flex: 1, padding: Spacing.lg, fontSize: FontSize.md, color: Colors.textDim },
  close: { alignSelf: 'center', paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl },
  closeTxt: { fontSize: FontSize.md, color: Colors.textDim },
});
