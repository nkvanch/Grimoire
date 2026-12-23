import { useState } from 'react';
import { View, Text } from 'react-native';
import { Pressable } from '../../AccessibleControls';
import { styles } from '../tabFeaturesStyles';

export function CollapsibleGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <View>
      <Pressable style={styles.groupHeader} onPress={() => setOpen(o => !o)}>
        <Text style={styles.groupTitle}>{title}</Text>
        <Text style={styles.featureChevron}>{open ? '▲' : '▼'}</Text>
      </Pressable>
      {open && <View>{children}</View>}
    </View>
  );
}
