import { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from '../../AccessibleControls';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../../theme';

export function PersonalityPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={ppStyles.block}>
      <Text style={ppStyles.label}>{label}</Text>
      <Pressable style={ppStyles.selector} onPress={() => setOpen(o => !o)}>
        <Text style={value ? ppStyles.selectorValue : ppStyles.selectorPlaceholder}>{value || 'Select'}</Text>
        <Text style={ppStyles.arrow}>{open ? '▲' : '▼'}</Text>
      </Pressable>
      {open && (
        <View style={ppStyles.dropdown}>
          {options.map((opt, i) => (
            <Pressable
              key={i}
              style={ppStyles.option}
              onPress={() => {
                onChange(opt);
                setOpen(false);
              }}
            >
              <Text style={[ppStyles.optionText, value === opt && ppStyles.optionSelected]}>{opt}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const ppStyles = StyleSheet.create({
  block: { marginBottom: Spacing.md },
  label: { fontSize: FontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.xs, fontWeight: FontWeight.bold },
  selector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
  },
  selectorValue: { fontSize: FontSize.sm, color: Colors.textPrimary, flex: 1 },
  selectorPlaceholder: { fontSize: FontSize.sm, color: Colors.textDim, flex: 1 },
  arrow: { fontSize: FontSize.xs, color: Colors.textSecondary },
  dropdown: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.surface,
    borderRadius: Radius.md,
    marginTop: 2,
    overflow: 'hidden',
  },
  option: { padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  optionText: { fontSize: FontSize.sm, color: Colors.textPrimary },
  optionSelected: { color: Colors.gold, fontWeight: FontWeight.bold },
});
