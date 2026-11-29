// A desktop backup's campaigns, their fights and its rule profiles kept on this device by a restore; nothing here replaced.
const mockSaved: unknown[] = [];
jest.mock('../../db/campaignRepo', () => ({
  ...jest.requireActual('../../db/campaignRepo'),
  saveCampaign: jest.fn((c: unknown) => {
    mockSaved.push(c);
    return Promise.resolve();
  }),
  loadAllCampaigns: jest.fn(() => Promise.resolve(mockSaved)),
}));
jest.mock('../../db/customRuleProfileRepo', () => ({
  loadCustomRuleProfiles: () => Promise.resolve([]),
  saveCustomRuleProfile: jest.fn(() => Promise.resolve()),
  deleteCustomRuleProfile: jest.fn(),
}));

import { restoreDesktopParts } from '../desktopRestore';
import { useCampaignStore } from '../campaignStore';
import { useCustomRuleProfileStore } from '../customRuleProfileStore';
import { useDeviceStore } from '../deviceStore';
import { useEncounterStore } from '../encounterStore';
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
  drafts.length = 0;
  useDeviceStore.setState({ session: { deviceId: 'dev-me', nickname: 'Dee', role: 'dm', campaignId: null } } as never);
  useCampaignStore.setState({ campaigns: [], activeCampaign: null, isDm: false } as never);
  useCustomRuleProfileStore.setState({ profiles: [], loaded: false });
  useEncounterStore.setState({
    saveEncounterDraft: jest.fn(async (e: PreparedEncounter) => {
      drafts.push(e);
    }),
  } as never);
});

it('keeps the campaigns with fresh fight ids and the rule profiles, and a second restore adds nothing', async () => {
  expect(await restoreDesktopParts(backup)).toEqual({ campaigns: 1, ruleProfiles: 1, skipped: [] });
  expect(useCampaignStore.getState().campaigns.map(c => [c.id, c.name, c.dmDeviceId])).toEqual([['camp1', 'Lost Mine', 'dev-me']]);
  expect(drafts).toHaveLength(1);
  expect(drafts[0]).toMatchObject({ campaignId: 'camp1', name: 'Ambush' });
  expect(drafts[0].id).not.toBe('enc1');
  expect(useCustomRuleProfileStore.getState().profiles.find(p => p.id === 'custom-rules-1')).toMatchObject({
    name: 'Gritty',
    rules: { maxLevel: 10 },
  });

  // the same backup again: the campaign is here as it is and the profile the same, so nothing more comes in
  expect(await restoreDesktopParts(backup)).toEqual({ campaigns: 0, ruleProfiles: 0, skipped: [] });
  expect(useCampaignStore.getState().campaigns).toHaveLength(1);
  expect(useCustomRuleProfileStore.getState().profiles.filter(p => p.id.startsWith('custom-rules-1'))).toHaveLength(1);
  expect(drafts).toHaveLength(1);
});

it('does nothing for a phone backup', async () => {
  expect(await restoreDesktopParts({ packType: 'backup', characters: [] })).toEqual({ campaigns: 0, ruleProfiles: 0, skipped: [] });
  expect(mockSaved).toEqual([]);
});
