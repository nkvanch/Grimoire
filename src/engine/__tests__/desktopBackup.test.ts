import {
  desktopCampaignsIn,
  desktopPartCounts,
  desktopPartsOut,
  desktopRuleProfilesIn,
  fightsToAdd,
  looseFightsIn,
} from '../desktopBackup';
import { DEFAULT_RULES } from '../defaults';
import { asGameId, asRulesetId, type Campaign, type CustomRuleProfile, type PreparedEncounter } from '../types';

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
    expect(desktopPartCounts(pack([desktopCampaign], [{ id: 'p' }]))).toEqual({ campaigns: 1, fights: 1, ruleProfiles: 1 });
    expect(desktopPartCounts({ characters: [] })).toEqual({ campaigns: 0, fights: 0, ruleProfiles: 0 });
    expect(desktopPartCounts({ desktop: { campaigns: [] } })).toEqual({ campaigns: 0, fights: 0, ruleProfiles: 0 });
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
    expect(desktopCampaignsIn(pack([desktopCampaign]), [campaign], 'dev-me', fresh).map(x => [x.campaign.id, x.here])).toEqual([
      ['camp1', true],
    ]);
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

  it('a campaign that changed since the backup gets its copy beside it once, told apart by its name', () => {
    const [{ campaign }] = desktopCampaignsIn(pack([desktopCampaign]), [], 'dev-me', fresh);
    const changed: Campaign = { ...campaign, notes: 'Written after the backup' };
    const [first] = desktopCampaignsIn(pack([desktopCampaign]), [changed], 'dev-me', fresh);
    expect(first).toMatchObject({ here: false, campaign: { name: `${campaign.name} (copy)`, notes: campaign.notes } });
    expect(first.campaign.id).not.toBe(campaign.id);
    const [second] = desktopCampaignsIn(pack([desktopCampaign]), [changed, first.campaign], 'dev-me', fresh);
    expect(second).toMatchObject({ here: true, campaign: { id: first.campaign.id } });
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

// Audit of 2026-12-24, 2: a phone backup held characters and homebrew only. It now carries the member a desktop backup has, with what only
// the phone keeps riding along.
describe("a phone backup's campaigns, prepared fights and rule profiles", () => {
  const campaign: Campaign = {
    id: 'camp-phone',
    name: 'The Ash Road',
    description: 'A salt town',
    dmDeviceId: 'old-phone',
    joinCode: '',
    rules: {
      ...DEFAULT_RULES,
      hpMode: 'max',
      maxLevel: null,
      customRules: { monsterHpDisplay: 'bloodied', lockPlayerFreeEdit: true, featsEnabled: false },
    },
    playerIds: ['dev-tess'],
    characterIds: ['char-a'],
    party: [{ characterId: 'char-a', name: 'Selka', hp: 7, maxHp: 12, ac: 14, seenAt: 1700000000123 }],
    notes: 'The ferryman lies.',
    createdAt: 1699999999999,
    quests: [{ id: 'q1', name: 'Find the bell', description: 'In the marsh', status: 'active' }],
    sessionLog: [
      { id: 'l2', summary: 'Second', date: 1700000100456 },
      { id: 'l1', summary: 'First', date: 1700000000123 },
    ],
    bannedPackIds: ['pack-x'],
    bannedSubclassIds: ['thief'],
    requiredPacks: [{ id: 'srd', minVersion: '1.0.0' }],
    rulesetId: asRulesetId('dnd5e-2024'),
    rulesetRevision: '2',
  };
  const fight = (id: string, campaignId?: string): PreparedEncounter => ({
    id,
    name: `Fight ${id}`,
    tags: ['marsh'],
    status: 'ready',
    groups: [],
    environment: [],
    rewards: [],
    createdAt: 1,
    updatedAt: 2,
    ...(campaignId ? { campaignId } : {}),
    combatants: [{ id: 'c1', monsterId: 'goblin', quantity: 3, hpMode: 'average' }],
    waves: [{ id: 'w1', name: 'More', trigger: 'manual', combatantIds: ['c1'] } as unknown as PreparedEncounter['waves'][number]],
  });
  const profile: CustomRuleProfile = {
    id: 'custom-rules-7',
    name: 'Gritty',
    gameId: asGameId('dnd'),
    baseRulesetId: asRulesetId('dnd5e-2014'),
    rules: { maxLevel: 10 },
    source: { kind: 'local' },
    createdAt: 3,
    updatedAt: 4,
  };
  // through JSON, as a file is
  const file = (campaigns: Campaign[], fights: PreparedEncounter[], profiles: CustomRuleProfile[] = []) =>
    JSON.parse(
      JSON.stringify({ deviceId: 'old-phone', characters: [], desktop: desktopPartsOut(campaigns, fights, profiles, () => undefined) }),
    ) as unknown;

  it('comes back on a new phone as it was, with this phone as its DM', () => {
    const pack = file([campaign], [fight('f1', 'camp-phone'), fight('f2')], [profile]);
    expect(desktopPartCounts(pack)).toEqual({ campaigns: 1, fights: 2, ruleProfiles: 1 });
    const [back] = desktopCampaignsIn(pack, [], 'new-phone', fresh);
    expect(back.campaign).toMatchObject({
      ...campaign,
      dmDeviceId: 'new-phone',
      sessionLog: [
        { id: 'l2', summary: 'Second', date: 1700000100000 },
        { id: 'l1', summary: 'First', date: 1700000000000 },
      ],
    });
    expect(back.fights).toEqual([fight('f1', 'camp-phone')]);
    expect(looseFightsIn(pack)).toEqual([fight('f2')]);
    expect(desktopRuleProfilesIn(pack).profiles).toEqual([profile]);
  });

  it("a campaign another device is the DM of stays that device's", () => {
    const [back] = desktopCampaignsIn(file([{ ...campaign, dmDeviceId: 'someone-else' }], []), [], 'new-phone', fresh);
    expect(back.campaign.dmDeviceId).toBe('someone-else');
  });

  it('a second restore adds no campaign again, only a fight that has gone since', () => {
    const pack = file([campaign], [fight('f1', 'camp-phone')]);
    const again = desktopCampaignsIn(pack, [campaign], 'old-phone', fresh);
    expect(again.map(x => [x.campaign.id, x.here])).toEqual([['camp-phone', true]]);
    expect(fightsToAdd(again[0].fights, [{ ...fight('f1', 'camp-phone'), updatedAt: 99 }], fresh)).toEqual([]);
    expect(fightsToAdd(again[0].fights, [], fresh)).toEqual([fight('f1', 'camp-phone')]);
    n = 0;
    expect(fightsToAdd(again[0].fights, [{ ...fight('f1', 'camp-phone'), name: 'Mine now' }], fresh).map(f => f.id)).toEqual(['fresh-1']);
  });

  it('is in the shape the desktop reads: its rules, its order of the log, seconds, and a fight with its monsters counted out', () => {
    const { campaigns } = desktopPartsOut([campaign], [fight('f1', 'camp-phone')], [], () => undefined);
    const [c] = campaigns.campaigns;
    expect(c).toMatchObject({
      id: 'camp-phone',
      party: ['char-a'],
      rules: {
        monsterHpDisplay: 'bloodied',
        freeEditAllowed: false,
        bannedPackIds: ['pack-x'],
        bannedSubclassIds: ['thief'],
        requiredPacks: [{ id: 'srd' }],
      },
      rulesetLock: { id: 'dnd5e-2024', revision: '2' },
      quests: [{ id: 'q1', title: 'Find the bell', notes: 'In the marsh', status: 'active' }],
      sessionLog: [
        { text: 'First', at: 1700000000 },
        { text: 'Second', at: 1700000100 },
      ],
      encounters: [{ id: 'f1', name: 'Fight f1', combatants: 3 }],
    });
    expect(c.phoneCampaign).not.toHaveProperty('notes'); // one place for each thing: the desktop may change it
  });
});
