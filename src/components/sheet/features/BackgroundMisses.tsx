import { Text, View } from 'react-native';
import { backgroundMisses, declineBackgroundMisses, giveBackgroundMisses } from '../../../engine/levelingBackground';
import type { CampaignRules, Entity } from '../../../engine/types';
import { useHomebrewStore } from '../../../store/homebrewStore';
import { Pressable } from '../../AccessibleControls';
import { styles } from '../tabFeaturesStyles';
import { CollapsibleGroup } from './CollapsibleGroup';

/** What the character's background gives now and did not when they were made. The player takes it or says no; nothing is added by itself. */
export function BackgroundMisses({
  entity,
  rules,
  onEntityUpdate,
}: {
  entity: Entity;
  rules: CampaignRules;
  onEntityUpdate: (updated: Entity, label?: string) => void;
}) {
  const db = useHomebrewStore(s => s.getMergedContentDB)();
  const bg = db.backgrounds.find(b => b.id === entity.identity.backgroundId);
  const misses = bg ? backgroundMisses(entity, bg) : [];
  if (!bg || misses.length === 0) return null;

  return (
    <CollapsibleGroup title="FROM YOUR BACKGROUND">
      <View style={styles.pendingRow}>
        <Text style={styles.pendingPrompt}>{bg.name} also gives:</Text>
        {misses.map(line => (
          <Text key={line} style={styles.situationalQuestion}>
            • {line}
          </Text>
        ))}
        <Text style={styles.pendingNote}>This character was made before the app gave them.</Text>
        <View style={styles.situationalBtns}>
          <Pressable
            style={[styles.addFeatBtn, styles.addFeatBtnHalf]}
            onPress={() => onEntityUpdate(giveBackgroundMisses(entity, bg, rules), `Added what ${bg.name} gives`)}
          >
            <Text style={styles.addFeatBtnTxt}>Add them</Text>
          </Pressable>
          <Pressable
            style={[styles.addFeatBtn, styles.addFeatBtnHalf]}
            onPress={() => onEntityUpdate(declineBackgroundMisses(entity, bg), `Left out what ${bg.name} also gives`)}
          >
            <Text style={styles.addFeatBtnTxt}>No, thanks</Text>
          </Pressable>
        </View>
      </View>
    </CollapsibleGroup>
  );
}
