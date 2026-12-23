import { rememberPartyFromLiveSessions } from '../partyMemory';
import { useCampaignStore } from '../campaignStore';
import { useSessionRuntime } from '../../session/runtime';
import * as campaignRepo from '../../db/campaignRepo';
import { DEFAULT_RULES } from '../../engine/defaults';
import { Campaign } from '../../engine/types';
import { ViewState } from '../../session/types';

const campaign: Campaign = { id: 'camp1', name: 'Test', dmDeviceId: 'dm', joinCode: '', rules: { ...DEFAULT_RULES }, playerIds: [], characterIds: [], notes: '', createdAt: 0 };
const viewWith = (hp: number) => ({ characters: { p1: { participantId: 'p1', characterId: 'c1', revision: 1, summary: { name: 'Aria', hp, maxHp: 28, ac: 16 } } } }) as unknown as ViewState;
const settle = () => new Promise(r => setTimeout(r, 0));

describe('a campaign remembers the characters players join its Live Sessions with', () => {
  let stop: () => void;
  beforeEach(() => {
    jest.spyOn(campaignRepo, 'saveCampaign').mockResolvedValue(undefined);
    useCampaignStore.setState({ campaigns: [campaign], activeCampaign: campaign, isDm: true });
    useSessionRuntime.setState({ view: null, capabilities: [] });
    stop = rememberPartyFromLiveSessions();
  });
  afterEach(() => { stop(); jest.restoreAllMocks(); });

  it('saves a joined character to the open campaign of a DM, and its later values', async () => {
    useSessionRuntime.setState({ capabilities: ['host', 'dm'], view: viewWith(28) });
    await settle();
    expect(useCampaignStore.getState().activeCampaign?.party).toMatchObject([{ characterId: 'c1', name: 'Aria', hp: 28, maxHp: 28, ac: 16 }]);
    useSessionRuntime.setState({ view: viewWith(5) });
    await settle();
    expect(useCampaignStore.getState().activeCampaign?.party).toMatchObject([{ characterId: 'c1', hp: 5 }]);
  });

  it('saves nothing on a device that is not a DM in the session, or does not own the open campaign', async () => {
    useSessionRuntime.setState({ capabilities: ['player'], view: viewWith(28) });
    await settle();
    expect(useCampaignStore.getState().activeCampaign?.party).toBeUndefined();
    useCampaignStore.setState({ isDm: false });
    useSessionRuntime.setState({ capabilities: ['dm'], view: viewWith(20) });
    await settle();
    expect(useCampaignStore.getState().activeCampaign?.party).toBeUndefined();
  });

  it('keeps to the campaign the room was hosted for when the DM opens another one', async () => {
    const other: Campaign = { ...campaign, id: 'camp2', name: 'Other' };
    useCampaignStore.setState({ campaigns: [campaign, other] });
    useSessionRuntime.setState({ capabilities: ['host', 'dm'], view: viewWith(28) });
    await settle();
    useCampaignStore.setState({ activeCampaign: other });
    useSessionRuntime.setState({ view: viewWith(5) });
    await settle();
    const [first, second] = useCampaignStore.getState().campaigns;
    expect(first.party).toMatchObject([{ characterId: 'c1', hp: 5 }]);
    expect(second.party).toBeUndefined();
  });

  it("saves nothing from a room someone else hosts: its players are not this campaign's", async () => {
    useSessionRuntime.setState({ capabilities: ['dm'], view: viewWith(28) });
    await settle();
    expect(useCampaignStore.getState().activeCampaign?.party).toBeUndefined();
  });
});
