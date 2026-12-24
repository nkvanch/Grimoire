// ============================================================================
// FILE: src/store/campaignStore.ts
// Campaign + DM identity state management. A campaign is offline state on this
// device; playing over LAN is a Live Session (src/session).
// ============================================================================
import { requiredPacksForRuleset } from '../content/requiredPacks';
import { installedOfficialPacks } from '../packs/officialPackService';
import { create } from 'zustand';
import { Campaign, CampaignRules, RulesetId } from '../engine/types';
import { saveCampaign, loadAllCampaigns, deleteCampaign, loadCampaign } from '../db/campaignRepo';
import { deleteCampaignPicture } from '../db/campaignPictureRepo';
import { useDeviceStore } from './deviceStore';
import { DEFAULT_RULES } from '../engine/defaults';
import { RULESET_REVISION } from '../engine/ruleset/dnd5eOperations';

// ── Defaults ──────────────────────────────────────────────────────────────────
// DEFAULT_RULES is defined once in engine/defaults.ts and imported here so a single
// edit to the book defaults (incl. houseRules) propagates everywhere.

function genId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// Changes to saved campaigns run one after another. Two at once would start from the same record, and the later save would undo the
// earlier one (the DM's notes, while a player's hit points change in a Live Session).
let lastChange: Promise<unknown> = Promise.resolve();
function inTurn(change: () => Promise<void>): Promise<void> {
  const done = lastChange.then(change);
  lastChange = done.catch(() => {});   // the caller gets the failure; the next change does not wait for it
  return done;
}

/** A picture no page of any campaign has any more is deleted. One that cannot be deleted only takes room, so it stops nothing. */
async function forgetPictures(before: Campaign | undefined, kept: readonly Campaign[]): Promise<void> {
  const used = new Set(kept.flatMap(c => (c.pages ?? []).map(p => p.picture)));
  const gone = new Set((before?.pages ?? []).flatMap(p => (p.picture && !used.has(p.picture) ? [p.picture] : [])));
  for (const name of gone) await deleteCampaignPicture(name).catch(e => console.error('[campaignStore] picture not deleted:', e));
}

// ── Store ─────────────────────────────────────────────────────────────────────

type CampaignStore = {
  campaigns:      Campaign[];
  activeCampaign: Campaign | null;
  isLoading:      boolean;
  /** How many saved campaigns the last load could not open, or 'all' when they could not be read: they stay on the device, and the lists
   *  say so (components/UnreadableNotice.tsx). */
  unreadable: number | 'all';

  /** True when the logged-in device owns the active campaign. */
  isDm: boolean;

  /** Load all campaigns from SQLite. Called after initDb(). */
  loadCampaigns: () => Promise<void>;

  /**
   * Create a new campaign: persistent, offline DM state. The caller is the DM device. It persists to SQLite, sets activeCampaign and
   * the local DM context, and does NOT touch the network. `rules`, when given, becomes the campaign's own
   * persistent effective configuration (e.g. copied from a chosen CustomRuleProfile by the
   * caller) — editing the original profile later never silently rewrites it.
   */
  createCampaign: (opts: {
    name: string; description?: string; rulesetId?: RulesetId;
    rules?: CampaignRules; bannedPackIds?: string[];
  }) => Promise<Campaign>;

  /** Assign a character to a campaign. */
  assignCharacterToCampaign: (characterId: string, campaignId: string) => Promise<void>;

  /** Set the active campaign. */
  setActiveCampaign: (campaign: Campaign | null) => void;

  /** Update campaign fields (name, rules, notes, etc.). */
  updateCampaign: (id: string, updater: (c: Campaign) => Campaign) => Promise<void>;

  /**
   * Clear the active campaign — does NOT delete it. The campaign stays in `campaigns` (and SQLite) and can be opened again
   * later via switchToCampaign.
   */
  leaveCampaign: () => Promise<void>;

  /**
   * Permanently delete a campaign — SQLite row and local list entry both
   * gone, unrecoverable. Deliberately separate from leaveCampaign so the
   * routine "I'm done for tonight" action never destroys data by accident
   * (this used to be exactly what leaveCampaign did for a DM). Leaves the
   * campaign first if it's currently active.
   */
  deleteCampaignPermanently: (id: string) => Promise<void>;

  /**
   * A device can keep several campaigns but has one active at a time. Switches which LOCALLY KNOWN campaign is active;
   * only an unknown campaign id throws.
   */
  switchToCampaign: (campaignId: string) => Promise<void>;
};

const requiredFor = (ruleset: RulesetId | undefined) => requiredPacksForRuleset(ruleset, installedOfficialPacks());

export const useCampaignStore = create<CampaignStore>((set, get) => ({
  campaigns:      [],
  activeCampaign: null,
  isLoading:      false,
  unreadable:     0,
  isDm:           false,

  loadCampaigns: async () => {
    set({ isLoading: true });
    try {
      let unreadable = 0;
      const campaigns = await loadAllCampaigns(() => { unreadable++; });
      const session   = useDeviceStore.getState().session;
      const active    = campaigns.find(c => c.id === session?.campaignId) ?? null;
      const isDm      = !!active && !!session && active.dmDeviceId === session.deviceId;
      set({ campaigns, activeCampaign: active, isDm, isLoading: false, unreadable });
    } catch (e) {
      console.error('[campaignStore] loadCampaigns failed:', e);
      set({ isLoading: false, unreadable: 'all' });
    }
  },

  createCampaign: async (opts) => {
    const session = useDeviceStore.getState().session;
    if (!session) throw new Error('No device session. Call initSession() first.');

    const campaign: Campaign = {
      id:           genId(),
      name:         opts.name,
      dmDeviceId:   session.deviceId,
      joinCode:     '',
      rules:        opts.rules ? { ...opts.rules } : { ...DEFAULT_RULES },
      playerIds:    [],
      characterIds: [],
      notes:        '',
      createdAt:    Date.now(),
      ...(opts.description?.trim() ? { description: opts.description.trim() } : {}),
      ...(opts.rulesetId ? { rulesetId: opts.rulesetId, rulesetRevision: RULESET_REVISION[opts.rulesetId] ?? '1' } : {}),
      ...(opts.bannedPackIds && opts.bannedPackIds.length > 0 ? { bannedPackIds: opts.bannedPackIds } : {}),
      // The content packs this campaign's ruleset needs (content/requiredPacks.ts).
      ...(requiredFor(opts.rulesetId).length > 0 ? { requiredPacks: requiredFor(opts.rulesetId) } : {}),
    };

    await saveCampaign(campaign);
    await useDeviceStore.getState().setCampaignId(campaign.id);

    set(state => ({
      campaigns:      [...state.campaigns, campaign],
      activeCampaign: campaign,
      isDm:           true,
    }));

    return campaign;
  },

  assignCharacterToCampaign: (characterId, campaignId) => inTurn(async () => {
    const campaign = await loadCampaign(campaignId);
    if (!campaign) throw new Error(`Campaign ${campaignId} not found.`);

    if (!campaign.characterIds.includes(characterId)) {
      // a character on another rules version is allowed (the decision of 2026-11-25); the party shows it (campaignRulesetNotice)
      const updated: Campaign = {
        ...campaign,
        characterIds: [...campaign.characterIds, characterId],
      };

      await saveCampaign(updated);

      set(state => ({
        campaigns: state.campaigns.map(c => c.id === campaignId ? updated : c),
        activeCampaign:
          state.activeCampaign?.id === campaignId ? updated : state.activeCampaign,
      }));
    }
  }),

  setActiveCampaign: (campaign) => {
    const session = useDeviceStore.getState().session;
    const isDm = !!campaign && !!session && campaign.dmDeviceId === session.deviceId;
    set({ activeCampaign: campaign, isDm });
  },

  updateCampaign: (id, updater) => inTurn(async () => {
    const { campaigns } = get();
    const existing = campaigns.find(c => c.id === id);
    if (!existing) return;

    const updated = updater(existing);
    await saveCampaign(updated);

    set(state => ({
      campaigns: state.campaigns.map(c => c.id === id ? updated : c),
      activeCampaign:
        state.activeCampaign?.id === id ? updated : state.activeCampaign,
    }));
    await forgetPictures(existing, get().campaigns);
  }),

  leaveCampaign: async () => {
    if (!get().activeCampaign) return;
    // Leaving only clears the active reference; the campaign's own record is untouched (see deleteCampaignPermanently).
    set({ activeCampaign: null, isDm: false });
    await useDeviceStore.getState().setCampaignId(null);
  },

  deleteCampaignPermanently: (id) => inTurn(async () => {   // a save still running would bring the deleted campaign back
    const { activeCampaign, leaveCampaign } = get();
    if (activeCampaign?.id === id) await leaveCampaign();
    await deleteCampaign(id);
    const deleted = get().campaigns.find(c => c.id === id);
    set(state => ({ campaigns: state.campaigns.filter(c => c.id !== id) }));
    await forgetPictures(deleted, get().campaigns);
  }),

  switchToCampaign: async (campaignId) => {
    const { campaigns, activeCampaign } = get();
    const session = useDeviceStore.getState().session;
    if (!session) throw new Error('No device session. Call initSession() first.');
    if (activeCampaign?.id === campaignId) return; // already active

    const target = campaigns.find(c => c.id === campaignId);
    if (!target) throw new Error(`Campaign ${campaignId} not found locally.`);

    set({ activeCampaign: target, isDm: target.dmDeviceId === session.deviceId });
    await useDeviceStore.getState().setCampaignId(target.id);
  },
}));
