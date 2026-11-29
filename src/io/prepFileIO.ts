// src/io/prepFileIO.ts
// A session prep as a file (decision 3 of 2026-11-25; the desktop's CONTRACTS.md point 6): the envelope's JSON, extension
// .grimoire-prep, not sealed. Picking one to open, and handing one to the share sheet (or a folder on Android).
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { pickTextFileInBrowser } from './browserFiles';
import { shareText, type ExportAction } from './exportShare';

/** The picked file's text, or null when the person cancels. */
export async function pickPrepFile(): Promise<string | null> {
  if (Platform.OS === 'web') return (await pickTextFileInBrowser('.grimoire-prep,.json'))?.text ?? null;
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }); // the extension has no MIME type
  if (result.canceled || !result.assets?.[0]) return null;
  return FileSystem.readAsStringAsync(result.assets[0].uri);
}

export const sharePrepFile = (text: string, filename: string, action: ExportAction = 'share'): Promise<void> =>
  shareText(text, filename, 'json', action);
