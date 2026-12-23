// src/components/native/AppText.tsx
// Text and TextInput in the app's own typefaces. Metro hands these to every file of the app that imports them from react-native
// (src/components/native/reactNative.ts), so no screen names a font: a size of a title or more is set in the display face, anything smaller in the text face.
// Every emoji the app uses as an icon is drawn in both faces (desktop repo, tools/look/build_fonts.py), so it shows as a line icon in the text's colour.
import { createContext, useContext, type ComponentProps } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextStyle } from 'react-native';
import { Colors, FontSize, Fonts } from '../../theme';

const InsideText = createContext(false);

export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  const nested = useContext(InsideText);
  const own: TextStyle = StyleSheet.flatten(style) ?? {};
  // a Text inside a Text goes on in the face around it unless its own size says otherwise
  const fontFamily =
    own.fontFamily ?? (own.fontSize === undefined && nested ? undefined : own.fontSize! >= FontSize.xl ? Fonts.display : Fonts.text);
  return (
    <InsideText.Provider value>
      <RNText {...props} style={[styles.base, !nested && styles.ink, own, fontFamily !== undefined && { fontFamily }, styles.plain]} />
    </InsideText.Provider>
  );
}

export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={[styles.input, style]} />;
}

const styles = StyleSheet.create({
  base: { includeFontPadding: false },
  ink: { color: Colors.textPrimary }, // without a colour of its own a text, or an icon, would be black
  plain: { letterSpacing: 0 }, // titles are told apart by face and size, not by spaced capitals
  input: { fontFamily: Fonts.text },
});
