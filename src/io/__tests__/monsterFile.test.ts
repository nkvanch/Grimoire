// A picked file with monsters in it: a PDF is read out of the file piece by piece, and what cannot be read says why.
const mockPicked = jest.fn();
const mockText = jest.fn();
let mockBytes = new Uint8Array();
const mockClose = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: () => mockPicked() }));
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: () => mockText() }));
jest.mock('expo-file-system', () => ({
  File: class {
    open() {
      return {
        offset: 0,
        size: mockBytes.length,
        readBytes(length: number) {
          return mockBytes.slice(this.offset, this.offset + length);
        },
        close: mockClose,
      };
    }
  },
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importMonsters } from '../../content/monsters/importMonsters';
import { pickMonsterFile } from '../monsterFile';

const pick = (name: string, more: object = {}) => mockPicked.mockResolvedValue({ assets: [{ name, uri: 'file:///x', ...more }] });
const srd = () => new Uint8Array(readFileSync(join(__dirname, '../../../third_party/wotc/srd/5.2.1/SRD_CC_v5.2.1.pdf')));
beforeEach(() => jest.clearAllMocks());

it('reads a book page by page and says how far it is', async () => {
  pick('Book of 2024.pdf');
  mockBytes = srd();
  const progress = jest.fn();
  const file = await pickMonsterFile(progress, () => false);
  expect(file?.title).toBe('Book of 2024');
  expect(importMonsters(file!.text, []).length).toBeGreaterThan(300);
  expect(progress).toHaveBeenCalledWith(1, 364);
  expect(mockClose).toHaveBeenCalledTimes(1);
}, 30_000); // a whole book: some 3 s alone, more beside the other tests

it('stops when asked', async () => {
  pick('Book.pdf');
  mockBytes = srd();
  expect(await pickMonsterFile(jest.fn(), () => true)).toBeNull();
  expect(mockClose).toHaveBeenCalledTimes(1);
});

it('says why a file cannot be read', async () => {
  pick('Book.pdf');
  mockBytes = new Uint8Array([1, 2, 3]);
  await expect(pickMonsterFile(jest.fn(), () => false)).rejects.toThrow('not a PDF');
  expect(mockClose).toHaveBeenCalledTimes(1);
  pick('Beasts.json', { size: 26 * 1024 * 1024 });
  await expect(pickMonsterFile(jest.fn(), () => false)).rejects.toThrow('over 25 MB');
  pick('Beasts.docx');
  await expect(pickMonsterFile(jest.fn(), () => false)).rejects.toThrow('not a file Grimoire can read monsters from');
});

it('takes JSON, a pack and text as they are', async () => {
  mockText.mockResolvedValue('{"monster": []}');
  for (const name of ['Bog.json', 'Bog.grimoire-pack', 'Bog.md']) {
    pick(name);
    expect(await pickMonsterFile(jest.fn(), () => false)).toEqual({ title: 'Bog', text: '{"monster": []}' });
  }
  mockPicked.mockResolvedValue({ canceled: true, assets: null });
  expect(await pickMonsterFile(jest.fn(), () => false)).toBeNull();
});
