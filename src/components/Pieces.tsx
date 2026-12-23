// src/components/Pieces.tsx
// The pieces on the table, as in the desktop app (HitDie.qml, Avatar.qml): the hit points as a d20, a bronze seal.
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Colors, Fonts, Radius } from '../theme';
import { RecordIcon } from './RecordPicture';

// a d20 seen from the front, on a 24-unit grid: six corners, and the face that looks at us
type Point = readonly [number, number];
const CORNERS: Point[] = [0, 1, 2, 3, 4, 5].map(i => [12 + 11 * Math.sin((i * Math.PI) / 3), 12 - 11 * Math.cos((i * Math.PI) / 3)]);
const FACE: Point[] = [
  [12, 5],
  [18.4, 15.9],
  [5.6, 15.9],
];
const at = ([x, y]: Point) => `${x.toFixed(2)} ${y.toFixed(2)}`;
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// the outline with its corners rounded off
const OUTLINE =
  CORNERS.map(
    (here, i) =>
      `${i === 0 ? 'M' : 'L'} ${at(between(here, CORNERS[(i + 5) % 6], 0.16))} Q ${at(here)} ${at(between(here, CORNERS[(i + 1) % 6], 0.16))}`,
  ).join(' ') + ' Z';
const EDGES =
  `M ${FACE.map(at).join(' L ')} Z ` +
  (
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
      [3, 1],
      [3, 2],
      [4, 2],
      [5, 2],
      [5, 0],
    ] as const
  )
    .map(([corner, face]) => `M ${at(between(CORNERS[corner], [12, 12], 0.04))} L ${at(FACE[face])}`)
    .join(' '); // from where the rounded corner is

/** The hit points as a die: as full as the character is healthy, with the hit points left on its face. The screen reader's text is the caller's. */
export function HitDie({ value, maximum, size = 96 }: { value: number; maximum: number; size?: number }) {
  const level = maximum > 0 ? Math.max(0, Math.min(1, value / maximum)) : 0;
  const text = String(value);
  return (
    <View style={[styles.die, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
        <Path d={OUTLINE} fill={Colors.dieEmpty} />
      </Svg>
      {/* a box cuts the filled part, not an SVG clip path: Android goes on using the first clip path it drew */}
      <View testID="hit-die-fill" style={[styles.fill, { width: size, height: size * level }]}>
        <Svg width={size} height={size} viewBox="0 0 24 24" style={styles.body}>
          <Path d={OUTLINE} fill={level > 0.25 ? Colors.die : Colors.dieLow} />
        </Svg>
      </View>
      <Svg width={size} height={size} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
        <Path d={EDGES} stroke={Colors.dieInk} strokeOpacity={0.28} strokeWidth={24 / size} strokeLinejoin="round" fill="none" />
      </Svg>
      <Text style={[styles.dieTxt, { fontSize: size * (text.length > 2 ? 0.31 : 0.38) }]}>{text}</Text>
    </View>
  );
}

/** A bronze seal with the first letter of a name, or the character's portrait when there is one. */
export function Seal({ name, imageUri, size = 56 }: { name: string; imageUri?: string; size?: number }) {
  if (imageUri) return <RecordIcon record={{ imageUri }} size={size} />;
  return (
    <View style={[styles.wax, { width: size, height: size }]}>
      <View style={[styles.rim, { margin: size * 0.09 }]}>
        <Text style={[styles.letter, { fontSize: size * 0.44 }]}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  die: { alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, bottom: 0, overflow: 'hidden' },
  body: { position: 'absolute', left: 0, bottom: 0 },
  dieTxt: { color: Colors.dieInk, fontFamily: Fonts.display },
  wax: { backgroundColor: '#6e5836', borderRadius: Radius.full },
  rim: {
    flex: 1,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#b39a68',
    backgroundColor: '#5d4a2c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: { color: Colors.dieInk, fontFamily: Fonts.display },
});
