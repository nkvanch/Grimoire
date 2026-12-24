import { View, Text } from 'react-native';
import { spellName } from '../../../content/contentResolution';
import { concentrationLinkedEffectNames } from '../../../engine/concentration';
import { SpellcastingBlock, Entity } from '../../../engine/types';
import { useHomebrewStore } from '../../../store/homebrewStore';
import { Pressable } from '../../AccessibleControls';
import { confirmEndConcentration } from '../spellTabUi';
import { styles } from '../tabCharacterStyles';

export function ConcentrationIndicator({ spellcasting, entity, onEndConcentration }: {
  spellcasting: SpellcastingBlock | null;
  entity: Entity;
  onEndConcentration: (spellName: string) => void;
}) {
  const homebrewSpells = useHomebrewStore(s => s.spells);
  const name = spellcasting?.concentrating ? spellName(spellcasting.concentrating, homebrewSpells, entity.rulesetId) : '';
  return (
    <>
      {/* Concentration indicator */}
      {spellcasting?.concentrating && (
        <View style={[styles.concIndicator, styles.concIndicatorRow]}>
          <Text style={[styles.concIndicatorTxt, styles.concIndicatorLabel]}>
            🧠 Concentrating on: {name}
            {spellcasting.concentratingDuration?.unit === 'rounds' && ` · ${spellcasting.concentratingDuration.remaining}r`}
          </Text>
          <Pressable
            style={styles.concEndBtn}
            hitSlop={6}
            accessibilityLabel="End concentration"
            onPress={() => {
              confirmEndConcentration(name, concentrationLinkedEffectNames(entity), () => onEndConcentration(name));
            }}
          >
            <Text style={styles.concEndBtnTxt}>End</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}
