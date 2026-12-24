import { useState, type ComponentProps } from 'react';
import { StyleSheet, Text } from 'react-native';
import { FontSize } from '../theme';

const SMALLEST = 6; // tenths of the full size

/**
 * A Text that is written smaller rather than broken inside a word (a long name beside buttons, with large text): Android breaks
 * a word that is wider than its place, and adjustsFontSizeToFit only counts lines. Give it a key when the text can change, so a
 * shorter one starts at the full size again.
 */
export function WholeWords({ style, ...rest }: ComponentProps<typeof Text>) {
  const [tenths, setTenths] = useState(10);
  const full = StyleSheet.flatten(style)?.fontSize ?? FontSize.md;
  return (
    <Text
      {...rest}
      style={[style, { fontSize: (full * tenths) / 10 }]}
      onTextLayout={e => {
        const broken = e.nativeEvent.lines.slice(0, -1).some(line => !/[\s-]$/.test(line.text));
        if (broken) setTenths(t => Math.max(SMALLEST, t - 1));
      }}
    />
  );
}
