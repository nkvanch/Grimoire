// react-native as the app's own files see it: the same, but for the Text and TextInput that carry the app's typefaces.
// metro.config.js resolves 'react-native' to this file for app/ and src/ only; this folder and every package get the real one.
export * from 'react-native';
export { Text, TextInput } from './AppText';
