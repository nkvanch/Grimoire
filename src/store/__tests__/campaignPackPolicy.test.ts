// Decision 8 of 2026-11-25, offline: a character that takes content a campaign it is in does not allow keeps it, and that campaign's
// session log gets the desktop's line.
jest.mock('../../db/packRegistryRepo', () => ({
  ...jest.requireActual('../../db/packRegistryRepo'),
  loadInstalledPacks: jest.fn(() => Promise.resolve([])),
}));

import { useCampaignStore } from '../campaignStore';
import { useCharacterStore } from '../characterStore';
import { useInstalledPacks, campaignNotAllowed } from '../campaignPackPolicy';
import { makeEmptyEntity } from '../../engine/defaults';
import type { Campaign, Entity } from '../../engine/types';

const aria = (itemIds: string[]): Entity => {
  const e = makeEmptyEntity('aria', 'character');
  return {
    ...e,
    identity: { ...e.identity, name: 'Aria' },
    inventory: { ...e.inventory, carried: itemIds.map(itemId => ({ itemId }) as never) },
  };
};

it("a change that takes content the campaign bans adds the desktop's line to that campaign's session log, and the sheet note names it", async () => {
  let campaign = {
    id: 'c1',
    name: 'Curse',
    characterIds: ['aria'],
    bannedPackIds: ['pack_forbidden'],
    sessionLog: [],
  } as unknown as Campaign;
  const updateCampaign = jest.fn(async (_id: string, f: (c: Campaign) => Campaign) => {
    campaign = f(campaign);
  });
  useCampaignStore.setState({ campaigns: [campaign], updateCampaign } as never);
  useInstalledPacks.setState({
    packs: [{ id: 'pack_forbidden', name: 'Forbidden', importedAt: 0, itemRefs: [{ type: 'item', id: 'cursed_blade' }] }],
  });
  useCharacterStore.setState({ characters: [aria([])] } as never);

  useCharacterStore.setState({ characters: [aria(['cursed_blade'])] } as never);
  await Promise.resolve();
  expect(updateCampaign).toHaveBeenCalledTimes(1);
  expect(campaign.sessionLog?.map(l => [l.summary, l.kind])).toEqual([
    ["Aria took cursed_blade, which this campaign's package rules do not allow.", 'note'],
  ]);
  expect(campaignNotAllowed(aria(['cursed_blade']), useInstalledPacks.getState().packs).map(n => n.name)).toEqual(['Curse']);

  // already held: no second line
  useCharacterStore.setState({ characters: [aria(['cursed_blade', 'longsword'])] } as never);
  expect(updateCampaign).toHaveBeenCalledTimes(1);
});
