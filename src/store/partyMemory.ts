import { useSessionRuntime } from '../session/runtime';
import { rememberParty } from '../engine/campaignParty';
import { useCampaignStore } from './campaignStore';

/**
 * While this device hosts a Live Session as its DM, the characters players joined with are remembered in the campaign it had open
 * (name, HP, AC), so the party is still listed when no session runs. Call once at start-up.
 * shortcut: a DM whose room another device hosts gets no list, as such a room cannot be told from a friend's game; needs the room to
 * carry the id of the campaign on the Campaigns page.
 */
export function rememberPartyFromLiveSessions(): () => void {
  let campaignId: string | null = null;   // stays the same while the room runs, also when the DM opens another campaign
  return useSessionRuntime.subscribe(rt => {
    if (!rt.view || !rt.capabilities.includes('host') || !rt.capabilities.includes('dm')) { campaignId = null; return; }
    const { campaigns, activeCampaign, isDm, updateCampaign } = useCampaignStore.getState();
    if (isDm) campaignId ??= activeCampaign?.id ?? null;
    const campaign = campaigns.find(c => c.id === campaignId);
    if (!campaign) return;
    const seen = Object.values(rt.view.characters).map(c => ({ characterId: c.characterId, ...c.summary }));
    const now = Date.now();
    if (!rememberParty(campaign.party, seen, now)) return;
    void updateCampaign(campaign.id, c => ({ ...c, party: rememberParty(c.party, seen, now) ?? c.party }))
      .catch(e => console.error('[partyMemory] saving the party failed:', e));
  });
}
