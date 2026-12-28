// src/io/campaignFiles.ts
// A campaign's pages as files (engine/campaignMarkdown.ts says what is in them): Markdown files picked together with their pictures, and a
// folder that Obsidian opens, made where the person chooses.
import { Platform } from 'react-native';
import { Directory } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { safeFileName, type MarkdownFile } from '../engine/campaignMarkdown';
import { pickTextFileInBrowser } from './browserFiles';

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const DOCUMENT = /\.(md|markdown|txt)$/i;
const PICTURE = /\.(png|jpe?g|webp|gif|bmp)$/i;

export type CampaignDocument = { title: string; text: string };
export type PickedCampaignFiles = { documents: CampaignDocument[]; pictures: { name: string; uri: string }[] };

/** A picked Markdown or text file. Fails, saying which, on one that is too large or is not text. */
export async function readDocument(file: DocumentPicker.DocumentPickerAsset): Promise<CampaignDocument> {
  if (!DOCUMENT.test(file.name)) throw new Error(`${file.name} is not a Markdown or text file.`);
  if ((file.size ?? 0) > MAX_DOCUMENT_BYTES) throw new Error(`${file.name} is over 5 MB. Split it into smaller files first.`);
  const text = await FileSystem.readAsStringAsync(file.uri);
  if (/[\0\uFFFD]/.test(text)) throw new Error(`${file.name} is not a text file Grimoire can read (it has to be UTF-8).`);
  return { title: file.name.replace(DOCUMENT, ''), text };
}

/** The picked files, or null when the person cancels. Fails, saying which, on one that is too large or is not text. */
export async function pickCampaignFiles(): Promise<PickedCampaignFiles | null> {
  if (Platform.OS === 'web') {
    const file = await pickTextFileInBrowser('.md,.markdown,.txt');
    return file && { documents: [{ title: file.name.replace(DOCUMENT, ''), text: file.text }], pictures: [] };
  }
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return null;
  const documents: CampaignDocument[] = [];
  for (const file of result.assets.filter(f => !PICTURE.test(f.name))) {
    documents.push(await readDocument(file));
  }
  if (documents.length === 0) throw new Error('Pick at least one Markdown file (.md). Pictures come in with the pages that name them.');
  return { documents, pictures: result.assets.filter(f => PICTURE.test(f.name)).map(f => ({ name: f.name, uri: f.uri })) };
}

/** Whether this device can write a folder of files (a browser cannot). */
export const CAN_EXPORT_FOLDER = Platform.OS !== 'web';

/**
 * Asks where, makes a new folder there by this name and writes the files into it, those of a folder of pages in one of their own and the
 * pictures in "pictures". Returns the folder's name, or null when the person cancels. The folder is always a new one ("name 2"): what was
 * changed in Obsidian since the last export stays as it is.
 */
export async function exportCampaignFolder(
  folderName: string,
  files: readonly MarkdownFile[],
  pictures: readonly { name: string; dataUri: string }[],
): Promise<string | null> {
  let where: Directory;
  try {
    where = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (/cancel/i.test(String(e))) return null;
    throw e;
  }
  const base = safeFileName(folderName);
  const taken = new Set(where.list().map(entry => entry.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  const folder = where.createDirectory(name);
  const inside = new Map<string, Directory>([['', folder]]);
  const within = (directory: string): Directory => {
    const made = inside.get(directory) ?? folder.createDirectory(directory);
    inside.set(directory, made);
    return made;
  };
  for (const { name: path, text } of files) {
    const slash = path.indexOf('/');
    within(path.slice(0, Math.max(slash, 0)))
      .createFile(path.slice(slash + 1), 'text/markdown')
      .write(text);
  }
  for (const { name: picture, dataUri } of pictures) {
    const type = dataUri.slice(5, dataUri.indexOf(';'));
    within('pictures')
      .createFile(picture, type)
      .write(dataUri.slice(dataUri.indexOf(',') + 1), { encoding: 'base64' });
  }
  return name;
}
