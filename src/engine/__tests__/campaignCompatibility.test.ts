import { checkCampaignCompatibility, CampaignPolicy, notAllowedRows, notAllowedByCampaign, newlyNotAllowed, tookNotAllowedLine, campaignRefusal, campaignsFor } from '../campaignCompatibility';
import { makeEmptyEntity } from '../defaults';
import { Entity, asRulesetId } from '../types';
import { InstalledPack } from '../../db/packRegistryRepo';

function charAt(overrides: Partial<Entity['identity']> = {}, entityOverrides: Partial<Entity> = {}): Entity {
  const empty = makeEmptyEntity('char_test');
  return {
    ...empty,
    identity: { ...empty.identity, level: 5, classId: 'fighter', subclassId: 'champion', raceId: 'human', ...overrides },
    ...entityOverrides,
  };
}

const NO_POLICY: CampaignPolicy = {
  campaignId: 'camp1', name: 'Test Campaign',
  bannedPackIds: [], bannedSubclassIds: [], requiredPacks: [],
};

describe('checkCampaignCompatibility', () => {
  it('no issues when the campaign has no restrictions at all', () => {
    const entity = charAt({ level: 20 });
    expect(checkCampaignCompatibility(entity, NO_POLICY, [])).toEqual([]);
  });

  it('flags a ruleset mismatch only when both sides actually declare one', () => {
    const entity = charAt({}, { rulesetId: asRulesetId('dnd5e-2014') });
    const policy: CampaignPolicy = { ...NO_POLICY, rulesetId: 'dnd5e-2024' };
    const issues = checkCampaignCompatibility(entity, policy, []);
    expect(issues).toEqual([{ kind: 'ruleset_mismatch', message: 'This character is built for dnd5e-2014, but the campaign runs dnd5e-2024.' }]);

    // Same ruleset -> no issue.
    expect(checkCampaignCompatibility(entity, { ...policy, rulesetId: 'dnd5e-2014' }, [])).toEqual([]);
    // Character has no rulesetId set at all -> nothing to compare, no issue.
    expect(checkCampaignCompatibility(charAt(), policy, [])).toEqual([]);
  });

  it('flags a level above the campaign cap, not at or under it', () => {
    const policy: CampaignPolicy = { ...NO_POLICY, maxLevel: 10 };
    expect(checkCampaignCompatibility(charAt({ level: 11 }), policy, [])).toEqual([
      { kind: 'level_cap', message: "Level 11 is above the campaign's cap of level 10." },
    ]);
    expect(checkCampaignCompatibility(charAt({ level: 10 }), policy, [])).toEqual([]);
    // maxLevel: null means uncapped, same as it not being set.
    expect(checkCampaignCompatibility(charAt({ level: 20 }), { ...NO_POLICY, maxLevel: null }, [])).toEqual([]);
  });

  it('flags a banned subclass exactly once even if referenced more than one way', () => {
    const policy: CampaignPolicy = { ...NO_POLICY, bannedSubclassIds: ['champion'] };
    const issues = checkCampaignCompatibility(charAt({ subclassId: 'champion' }), policy, []);
    expect(issues).toEqual([{ kind: 'banned_subclass', message: 'The subclass "champion" isn\'t allowed in this campaign.' }]);
    expect(checkCampaignCompatibility(charAt({ subclassId: 'battle_master' }), policy, [])).toEqual([]);
  });

  it('flags content from a banned pack, naming the pack, deduped per pack', () => {
    const packs: InstalledPack[] = [
      { id: 'pack_forbidden', name: 'Forbidden Expansion', importedAt: 0, itemRefs: [
        { type: 'item', id: 'cursed_blade' }, { type: 'item', id: 'cursed_shield' },
      ] },
    ];
    const entity = charAt({}, {
      inventory: { carried: [{ itemId: 'cursed_blade' } as never, { itemId: 'cursed_shield' } as never], equipped: [] } as never,
    });
    const policy: CampaignPolicy = { ...NO_POLICY, bannedPackIds: ['pack_forbidden'] };
    const issues = checkCampaignCompatibility(entity, policy, packs);
    expect(issues).toEqual([{ kind: 'banned_pack', message: 'Uses content from "Forbidden Expansion", which this campaign doesn\'t allow.' }]);
  });

  it('does not flag content from a pack that is installed but not banned', () => {
    const packs: InstalledPack[] = [
      { id: 'pack_ok', name: 'Fine Expansion', importedAt: 0, itemRefs: [{ type: 'item', id: 'nice_sword' }] },
    ];
    const entity = charAt({}, { inventory: { carried: [{ itemId: 'nice_sword' } as never], equipped: [] } as never });
    const policy: CampaignPolicy = { ...NO_POLICY, bannedPackIds: ['pack_other'] };
    expect(checkCampaignCompatibility(entity, policy, packs)).toEqual([]);
  });

  it('flags a required pack this device does not have installed, naming it from the policy (not the local registry)', () => {
    const policy: CampaignPolicy = { ...NO_POLICY, requiredPacks: [{ id: 'pack_req', name: 'Expanded Bestiary' }] };
    expect(checkCampaignCompatibility(charAt(), policy, [])).toEqual([
      { kind: 'missing_pack', message: 'This campaign expects the "Expanded Bestiary" pack, which isn\'t installed on this device.' },
    ]);
  });

  it('does not flag a required pack that IS installed', () => {
    const packs: InstalledPack[] = [{ id: 'pack_req', name: 'Expanded Bestiary', importedAt: 0, itemRefs: [] }];
    const policy: CampaignPolicy = { ...NO_POLICY, requiredPacks: [{ id: 'pack_req', name: 'Expanded Bestiary' }] };
    expect(checkCampaignCompatibility(charAt(), policy, packs)).toEqual([]);
  });

  it('can report several independent issues from one character at once', () => {
    const entity = charAt({ level: 15, subclassId: 'champion' }, { rulesetId: asRulesetId('dnd5e-2014') });
    const policy: CampaignPolicy = {
      ...NO_POLICY, rulesetId: 'dnd5e-2024', maxLevel: 10, bannedSubclassIds: ['champion'],
      requiredPacks: [{ id: 'pack_req', name: 'Expanded Bestiary' }],
    };
    const kinds = checkCampaignCompatibility(entity, policy, []).map(i => i.kind).sort();
    expect(kinds).toEqual(['banned_subclass', 'level_cap', 'missing_pack', 'ruleset_mismatch']);
  });
});

describe('notAllowedRows (decision 8: held content the room campaign does not allow, for the report)', () => {
  const packs: InstalledPack[] = [
    { id: 'pack_forbidden', name: 'Forbidden', importedAt: 0, itemRefs: [{ type: 'item', id: 'cursed_blade' }, { type: 'item', id: 'shared_ring' }] },
    { id: 'pack_ok', name: 'Fine', importedAt: 0, itemRefs: [{ type: 'item', id: 'shared_ring' }] },
  ];
  const names: Record<string, string> = { 'item:cursed_blade': 'Cursed Blade', 'subclass:champion': 'Champion' };
  const nameOf = (type: string, id: string) => names[`${type}:${id}`];
  const holding = (ids: string[], identity: Partial<Entity['identity']> = {}) =>
    charAt(identity, { inventory: { carried: ids.map(itemId => ({ itemId }) as never), equipped: [] } as never });

  it('names what every carrying pack is banned for, and a banned subclass, the subclass before the items, each once', () => {
    const policy: CampaignPolicy = { ...NO_POLICY, bannedPackIds: ['pack_forbidden'], bannedSubclassIds: ['champion'] };
    expect(notAllowedRows(holding(['cursed_blade', 'cursed_blade', 'shared_ring', 'longsword']), policy, packs, nameOf)).toEqual([
      { type: 'subclass', id: 'champion', name: 'Champion' },
      { type: 'item', id: 'cursed_blade', name: 'Cursed Blade' },
    ]);
  });
  it('nothing with no policy, and an id when the name is not known', () => {
    expect(notAllowedRows(holding(['cursed_blade']), null, packs, nameOf)).toEqual([]);
    expect(notAllowedRows(holding(['cursed_blade']), { ...NO_POLICY, bannedPackIds: ['pack_forbidden'] }, packs, () => undefined)).toEqual([
      { type: 'item', id: 'cursed_blade', name: 'cursed_blade' },
    ]);
  });
  it('at most 64 rows', () => {
    const many = Array.from({ length: 70 }, (_, i) => `bad_${i}`);
    const big: InstalledPack[] = [{ id: 'p', name: 'P', importedAt: 0, itemRefs: many.map(id => ({ type: 'item' as const, id })) }];
    expect(notAllowedRows(holding(many), { ...NO_POLICY, bannedPackIds: ['p'] }, big, () => undefined)).toHaveLength(64);
  });
});

describe('offline: what a campaign the character is in does not allow (decision 8)', () => {
  const packs: InstalledPack[] = [{ id: 'pack_forbidden', name: 'Forbidden', importedAt: 0, itemRefs: [{ type: 'item', id: 'cursed_blade' }] }];
  const nameOf = (type: string, id: string) => (id === 'cursed_blade' ? 'Cursed Blade' : undefined);
  const campaigns = [
    { id: 'c1', name: 'Curse', characterIds: ['char_test'], bannedPackIds: ['pack_forbidden'] },
    { id: 'c2', name: 'Open', characterIds: ['char_test'], bannedPackIds: [] },
    { id: 'c3', name: 'Elsewhere', characterIds: ['someone'], bannedPackIds: ['pack_forbidden'] },
  ];
  const holding = (ids: string[]) => charAt({}, { inventory: { carried: ids.map(itemId => ({ itemId }) as never), equipped: [] } as never });

  it('names, per campaign the character is in, what it does not allow', () => {
    expect(notAllowedByCampaign(holding(['cursed_blade']), campaigns, packs, nameOf)).toEqual([
      { campaignId: 'c1', name: 'Curse', rows: [{ type: 'item', id: 'cursed_blade', name: 'Cursed Blade' }] },
    ]);
  });
  it('a change that takes it is found once; one that already held it is not', () => {
    const before = holding([]);
    const after = holding(['cursed_blade']);
    expect(newlyNotAllowed(before, after, campaigns, packs, nameOf).map(c => [c.campaignId, c.rows.map(r => r.name)])).toEqual([['c1', ['Cursed Blade']]]);
    expect(newlyNotAllowed(after, holding(['cursed_blade', 'longsword']), campaigns, packs, nameOf)).toEqual([]);
    expect(tookNotAllowedLine('Aria', 'Cursed Blade')).toBe("Aria took Cursed Blade, which this campaign's package rules do not allow.");
  });
  it('a campaign that bans only a subclass names it, whether or not a pack carries it', () => {
    const subclassOnly = [{ id: 'c4', name: 'No Thieves', characterIds: ['char_test'], bannedSubclassIds: ['thief'] }];
    const rogue = (subclassId?: string) => charAt({ classes: [{ classId: 'rogue', level: 3, ...(subclassId ? { subclassId } : {}) }] } as never);
    expect(notAllowedByCampaign(rogue('thief'), subclassOnly, [], () => 'Thief')).toEqual([
      { campaignId: 'c4', name: 'No Thieves', rows: [{ type: 'subclass', id: 'thief', name: 'Thief' }] },
    ]);
    expect(newlyNotAllowed(rogue(), rogue('thief'), subclassOnly, [], () => 'Thief').map(c => c.campaignId)).toEqual(['c4']);
    expect(notAllowedByCampaign(rogue('assassin'), subclassOnly, [], () => undefined)).toEqual([]);
  });
});

describe('campaignRefusal (decision 8: an option marked before it is taken)', () => {
  const packs: InstalledPack[] = [
    { id: 'pack_forbidden', name: 'Forbidden', importedAt: 0, itemRefs: [{ type: 'feat', id: 'dark_gift' }, { type: 'item', id: 'ring' }] },
    { id: 'pack_ok', name: 'Fine', importedAt: 0, itemRefs: [{ type: 'item', id: 'ring' }] },
  ];
  const campaigns = [
    { id: 'c1', name: 'Curse', characterIds: ['aria'], bannedPackIds: ['pack_forbidden'] },
    { id: 'c2', name: 'Other', characterIds: [], bannedPackIds: ['pack_forbidden'] },
  ];
  it("names the campaign and the pack, in the desktop's words; not for content another pack allows or no pack carries", () => {
    const mine = campaignsFor('aria', campaigns);
    expect(campaignRefusal('feat', 'dark_gift', mine, packs)).toBe('Not allowed by "Curse": from Forbidden, which Curse does not allow');
    expect(campaignRefusal('item', 'ring', mine, packs)).toBeNull();
    expect(campaignRefusal('feat', 'alert', mine, packs)).toBeNull();
  });
  it('marks a subclass a campaign bans, in the words of the room check, whether or not a pack carries it', () => {
    const banning = [{ id: 'c4', name: 'No Thieves', characterIds: ['aria'], bannedSubclassIds: ['thief'] }];
    expect(campaignRefusal('subclass', 'thief', banning, [])).toBe('Not allowed by "No Thieves": No Thieves does not allow this subclass');
    expect(campaignRefusal('subclass', 'assassin', banning, [])).toBeNull();
    expect(campaignRefusal('feat', 'thief', banning, [])).toBeNull();
  });
  it('applies the campaigns the character is in, and the one it is being made for', () => {
    expect(campaignsFor('aria', campaigns).map(c => c.id)).toEqual(['c1']);
    expect(campaignsFor('draft', campaigns, 'c2').map(c => c.id)).toEqual(['c2']);
    expect(campaignsFor('draft', campaigns)).toEqual([]);
  });
});
