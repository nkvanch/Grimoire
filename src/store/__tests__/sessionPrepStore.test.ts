// The session prep store (decision 3 of 2026-11-25): a prep built from an offline campaign, revision rising each time; one received
// sealed to this device kept by the contract's rule; a file opened; a blocked one becoming this device's own campaign once seated DM.
import { InMemoryKv } from '../../session/kv';

const mockKv = new InMemoryKv();
let mockRandom = 1;
jest.mock('../../db/sessionDocRepo', () => ({ getSessionKv: () => mockKv }));
jest.mock('../../db/deviceRepo', () => ({
  ...jest.requireActual('../../db/deviceRepo'),
  getOrCreateDeviceSecret: jest.fn(() => Promise.resolve('BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=')), // 32 x 0x07
}));
jest.mock('../../db/campaignRepo', () => ({
  ...jest.requireActual('../../db/campaignRepo'),
  saveCampaign: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(n).map(() => (mockRandom = (mockRandom * 41 + 3) % 251)),
}));

import { x25519 } from '@noble/curves/ed25519';
import { buildPrepFor, keyFingerprint, sendPrep, usePrepStore } from '../sessionPrepStore';
import { useCampaignStore } from '../campaignStore';
import { useEncounterStore } from '../encounterStore';
import { useDeviceStore } from '../deviceStore';
import { saveCampaign } from '../../db/campaignRepo';
import { sealBox } from '../../session/prepBox';
import type { Campaign } from '../../engine/types';

const me = new Uint8Array(32).fill(7);
const dmSecret = new Uint8Array(32).fill(9);
const CURSE = {
  id: 'c1',
  name: 'Curse',
  dmDeviceId: 'dev-me',
  notes: 'The bell tolls.',
  quests: [{ id: 'q1', name: 'Find the bell', description: '', status: 'active' }],
  sessionLog: [],
  characterIds: [],
  rulesetId: 'dnd5e-2014',
} as unknown as Campaign;

beforeEach(async () => {
  await mockKv.delete('prep/received');
  await mockKv.delete('prep/revision/c1');
  usePrepStore.setState({ kept: [], loaded: true, sent: [], lastExport: null, notice: null });
  useDeviceStore.setState({ session: { deviceId: 'dev-me', nickname: 'Dee', role: 'dm', campaignId: null } } as never);
  useCampaignStore.setState({ campaigns: [CURSE], activeCampaign: null, isDm: false } as never);
  useEncounterStore.setState({ encounters: [] } as never);
});

it("builds a campaign's prep from its parts, its revision rising each time", async () => {
  const first = await buildPrepFor('c1', 'full');
  const second = await buildPrepFor('c1', 'blocked');
  expect(first).toMatchObject({
    format: 'grimoire-session-prep',
    campaignId: 'c1',
    campaignName: 'Curse',
    rulesetId: 'dnd5e-2014',
    revision: 1,
    view: 'full',
    from: { deviceId: 'dev-me', nickname: 'Dee' },
    payload: { notes: 'The bell tolls.', quests: [{ id: 'q1', title: 'Find the bell' }], sessionLog: [], preparedFights: [] },
  });
  expect(second).toMatchObject({ revision: 2, view: 'blocked' });
});

it("never sends the DM's pages with a prep", async () => {
  const pages = [{ id: 'p1', kind: 'person', name: 'The traitor', text: 'SECRET', updatedAt: 1 }];
  useCampaignStore.setState({ campaigns: [{ ...CURSE, pages }] } as never);
  expect(JSON.stringify(await buildPrepFor('c1', 'full'))).not.toMatch(/SECRET|traitor/);
});

it('keeps a prep sealed to this device, updates it from the same sender, and says why one is refused', async () => {
  const env = (revision: number, over: object = {}) => JSON.stringify({ ...((await_built as object) ?? {}), revision, ...over });
  const await_built = await buildPrepFor('c1', 'full');
  const toMe = x25519.getPublicKey(me);
  const random = (n: number) => new Uint8Array(n).fill(3);
  await usePrepStore.getState().receiveSealed('Dee', sealBox(env(1), dmSecret, toMe, random));
  expect(usePrepStore.getState().kept).toHaveLength(1);
  await usePrepStore.getState().receiveSealed('Dee', sealBox(env(4), dmSecret, toMe, random));
  expect(usePrepStore.getState().kept.map(k => k.envelope.revision)).toEqual([4]);
  expect(usePrepStore.getState().notice).toContain('updated (revision 4)');
  await usePrepStore.getState().receiveSealed('Dee', sealBox(env(5, { payloadFormat: 2 }), dmSecret, toMe, random));
  expect(usePrepStore.getState().notice).toBe(
    'A session prep from Dee was not opened: This session prep is in a newer format (2) than this app reads (1). Update the app to open it.',
  );
  expect(await usePrepStore.getState().openFile('not json')).toEqual({ refused: 'This is not a session prep this app can read.' });
});

it("a blocked prep becomes this device's own campaign when it is seated DM for it", async () => {
  const blocked = await buildPrepFor('c1', 'blocked');
  useCampaignStore.setState({ campaigns: [], loadCampaigns: jest.fn(() => Promise.resolve()) } as never);
  const outcome = await usePrepStore.getState().openFile(JSON.stringify({ ...(blocked as object), campaignId: 'c-other' }));
  expect(outcome).toBe('kept');
  expect(await usePrepStore.getState().unlockSeated('c-other')).toBe(1);
  expect(saveCampaign).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'c-other',
      name: 'Curse',
      dmDeviceId: 'dev-me',
      notes: 'The bell tolls.',
      quests: [expect.objectContaining({ name: 'Find the bell' })],
    }),
  );
  expect(usePrepStore.getState().kept[0].unlocked).toBe(true);
  expect(await usePrepStore.getState().unlockSeated('c-other')).toBe(0); // once
});

it('a blocked prep for a campaign already on this device never changes it, and imported fights get fresh ids', async () => {
  const encounterSaves: { id: string }[] = [];
  useEncounterStore.setState({
    encounters: [
      {
        id: 'mine',
        campaignId: 'c1',
        name: 'Mine',
        combatants: [],
        tags: [],
        status: 'ready',
        groups: [],
        waves: [],
        environment: [],
        rewards: [],
        createdAt: 0,
        updatedAt: 0,
      },
    ],
    saveEncounterDraft: jest.fn(async (e: { id: string }) => void encounterSaves.push(e)),
  } as never);
  const blocked = (await buildPrepFor('c1', 'blocked')) as Record<string, unknown>;
  const updateCampaign = jest.fn();
  useCampaignStore.setState({ updateCampaign } as never);
  (saveCampaign as jest.Mock).mockClear();
  await usePrepStore.getState().openFile(JSON.stringify(blocked));
  expect(await usePrepStore.getState().unlockSeated('c1')).toBe(1); // now readable here
  expect(updateCampaign).not.toHaveBeenCalled();
  expect(saveCampaign).not.toHaveBeenCalled();

  useCampaignStore.setState({ campaigns: [], loadCampaigns: jest.fn(() => Promise.resolve()) } as never);
  await usePrepStore.getState().openFile(JSON.stringify({ ...blocked, campaignId: 'c-new', revision: 9 }));
  await usePrepStore.getState().unlockSeated('c-new');
  expect(encounterSaves.map(e => e.id)).toHaveLength(1);
  expect(encounterSaves[0].id).not.toBe('mine');
});

it("the DM's device keeps a participant's first key and asks before sending to a changed one", async () => {
  const peer = { sendPrep: jest.fn(() => 'op') };
  const k1 = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';
  const k2 = 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=';
  await mockKv.delete('prep/pinned-keys');
  expect(await sendPrep(peer, 'bob', k1, 'c1', 'full')).toBeNull();
  expect(await sendPrep(peer, 'bob', k2, 'c1', 'full')).toBe('key-changed');
  expect(peer.sendPrep).toHaveBeenCalledTimes(1);
  expect(await sendPrep(peer, 'bob', k2, 'c1', 'full', true)).toBeNull();
  expect(await sendPrep(peer, 'bob', k2, 'c1', 'full')).toBeNull();
  expect(keyFingerprint(k1)).toMatch(/^[0-9A-F]{4} [0-9A-F]{4}$/);
});
