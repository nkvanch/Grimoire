// src/io/monsterFile.ts
// A file with monsters in it, as text: a PDF, read page by page out of the file itself (a book can be 150 MB); a file another tool saved (JSON)
// or a Grimoire pack; a text or Markdown file. What the text holds is content/monsters/importMonsters.ts.
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { bookText, type Piece } from '../content/pdf/pageOrder';
import { openPdf } from '../content/pdf/pdfText';
import { pickTextFileInBrowser } from './browserFiles';
import { readDocument, type CampaignDocument } from './campaignFiles';

const MAX_DATA_BYTES = 25 * 1024 * 1024; // as for a homebrew package
const DATA = /\.(json|grimoire-pack)$/i;
const ENDING = /\.(pdf|json|grimoire-pack|md|markdown|txt)$/i;

/**
 * One picked file, or null when the person cancels or stops it. A long PDF tells how far it is (`progress`) and asks before each page whether
 * to go on (`stopped`).
 */
export async function pickMonsterFile(
  progress: (page: number, pages: number) => void,
  stopped: () => boolean,
): Promise<CampaignDocument | null> {
  if (Platform.OS === 'web') {
    const file = await pickTextFileInBrowser('.md,.markdown,.txt,.json,.grimoire-pack');
    return file && { title: file.name.replace(ENDING, ''), text: file.text };
  }
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  const file = result.assets?.[0];
  if (!file) return null;
  if (/\.pdf$/i.test(file.name) || file.mimeType === 'application/pdf') {
    const text = await readPdf(file.uri, progress, stopped);
    return text === null ? null : { title: file.name.replace(ENDING, ''), text };
  }
  if (!ENDING.test(file.name))
    throw new Error(`${file.name} is not a file Grimoire can read monsters from. Save it as a PDF or a text file first.`);
  if (!DATA.test(file.name)) return readDocument(file);
  if ((file.size ?? 0) > MAX_DATA_BYTES) throw new Error(`${file.name} is over 25 MB, more than Grimoire can read at once.`);
  return { title: file.name.replace(ENDING, ''), text: await FileSystem.readAsStringAsync(file.uri) };
}

async function readPdf(uri: string, progress: (page: number, pages: number) => void, stopped: () => boolean): Promise<string | null> {
  const handle = new File(uri).open();
  try {
    const pdf = openPdf((from, length) => {
      handle.offset = from;
      return handle.readBytes(length);
    }, handle.size ?? 0);
    const pages: Piece[][] = [];
    let shown = 0;
    while (pages.length < pdf.pages) {
      if (Date.now() - shown > 200) {
        progress(pages.length + 1, pdf.pages);
        await new Promise(resolve => setTimeout(resolve)); // the page is drawn and a tap is heard
        if (stopped()) return null;
        shown = Date.now();
      }
      pages.push(pdf.page(pages.length));
    }
    const text = bookText(pages);
    if (!text.trim())
      throw new Error('This PDF holds only pictures of its pages, no text. Copy the text out of the picture with your phone first.');
    return text;
  } finally {
    handle.close();
  }
}
