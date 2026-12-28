// "+ Create a new homebrew …" in the pickers of infusions and of a class's options: opens the builder, and what is saved there is in the
// picker on the way back.
import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import type { ChoiceDefinition } from '../../engine/types';
import { takesOwnOptions } from '../../content/homebrewOptions';
import { Colors, FontSize, FontWeight, Radius, Spacing } from '../../theme';
import { Pressable } from '../AccessibleControls';

export function NewOwnOptionButton({
  list,
  beforeOpen,
}: {
  /** The list the option is made for; without one it is an infusion. */
  list?: ChoiceDefinition;
  /** Closes the pop-up the picker is in, which would stay over the builder. */
  beforeOpen?: () => void;
}) {
  const router = useRouter();
  if (list && !takesOwnOptions(list)) return null;
  return (
    <Pressable
      testID="new-own-option"
      style={styles.btn}
      onPress={() => {
        beforeOpen?.();
        router.push({ pathname: '/homebrew/option-builder', params: list ? { kind: 'option', list: list.id } : { kind: 'infusion' } });
      }}
    >
      <Text style={styles.txt}>{list ? '+ Create a new homebrew option' : '+ Create a new homebrew infusion'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.gold,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    alignItems: 'center',
  },
  txt: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold, textAlign: 'center' },
});
