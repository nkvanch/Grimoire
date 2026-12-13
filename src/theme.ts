// ============================================================================
// FILE: src/theme.ts
// Centralized design tokens. Import this everywhere — never hardcode colors.
// ============================================================================

// Palette 2, "Porcelain, cinnabar" (testers' pick, 2026-12-12): the desktop app's dark set (ui/qml/Theme.qml), same meaning colours.
// Every text colour is at least 4.5:1 on bg, surface and surfaceHigh. Keep them 6-digit hex: screens append an alpha (Colors.gold + '22').
export const Colors = {
  // Backgrounds
  bg:          '#0b0b0d',   // deepest background
  surface:     '#1a191d',   // card / sheet surfaces
  surfaceHigh: '#1f1e23',   // elevated surface (modals, headers)
  border:      '#333138',   // subtle dividers

  // Accent (the names are older than the palette: gold is the main colour, cinnabar now)
  gold:        '#ff4a47',   // primary action, headers
  goldDim:     '#602121',   // inactive / muted main colour
  red:         '#e46c5f',   // HP, danger
  redDim:      '#5a2a25',
  blue:        '#6fa8e8',   // spell slots, magic
  blueDim:     '#22384f',
  green:       '#62bd90',   // healing, success
  greenDim:    '#1e4634',
  purple:      '#b07ad6',   // conditions, effects

  // Text
  textPrimary:   '#e8e8e3',  // main text
  textSecondary: '#a7a6a9',  // muted label
  textDim:       '#8e8c92',  // placeholder / disabled (was below 3:1, now 5:1)

  // Utility
  onAccent:    '#0b0b0d',   // text on a filled main, red, green, blue or purple button (white is 2-3:1 on these)
  transparent: 'transparent',
};

export const Spacing = {
  xs:  4,
  sm:  8,
  md:  16,
  lg:  24,
  xl:  32,
  xxl: 48,
};

export const Radius = {
  sm: 6,
  md: 10,
  lg: 16,
  full: 999,
};

/**
 * Safe-area-aware bottom padding for a scrollable screen whose last child is
 * a primary CTA (Continue/Select/Confirm/Save). Without the device's actual
 * bottom inset added on top of the ordinary visual spacing, that CTA's full
 * touch target can render underneath the system navigation bar/home
 * indicator and swallow taps meant for the app — confirmed on a physical
 * Android device using 3-button navigation. Pass `insets.bottom` from
 * `useSafeAreaInsets()` (react-native-safe-area-context) — never a
 * hardcoded pixel guess, since the inset varies by device and nav mode
 * (3-button, gesture, none).
 */
export function scrollBottomPadding(insetsBottom: number, visualSpacing: number = Spacing.xxl): number {
  return visualSpacing + insetsBottom;
}

export const FontSize = {
  xs:   11,
  sm:   13,
  md:   15,
  lg:   18,
  xl:   22,
  xxl:  28,
  hero: 36,
};

export const FontWeight = {
  normal:  '400' as const,
  medium:  '500' as const,
  bold:    '700' as const,
  black:   '900' as const,
};
