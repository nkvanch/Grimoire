// The line a builder shows about what its form does not: parts of the record that came from elsewhere, a pack for one, and stay.
import { StyleSheet, Text } from 'react-native';
import { Colors, FontSize } from '../../theme';

export function KeptNote({ names = [] }: { names?: string[] }) {
  return names.length > 0 ? <Text style={styles.note}>Kept as they are: {names.join(', ')}.</Text> : null;
}

const styles = StyleSheet.create({ note: { fontSize: FontSize.xs, color: Colors.textDim, lineHeight: 16 } });
