// Decision 7 (2026-11-25), as the desktop restores: a backup character already on this device is replaced or added as a copy, the
// person's choice, and afterwards "Delete what this restore added" removes the new characters and copies, never one that was here.
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));
jest.mock('../store/savedData', () => ({
  ...jest.requireActual('../store/savedData'),
  loadAllEntityMeta: jest.fn(() =>
    Promise.resolve([{ id: 'aria', kind: 'character', name: 'Aria', level: 1, classId: '', hp: 0, updatedAt: 0 }]),
  ),
  recordInstalledPack: jest.fn(() => Promise.resolve()),
  getMeta: jest.fn(() => Promise.resolve(mockKept.current)),
  setMeta: jest.fn((_k: string, v: string) => {
    mockKept.current = v;
    return Promise.resolve();
  }),
}));
jest.mock('../io/backupIO', () => ({ ...jest.requireActual('../io/backupIO'), pickAndValidateBackup: jest.fn() }));
const mockRestoreDesktop = jest.fn(async (_pack: unknown) => ({ campaigns: 0, ruleProfiles: 0, skipped: [] as string[] }));
jest.mock('../store/desktopRestore', () => ({ restoreDesktopParts: (p: unknown) => mockRestoreDesktop(p) }));
const mockAlert = jest.fn();
const mockKept: { current: string | null } = { current: null };
jest.mock('../utils/alert', () => ({ Alert: { alert: (...a: unknown[]) => mockAlert(...a) } }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import BackupScreen from '../../app/backup';
import { useCharacterStore } from '../store/characterStore';
import { pickAndValidateBackup } from '../io/backupIO';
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
/** Presses the nearest pressable around the text that reads exactly `label`. */
const pressText = (r: TestRenderer.ReactTestRenderer, label: string) =>
  act(async () => {
    let n: TestRenderer.ReactTestInstance | null = r.root.findAll(x => x.props.children === label)[0];
    while (n && typeof n.props.onPress !== 'function') n = n.parent;
    await n!.props.onPress();
  });

it('a character already here can be added as a copy; the new ones and the copy can be deleted again, the old one stays', async () => {
  const applyIncomingEntity = jest.fn(async (e: Entity) => {
    useCharacterStore.setState(st => ({ characters: [...st.characters.filter(c => c.id !== e.id), e] }));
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

it("a desktop backup's campaigns and house rule profiles are listed before the import and restored with it", async () => {
  mockRestoreDesktop.mockResolvedValue({ campaigns: 1, ruleProfiles: 2, skipped: ['Other (rules mygame, not on this device)'] });
  useCharacterStore.setState({ characters: [], applyIncomingEntity: jest.fn(async () => {}) } as never);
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
  expect(texts(r)).toContain('Restored 1 campaign and 2 house rule profiles. Not restored: Other (rules mygame, not on this device).');
  act(() => r.unmount());
});
