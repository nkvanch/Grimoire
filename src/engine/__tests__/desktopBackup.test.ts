import { desktopCampaignsIn, desktopPartCounts, desktopRuleProfilesIn } from '../desktopBackup';
import type { Campaign } from '../types';

// A desktop backup's `desktop` member as core/app/Backup.cpp writes it (CampaignBook::toJson; rule profile records as saved)
const desktopCampaign = {
  id: 'camp1',
  name: 'Lost Mine',
  description: 'Phandalin',
  notes: 'They owe the smith.',
  party: ['char-a', 'char-b'],
  rules: {
    bannedPackIds: ['pack-x'],
    bannedSubclassIds: ['thief'],
    requiredPacks: [{ id: 'srd', name: 'SRD' }],
    monsterHpVisibilityDefault: 'standard',
    monsterHpDisplay: 'bloodied',
    bloodiedThreshold: '0.25',
    revealMonsterAc: 'never',
    permanentRewardsAutomatic: true,
    ruleSuggestionsEnabled: false,
    freeEditAllowed: false,
    homebrewNeedsApproval: true,
    combatVariants: [],
    maxLevel: 5,
  },
  rulesetLock: { id: 'dnd5e-2014', revision: '3' },
  updatedAt: 1700000000000,
  encounters: [
    {
      id: 'enc1',
      name: 'Goblin ambush',
      combatants: 1,
      round: 1,
      savedAt: 1700000000,
      prepared: true,
      notes: 'on the road',
      data: {
        name: 'Goblin ambush',
        round: 1,
        activeId: '',
        nextNumber: 2,
        combatants: [
          { id: 'g1', name: 'Goblin', kind: 'monster', refId: 'goblin', hp: 7, maxHp: 7, ac: 15, initBonus: 2, hideHp: false, note: '' },
        ],
        log: [],
      },
    },
  ],
  quests: [{ id: 'q1', title: 'Find Gundren', status: 'active', notes: 'Cragmaw', updatedAt: 1700000000 }],
  sessionLog: [
    { id: 'l1', kind: 'note', text: 'First', at: 1700000000 },
    { id: 'l2', kind: 'milestone', text: 'Second', at: 1700000100 },
  ],
};
const pack = (campaigns: unknown[], ruleProfiles: unknown[] = []) => ({
  desktop: { formatVersion: 1, campaigns: { next: 2, campaigns }, ruleProfiles, genericDefinitions: [] },
});
let n = 0;
const fresh = () => `fresh-${++n}`;

describe('a desktop backup restores its campaigns and rule profiles', () => {
  beforeEach(() => {
    n = 0;
  });

  it('counts what the desktop member holds, and nothing for a phone backup', () => {
    expect(desktopPartCounts(pack([desktopCampaign], [{ id: 'p' }]))).toEqual({ campaigns: 1, ruleProfiles: 1 });
    expect(desktopPartCounts({ characters: [] })).toEqual({ campaigns: 0, ruleProfiles: 0 });
    expect(desktopPartCounts({ desktop: { campaigns: [] } })).toEqual({ campaigns: 0, ruleProfiles: 0 });
  });

  it("makes a desktop campaign this device's own, with its table rules, quests, log and fights", () => {
    const [{ campaign, fights }] = desktopCampaignsIn(pack([desktopCampaign]), [], 'dev-me', fresh, 5);
    expect(campaign).toMatchObject({
      id: 'camp1',
      name: 'Lost Mine',
      description: 'Phandalin',
      notes: 'They owe the smith.',
      dmDeviceId: 'dev-me',
      characterIds: ['char-a', 'char-b'],
      bannedPackIds: ['pack-x'],
      bannedSubclassIds: ['thief'],
      requiredPacks: [{ id: 'srd' }],
      rulesetId: 'dnd5e-2014',
      rulesetRevision: '3',
      createdAt: 5,
    });
    expect(campaign.rules.maxLevel).toBe(5);
    expect(campaign.rules.customRules).toEqual({
      monsterHpDisplay: 'bloodied',
      bloodiedThreshold: '0.25',
      revealMonsterAc: 'never',
      permanentRewardsAutomatic: true,
      ruleSuggestionsEnabled: false,
      homebrewNeedsApproval: true,
      lockPlayerFreeEdit: true,
    });
    expect(campaign.quests).toEqual([
      expect.objectContaining({ id: 'q1', name: 'Find Gundren', description: 'Cragmaw', status: 'active' }),
    ]);
    // newest first, as this app keeps it
    expect(campaign.sessionLog?.map(e => [e.summary, e.date])).toEqual([
      ['Second', 1700000100000],
      ['First', 1700000000000],
    ]);
    expect(fights).toHaveLength(1);
    expect(fights[0]).toMatchObject({ campaignId: 'camp1', name: 'Goblin ambush', dmNotes: 'on the road' });
    expect(fights[0].combatants).toEqual([expect.objectContaining({ monsterId: 'goblin', manualHp: 7, quantity: 1 })]);
  });

  it('never replaces a campaign here: the same one is skipped, another with its id comes in under a new id', () => {
    const [{ campaign }] = desktopCampaignsIn(pack([desktopCampaign]), [], 'dev-me', fresh);
    expect(desktopCampaignsIn(pack([desktopCampaign]), [campaign], 'dev-me', fresh)).toEqual([]);
    const other: Campaign = { ...campaign, name: 'Another campaign' };
    const [again] = desktopCampaignsIn(pack([desktopCampaign]), [other], 'dev-me', fresh);
    expect(again.campaign.id).toBe('fresh-1');
    expect(again.fights[0].campaignId).toBe('fresh-1');
    // two in one backup that would land on the same new id do not
    const two = desktopCampaignsIn(
      pack([desktopCampaign, { ...desktopCampaign, id: '' }]),
      [other, { ...other, id: 'fresh-1' }],
      'd',
      fresh,
    );
    expect(two.map(x => x.campaign.id)).toEqual(['fresh-2', 'fresh-3']);
  });

  it('leaves the defaults where the desktop names no rule', () => {
    const [{ campaign, fights }] = desktopCampaignsIn(pack([{ id: 'camp9', name: '' }]), [], 'd', fresh);
    expect(campaign).toMatchObject({ name: 'Campaign', characterIds: [], quests: [], sessionLog: [], notes: '' });
    expect(campaign.rules.maxLevel).toBe(20);
    expect(campaign.rules.customRules).toEqual({});
    expect(campaign).not.toHaveProperty('rulesetId');
    expect(fights).toEqual([]);
  });

  it('reads rule profiles, leaving out built-in ones and those of a game this device does not have', () => {
    const { profiles, skipped } = desktopRuleProfilesIn(
      pack(
        [],
        [
          {
            id: 'custom-rules-1',
            name: 'Gritty',
            baseRulesetId: 'dnd5e-2024',
            sourceKind: 'local',
            rules: { maxAbilityScore: 22, customRules: { featsEnabled: false, notARule: 1 } },
            createdAt: 10,
            updatedAt: 20,
            changes: [],
          },
          { id: 'preset-dnd5e-2014', name: 'As written', baseRulesetId: 'dnd5e-2014' },
          { id: 'custom-rules-2', name: 'Other game', baseRulesetId: 'mygame' },
          { name: 'no id' },
        ],
      ),
    );
    expect(profiles).toEqual([
      {
        id: 'custom-rules-1',
        name: 'Gritty',
        gameId: 'dnd',
        baseRulesetId: 'dnd5e-2024',
        rules: { maxAbilityScore: 22, customRules: { featsEnabled: false } },
        source: { kind: 'imported', label: 'Desktop backup' },
        createdAt: 10,
        updatedAt: 20,
      },
    ]);
    expect(skipped).toEqual(['Other game (rules mygame, not on this device)']);
  });
});
