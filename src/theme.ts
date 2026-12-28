// ============================================================================
// FILE: src/theme.ts
// Centralized design tokens. Import this everywhere — never hardcode colors.
// ============================================================================

import { Appearance, Platform } from 'react-native';
import Storage from 'expo-sqlite/kv-store';

// The look (docs/DESIGN.md, as the desktop app's ui/qml/Theme.qml): near-black or bone, one strong colour, gold, small corners, no outlines or shadows on
// cards. Every colour, size, gap and corner on a screen comes from this file. "gold" is what to do or what is picked; red only warns.
// Every text colour is at least 4.5:1 on bg, surface and surfaceHigh (theme.test.ts). Keep them 6-digit hex: screens append an alpha
// (Colors.gold + '22').
export const DARK = {
  // Backgrounds
  bg:          '#131210',   // deepest background
  surface:     '#1f1d19',   // card / sheet surfaces
  surfaceHigh: '#2e2b25',   // elevated surface (modals, headers), quiet buttons
  border:      '#38342c',   // barely there: a card is told from the table by its tone

  // Accent
  gold:        '#d2b06a',   // primary action, headers
  goldDim:     '#51442a',   // inactive / muted main colour
  red:         '#e5a08c',   // HP, danger
  redDim:      '#54322a',
  blue:        '#9ab9d8',   // spell slots, magic
  blueDim:     '#2c3d50',
  green:       '#9fc79a',   // healing, success
  greenDim:    '#2f4630',
  purple:      '#c9b4dc',   // conditions, effects

  // Text
  textPrimary:   '#f0eadc',  // main text
  textSecondary: '#c5bcaa',  // muted label
  textDim:       '#ada491',  // placeholder / disabled

  // The pieces
  picked:        '#443922',  // what is picked of a choice: a tint of the main colour, outlined in it (gold)
  pickedInk:     '#f5e6c1',  // what is written on it
  die:           '#80683a',  // the hit point die: its filled part, its empty part, its number
  dieLow:        '#9c4a3a',  // its filled part when a quarter or less is left
  dieEmpty:      '#0c0b0a',
  dieInk:        '#ffffff',

  // Utility
  onAccent:    '#17130a',   // text on a filled main, red, green, blue or purple button
  transparent: 'transparent',
};

export const LIGHT: typeof DARK = {
  bg:          '#e9e6dd',
  surface:     '#f7f5ee',
  surfaceHigh: '#dad5c7',
  border:      '#cbc5b4',

  gold:        '#694f1c',
  goldDim:     '#c9b98f',
  red:         '#8f3823',
  redDim:      '#ecd3c8',
  blue:        '#33587f',
  blueDim:     '#cfdae4',
  green:       '#355a36',
  greenDim:    '#cfdeca',
  purple:      '#5f4a78',

  textPrimary:   '#1b1915',
  textSecondary: '#474236',
  textDim:       '#544e40',

  picked:        '#e0d2ad',
  pickedInk:     '#3a2d0f',
  die:           '#7a5f2b',
  dieLow:        '#96402e',
  dieEmpty:      '#6d6655',
  dieInk:        '#ffffff',

  onAccent:    '#ffffff',
  transparent: 'transparent',
};

export type ThemeChoice = 'system' | 'light' | 'dark';
const THEME_KEY = 'theme';
const web = Platform.OS === 'web';

/** The theme picked in Settings; the device's own ("system") until one is picked, or when the choice cannot be read. */
function savedTheme(): ThemeChoice {
  try {
    const kept = web ? globalThis.localStorage.getItem(THEME_KEY) : Storage.getItemSync(THEME_KEY);
    return kept === 'light' || kept === 'dark' ? kept : 'system';
  } catch { return 'system'; }
}
/** What the device draws by itself (message boxes, the navigation bar) in the app's theme. */
const tellDevice = (choice: ThemeChoice) => { if (!web) Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice); };

export const themeChoice = savedTheme();
if (themeChoice !== 'system') tellDevice(themeChoice);
export const isLight = themeChoice === 'light' || (themeChoice === 'system' && Appearance.getColorScheme() === 'light');

// shortcut: read once as the app starts, because every screen's styles are made then; a change shows after a restart. A theme that changes
// while the app is open needs every StyleSheet made again.
export const Colors = isLight ? LIGHT : DARK;

/** Keeps the choice for the next start. */
export function chooseTheme(choice: ThemeChoice): void {
  if (web) globalThis.localStorage.setItem(THEME_KEY, choice); else Storage.setItemSync(THEME_KEY, choice);
  tellDevice(choice);
}

export const Spacing = {
  xs:  4,
  sm:  8,
  md:  16,
  lg:  24,
  xl:  32,
  xxl: 48,
};

export const Radius = {
  sm: 2,
  md: 3,
  lg: 4,
  full: 999,   // a circle; what is wider than tall takes md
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

/** Empty space at the end of a sheet tab, so the round dice button never lies over its last row. */
export const DICE_BUTTON_ROOM = 72;

export const FontSize = {
  xs:   11,
  sm:   13,
  md:   15,
  lg:   18,
  xl:   22,
  xxl:  28,
  hero: 36,
};

/** The typefaces (assets/fonts/ui, put in the Android app by the expo-font plugin in app.json). AppText chooses between them. */
export const Fonts = {
  text:    'Grimoire Text',
  display: 'Grimoire Display',
};

export const FontWeight = {
  normal:  '400' as const,
  medium:  '500' as const,
  bold:    '700' as const,
  black:   '900' as const,
};
