// Decision 7 (2026-11-25), as the desktop restores: a backup character already on this device is replaced or added as a copy, the
// person's choice, and afterwards "Delete what this restore added" removes the new characters and copies, never one that was here.
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));
jest.mock('../store/savedData', () => ({
  ...jest.requireActual('../store/savedData'),
  loadAllEntityMeta: jest.fn(() =>
    Promise.resolve([{ id: 'aria', kind: 'character', name: 'Aria', level: 1, classId: '', hp: 0, updatedAt: 0 }]),
  ),
  recordInstalledPack: jest.fn(() => Promise.resolve()),
  loadInstalledPacks: jest.fn(() => Promise.resolve(mockInstalled.current)),
  getMeta: jest.fn(() => Promise.resolve(mockKept.current)),
  setMeta: jest.fn((_k: string, v: string) => {
    mockKept.current = v;
    return Promise.resolve();
  }),
}));
jest.mock('../io/backupIO', () => ({
  ...jest.requireActual('../io/backupIO'),
  pickAndValidateBackup: jest.fn(),
  exportBackup: jest.fn(() => Promise.resolve()),
}));
const mockRestoreDesktop = jest.fn(async (_pack: unknown) => ({ campaigns: 0, fights: 0, ruleProfiles: 0, skipped: [] as string[] }));
const mockPartsForBackup = jest.fn(async (): Promise<unknown> => ({}));
jest.mock('../store/desktopRestore', () => ({
  restoreDesktopParts: (p: unknown) => mockRestoreDesktop(p),
  desktopPartsForBackup: () => mockPartsForBackup(),
}));
const mockAlert = jest.fn();
const mockKept: { current: string | null } = { current: null };
const mockInstalled: { current: unknown[] } = { current: [] };
jest.mock('../utils/alert', () => ({ Alert: { alert: (...a: unknown[]) => mockAlert(...a) } }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import BackupScreen from '../../app/backup';
import { useCharacterStore } from '../store/characterStore';
import { useHomebrewStore } from '../store/homebrewStore';
import { exportBackup, pickAndValidateBackup } from '../io/backupIO';
import { recordInstalledPack } from '../store/savedData';
import { makeEmptyEntity } from '../engine/defaults';
import type { Entity } from '../engine/types';

const named = (id: string, name: string): Entity => {
  const e = makeEmptyEntity(id, 'character');
  return { ...e, identity: { ...e.identity, name } };
};
const texts = (r: TestRenderer.ReactTestRenderer) => JSON.stringify(r.toJSON());
const press = (r: TestRenderer.ReactTestRenderer, pick: (props: Record<string, unknown>) => boolean) =>
  act(async () => {
    await r.root.findAll(n => typeof n.props.onPress === 'function' && pick(n.props))[0].props.onPress();
  });
/** Presses the pressable around the text that reads exactly `label` (a section's title may read the same as its button). */
const pressText = (r: TestRenderer.ReactTestRenderer, label: string) =>
  act(async () => {
    const pressable = (x: TestRenderer.ReactTestInstance | null): TestRenderer.ReactTestInstance | null =>
      !x || typeof x.props.onPress === 'function' ? x : pressable(x.parent);
    await r.root
      .findAll(x => x.props.children === label)
      .map(pressable)
      .find(Boolean)!
      .props.onPress();
  });

it('a character already here can be added as a copy; the new ones and the copy can be deleted again, the old one stays', async () => {
  const applyIncomingEntity = jest.fn(async (e: Entity) => {
    useCharacterStore.setState(st => ({ characters: [...st.characters.filter(c => c.id !== e.id), e] }));
    return true; // written to the device
  });
  const deleteCharacter = jest.fn();
  useCharacterStore.setState({ characters: [named('aria', 'Aria')], applyIncomingEntity, deleteCharacter } as never);
  (pickAndValidateBackup as jest.Mock).mockResolvedValue({
    pack: {
      formatVersion: 1,
      packType: 'backup',
      createdAt: 1,
      appVersion: '1',
      deviceId: null,
      characters: [named('aria', 'Aria'), named('greta', 'Greta')],
      homebrew: {},
    },
    characterCount: 2,
    homebrewCount: 0,
    genericCount: 0,
    suggestedName: 'backup',
  });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  await pressText(r, 'Choose File…');
  expect(texts(r)).toContain('Already on this device');
  await press(r, p => p.accessibilityLabel === 'Aria: Add a copy');
  await pressText(r, 'Import');

  const saved = applyIncomingEntity.mock.calls.map(c => c[0]);
  expect(saved.map(e => e.identity.name)).toEqual(['Aria (copy)', 'Greta']);
  const copyId = saved[0].id;
  expect(copyId).not.toBe('aria');
  expect(texts(r)).toContain('Delete what this restore added (');

  // kept after leaving the screen, until the next restore
  act(() => r.unmount());
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  expect(texts(r)).toContain('Delete what this restore added (');

  await press(r, p => p.testID === 'backup-delete-added');
  const buttons = mockAlert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];
  act(() => buttons.find(b => b.text === 'Delete')!.onPress!());
  expect(deleteCharacter.mock.calls.map(c => c[0])).toEqual([copyId, 'greta']);
  act(() => r.unmount());
});

it('a character the device could not write stops the restore: it is named, and nothing says it was imported (audit 2026-12-08, 11)', async () => {
  const applyIncomingEntity = jest.fn(async (e: Entity) => e.identity.name !== 'Greta'); // Greta's write fails
  useCharacterStore.setState({ characters: [], applyIncomingEntity } as never);
  mockAlert.mockClear();
  (pickAndValidateBackup as jest.Mock).mockResolvedValue({
    pack: {
      formatVersion: 1,
      packType: 'backup',
      createdAt: 1,
      appVersion: '1',
      deviceId: null,
      characters: [named('aria', 'Aria'), named('greta', 'Greta'), named('tess', 'Tess')],
      homebrew: {},
    },
    characterCount: 3,
    homebrewCount: 0,
    genericCount: 0,
    suggestedName: 'backup',
  });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  await pressText(r, 'Choose File…');
  await pressText(r, 'Import');

  expect(applyIncomingEntity.mock.calls.map(c => c[0].identity.name)).toEqual(['Aria', 'Greta']); // Tess is not tried after the failure
  const said = mockAlert.mock.calls.map(c => `${c[0]} ${c[1]}`).join(' | ');
  expect(said).toContain('Import failed partway through');
  expect(said).toContain('Greta could not be saved');
  expect(said).not.toContain('Imported 3');
  act(() => r.unmount());
});

it('homebrew is written before characters: when a homebrew record cannot be saved, no character has been replaced (audit 2026-12-08, 14)', async () => {
  const applyIncomingEntity = jest.fn(async () => true);
  useCharacterStore.setState({ characters: [], applyIncomingEntity } as never);
  const saveItems = useHomebrewStore.getState().saveItems;
  useHomebrewStore.setState({
    saveItems: jest.fn(async () => {
      throw new Error('disk full');
    }),
  } as never);
  mockAlert.mockClear();
  (pickAndValidateBackup as jest.Mock).mockResolvedValue({
    pack: {
      formatVersion: 1,
      packType: 'backup',
      createdAt: 1,
      appVersion: '1',
      deviceId: null,
      characters: [named('greta', 'Greta')],
      homebrew: { races: [{ id: 'tideborn', name: 'Tideborn', features: [] }] },
    },
    characterCount: 1,
    homebrewCount: 1,
    genericCount: 0,
    suggestedName: 'backup',
  });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  await pressText(r, 'Choose File…');
  await pressText(r, 'Import');

  expect(mockAlert.mock.calls.map(c => c[0])).toContain('Import failed partway through');
  expect(applyIncomingEntity).not.toHaveBeenCalled();
  act(() => r.unmount());
  useHomebrewStore.setState({ saveItems } as never);
});

it("a desktop backup's campaigns and house rule profiles are listed before the import and restored with it", async () => {
  mockRestoreDesktop.mockResolvedValue({ campaigns: 1, fights: 3, ruleProfiles: 2, skipped: ['Other (rules mygame, not on this device)'] });
  useCharacterStore.setState({ characters: [], applyIncomingEntity: jest.fn(async () => true) } as never);
  const pack = {
    formatVersion: 1,
    packType: 'backup',
    createdAt: 1,
    appVersion: '1',
    deviceId: null,
    characters: [],
    homebrew: {},
    desktop: { campaigns: { campaigns: [{ id: 'camp1', name: 'Lost Mine' }] }, ruleProfiles: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
  };
  (pickAndValidateBackup as jest.Mock).mockResolvedValue({
    pack,
    characterCount: 0,
    homebrewCount: 0,
    genericCount: 0,
    suggestedName: 'b',
  });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  await pressText(r, 'Choose File…');
  expect(texts(r)).toContain('"Campaigns"');
  expect(texts(r)).toContain('"House rule profiles"');
  await pressText(r, 'Import');
  expect(mockRestoreDesktop).toHaveBeenCalledWith(pack);
  expect(texts(r)).toContain(
    'Restored 1 campaign, 3 prepared fights and 2 house rule profiles. Not restored: Other (rules mygame, not on this device).',
  );
  act(() => r.unmount());
});

it('a pack imported here owns only the records it added, so removing it leaves what was here before (audit of 2026-12-24, 7)', async () => {
  const real = useHomebrewStore.getState();
  const mine = { id: 'tideborn', name: 'Tideborn', features: [] };
  const theirs = { id: 'stoneling', name: 'Stoneling', features: [] }; // another pack brought it, just as it is in this one
  const saveItems = jest.fn(async () => {});
  useHomebrewStore.setState({ races: [mine, theirs], saveItems } as never);
  mockInstalled.current = [{ id: 'other', name: 'Another Pack', importedAt: 1, itemRefs: [{ type: 'race', id: 'stoneling' }] }];
  (recordInstalledPack as jest.Mock).mockClear();
  (pickAndValidateBackup as jest.Mock).mockResolvedValue({
    pack: {
      formatVersion: 1,
      packType: 'content-pack',
      createdAt: 1,
      appVersion: '1',
      deviceId: null,
      characters: [],
      homebrew: { races: [mine, theirs, { id: 'emberkin', name: 'Emberkin', features: [] }] },
    },
    characterCount: 0,
    homebrewCount: 3,
    genericCount: 0,
    suggestedName: 'Shore folk',
  });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  await pressText(r, 'Choose File…');
  await pressText(r, 'Import');
  expect(saveItems).toHaveBeenCalledTimes(1); // the whole file at once: one record at a time took minutes for a big pack
  expect((recordInstalledPack as jest.Mock).mock.calls.map(c => c[2])).toEqual([
    [
      { type: 'race', id: 'emberkin' },
      { type: 'race', id: 'stoneling', shared: 'theirs' },
    ],
  ]);
  act(() => r.unmount());
  mockInstalled.current = [];
  useHomebrewStore.setState({ races: real.races, saveItems: real.saveItems } as never);
});

it('Export hands over the campaigns, prepared fights and house rules with the characters (audit of 2026-12-24, 2)', async () => {
  const parts = { formatVersion: 1, campaigns: { next: 1, campaigns: [{ id: 'camp1' }] }, ruleProfiles: [], looseFights: [] };
  mockPartsForBackup.mockResolvedValueOnce(parts);
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<BackupScreen />);
  });
  await pressText(r, 'Export Backup');
  expect((exportBackup as jest.Mock).mock.calls.at(-1)).toContain(parts);

  // parts that cannot be read stop the backup: one without them would pass for a whole one
  (exportBackup as jest.Mock).mockClear();
  mockAlert.mockClear();
  mockPartsForBackup.mockRejectedValueOnce(new Error('Your campaigns could not be read'));
  await pressText(r, 'Export Backup');
  expect(exportBackup).not.toHaveBeenCalled();
  expect(mockAlert.mock.calls[0]).toEqual(['Export failed', 'Your campaigns could not be read']);
  act(() => r.unmount());
});
