// A desktop backup's campaigns, their fights and its rule profiles kept on this device by a restore; nothing here replaced.
const mockSaved: unknown[] = [];
const mockEncounters: unknown[] = [];
const mockProfiles: unknown[] = [];
jest.mock('../../db/encounterRepo', () => ({
  ...jest.requireActual('../../db/encounterRepo'),
  loadAllEncounters: jest.fn(() => Promise.resolve([...mockEncounters])),
}));
jest.mock('../../db/campaignRepo', () => ({
  ...jest.requireActual('../../db/campaignRepo'),
  saveCampaign: jest.fn((c: unknown) => {
    mockSaved.push(c);
    return Promise.resolve();
  }),
  loadAllCampaigns: jest.fn(() => Promise.resolve(mockSaved)),
}));
const mockPictures: [string, string][] = [];
jest.mock('../../db/campaignPictureRepo', () => ({
  saveCampaignPicture: jest.fn(async (name: string, data: string) => void mockPictures.push([name, data])),
  loadCampaignPicture: jest.fn(async (name: string) => mockPictures.find(p => p[0] === name)?.[1] ?? null),
  deleteCampaignPicture: jest.fn(),
}));
jest.mock('../../db/customRuleProfileRepo', () => ({
  loadCustomRuleProfiles: () => Promise.resolve([...mockProfiles]),
  saveCustomRuleProfile: jest.fn(() => Promise.resolve()),
  deleteCustomRuleProfile: jest.fn(),
}));

import { desktopPartsForBackup, restoreDesktopParts } from '../desktopRestore';
import { useCampaignStore } from '../campaignStore';
import { useCustomRuleProfileStore } from '../customRuleProfileStore';
import { useDeviceStore } from '../deviceStore';
import { useEncounterStore } from '../encounterStore';
import { loadAllCampaigns } from '../../db/campaignRepo';
import type { PreparedEncounter } from '../../engine/types';

const backup = {
  packType: 'backup',
  characters: [],
  desktop: {
    formatVersion: 1,
    campaigns: {
      next: 2,
      campaigns: [
        {
          id: 'camp1',
          name: 'Lost Mine',
          party: [],
          rules: {},
          encounters: [{ id: 'enc1', name: 'Ambush', savedAt: 1, data: { combatants: [{ kind: 'monster', refId: 'goblin', maxHp: 7 }] } }],
          quests: [],
          sessionLog: [],
        },
      ],
    },
    ruleProfiles: [{ id: 'custom-rules-1', name: 'Gritty', baseRulesetId: 'dnd5e-2014', rules: { maxLevel: 10 } }],
  },
};

const drafts: PreparedEncounter[] = [];
beforeEach(() => {
  mockSaved.length = 0;
  mockPictures.length = 0;
  mockEncounters.length = 0;
  mockProfiles.length = 0;
  drafts.length = 0;
  useDeviceStore.setState({ session: { deviceId: 'dev-me', nickname: 'Dee', role: 'dm', campaignId: null } } as never);
  useCampaignStore.setState({ campaigns: [], activeCampaign: null, isDm: false } as never);
  useCustomRuleProfileStore.setState({ profiles: [], loaded: false });
  useEncounterStore.setState({
    encounters: [],
    saveEncounterDraft: jest.fn(async (e: PreparedEncounter) => {
      drafts.push(e);
      mockEncounters.push(e);
      useEncounterStore.setState(s => ({ encounters: [e, ...s.encounters] }));
    }),
  } as never);
});

it('keeps the campaigns with their fights and the rule profiles, and a second restore adds nothing', async () => {
  expect(await restoreDesktopParts(backup)).toEqual({ campaigns: 1, fights: 1, ruleProfiles: 1, skipped: [] });
  expect(useCampaignStore.getState().campaigns.map(c => [c.id, c.name, c.dmDeviceId])).toEqual([['camp1', 'Lost Mine', 'dev-me']]);
  expect(drafts).toHaveLength(1);
  expect(drafts[0]).toMatchObject({ campaignId: 'camp1', name: 'Ambush' });
  expect(useCustomRuleProfileStore.getState().profiles.find(p => p.id === 'custom-rules-1')).toMatchObject({
    name: 'Gritty',
    rules: { maxLevel: 10 },
  });

  // the same backup again: the campaign is here as it is and the profile the same, so nothing more comes in
  expect(await restoreDesktopParts(backup)).toEqual({ campaigns: 0, fights: 0, ruleProfiles: 0, skipped: [] });
  expect(useCampaignStore.getState().campaigns).toHaveLength(1);
  expect(useCustomRuleProfileStore.getState().profiles.filter(p => p.id.startsWith('custom-rules-1'))).toHaveLength(1);
  expect(drafts).toHaveLength(1);
});

it('brings the pages with the pictures they name, and no other file', async () => {
  const pages = [
    {
      id: 'p1',
      kind: 'place',
      name: 'Phandalin',
      also: ['the town', 7],
      text: 'A road',
      forPlayers: 'A town',
      picture: 'pic1.jpg',
      updatedAt: 5,
      later: 1,
    },
    { id: 'p2', kind: 'dragon', name: 'Cryovain' },
    { id: 'p4', name: 'Too large a map', picture: 'big.png' },
    { id: '', name: 'No id' },
    { id: 'p3', name: ' ' },
  ];
  const pictures = {
    'pic1.jpg': 'AAAA',
    'big.png': 'A'.repeat(12 * 1024 * 1024),
    'pic2.png': 'BBBB',
    '../evil.jpg': 'CCCC',
    'run.exe': 'DDDD',
  };
  const { campaigns } = backup.desktop;
  const withPages = {
    ...backup,
    desktop: { ...backup.desktop, campaigns: { ...campaigns, campaigns: [{ ...campaigns.campaigns[0], pages }], pictures } },
  };
  await restoreDesktopParts(withPages);
  expect(useCampaignStore.getState().campaigns[0].pages).toMatchObject([
    { id: 'p1', kind: 'place', name: 'Phandalin', also: ['the town'], text: 'A road', forPlayers: 'A town', picture: 'pic1.jpg', later: 1 },
    { id: 'p2', kind: 'note', name: 'Cryovain', text: '' },
    { id: 'p4', picture: 'big.png' },
  ]);
  expect(mockPictures).toEqual([['pic1.jpg', 'data:image/jpeg;base64,AAAA']]);
  expect(await restoreDesktopParts(withPages)).toMatchObject({ campaigns: 0 }); // the same backup adds nothing
});

it('does nothing for a phone backup', async () => {
  expect(await restoreDesktopParts({ packType: 'backup', characters: [] })).toEqual({
    campaigns: 0,
    fights: 0,
    ruleProfiles: 0,
    skipped: [],
  });
  expect(mockSaved).toEqual([]);
});

it('a fight never takes the place of one already here: it comes in under an id of its own', async () => {
  mockEncounters.push({ id: 'enc1', name: 'Mine', combatants: [] });
  await restoreDesktopParts(backup);
  expect(drafts).toHaveLength(1);
  expect(drafts[0].id).not.toBe('enc1');
});

it('a backup made here brings the campaign, its fights, the loose ones and the rule profiles back (audit of 2026-12-24, 2)', async () => {
  const camp = {
    id: 'camp7',
    name: 'The Ash Road',
    dmDeviceId: 'dev-me',
    joinCode: '',
    rules: { maxLevel: 20, customRules: {} },
    playerIds: [],
    characterIds: [],
    notes: 'Salt',
    createdAt: 1,
  };
  const fight = (id: string, campaignId?: string) => ({
    id,
    campaignId,
    name: id,
    tags: [],
    status: 'ready',
    combatants: [],
    groups: [],
    waves: [],
    environment: [],
    rewards: [],
    createdAt: 1,
    updatedAt: 1,
  });
  mockSaved.push(camp);
  mockEncounters.push(fight('f1', 'camp7'), fight('f2'));
  mockProfiles.push({
    id: 'custom-rules-1',
    name: 'Gritty',
    gameId: 'dnd',
    baseRulesetId: 'dnd5e-2014',
    rules: { maxLevel: 10 },
    source: { kind: 'local' },
    createdAt: 1,
    updatedAt: 1,
  });
  const parts = await desktopPartsForBackup();
  // a new phone: nothing here
  for (const list of [mockSaved, mockEncounters, mockProfiles]) list.length = 0;
  useEncounterStore.setState({ encounters: [] });
  useCustomRuleProfileStore.setState({ profiles: [], loaded: false });
  const pack = JSON.parse(JSON.stringify({ packType: 'backup', characters: [], deviceId: 'dev-old', desktop: parts })) as unknown;
  expect(await restoreDesktopParts(pack)).toEqual({ campaigns: 1, fights: 2, ruleProfiles: 1, skipped: [] });
  expect(drafts.map(f => [f.id, f.campaignId])).toEqual([
    ['f1', 'camp7'],
    ['f2', undefined],
  ]);
  expect(useCampaignStore.getState().campaigns.map(c => [c.name, c.notes])).toEqual([['The Ash Road', 'Salt']]);
});

it('a backup made here carries the pages and the pictures they name, and restoring it here adds nothing', async () => {
  const page = { id: 'p1', kind: 'place', name: 'Salt Gate', text: 'A door', picture: 'pic_1.jpg', folder: 'Session 5', updatedAt: 5 };
  mockSaved.push({
    id: 'camp7',
    name: 'The Ash Road',
    dmDeviceId: 'dev-me',
    joinCode: '',
    rules: { maxLevel: 20, customRules: {} },
    playerIds: [],
    characterIds: [],
    notes: '',
    createdAt: 1,
    pages: [page],
    pageFolders: ['Session 5', 'Empty yet'],
  });
  mockPictures.push(['pic_1.jpg', 'data:image/jpeg;base64,AAAA'], ['pic_other.jpg', 'data:image/jpeg;base64,BBBB']);
  const parts = await desktopPartsForBackup();
  const pack = JSON.parse(JSON.stringify({ packType: 'backup', characters: [], deviceId: 'dev-me', desktop: parts })) as unknown;
  expect(pack).toMatchObject({
    desktop: {
      campaigns: { campaigns: [{ pages: [page], pageFolders: ['Empty yet', 'Session 5'] }], pictures: { 'pic_1.jpg': 'AAAA' } },
    },
  });
  expect(Object.keys(parts.campaigns.pictures ?? {})).toEqual(['pic_1.jpg']);
  expect(await restoreDesktopParts(pack)).toMatchObject({ campaigns: 0 });
  // a new phone
  mockSaved.length = 0;
  mockPictures.length = 0;
  expect(await restoreDesktopParts(pack)).toMatchObject({ campaigns: 1 });
  expect(useCampaignStore.getState().campaigns[0].pages).toMatchObject([page]);
  expect(useCampaignStore.getState().campaigns[0].pageFolders).toEqual(['Empty yet', 'Session 5']);
  expect(mockPictures).toEqual([['pic_1.jpg', 'data:image/jpeg;base64,AAAA']]);
});

it('no backup is made when the campaigns cannot be read', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  (loadAllCampaigns as jest.Mock).mockRejectedValueOnce(new Error('disk'));
  await expect(desktopPartsForBackup()).rejects.toThrow('campaigns');
});
