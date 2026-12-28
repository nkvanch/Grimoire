// ============================================================================
// FILE: src/engine/campaignCompatibility.ts
// "Is this character compatible with this campaign?" — the join-time check
// from JOIN_SESSION_FLOW_SPEC.md: homebrew pack not allowed / level above
// campaign max / disallowed subclass / ruleset mismatch / missing required
// content. Pure, no I/O — callers (the Join modal, on the Player's own
// device, before joining) supply the character, the campaign's published
// policy, and this device's own installed-pack list.
//
// Deliberately never blocks joining — there's no reliable way for a Player
// to "fix" a character on the spot, and the spec itself says a mismatched
// character "can still join if the campaign policy allows grandfathered/
// approval-required characters." So this always just reports issues;
// whether to proceed anyway is the caller's decision to surface, same
// "disclosed, not silently repaired" posture as every other diagnostic in
// this app (see homebrewValidator.ts, packDiagnostics.ts).
// ============================================================================
import { Entity } from './types';
import { collectTypedContentRefs } from './packDiagnostics';
import { buildPackOwnershipIndex, InstalledPack, refKey } from './contentRecords';

/**
 * What a DM's prepared campaign (session/prep.ts's CampaignPrep.contentManifest) publishes to
 * the room once linked — public, non-secret policy a joining/peeking Player can check their
 * character against. Carried on LiveState.campaign, the dm.select_campaign op, the
 * campaign_linked event, AND the unauthenticated 'peek' reply (JOIN_SESSION_FLOW_SPEC.md: "show
 * it before joining rather than silently rewriting anything").
 */
export type MonsterVisibilityPreset = 'hidden' | 'minimal' | 'standard' | 'full';

export type CampaignPolicy = {
  campaignId:          string;
  name:                string;
  /** Plain string, not engine's RulesetId union — compared by plain equality below; keeps this
   *  type (and session/types.ts, which re-exports it onto the wire) decoupled from the full
   *  ruleset enum. */
  rulesetId?:          string;
  maxLevel?:           number | null;
  bannedPackIds:       string[];
  bannedSubclassIds:   string[];
  requiredPacks:       { id: string; name: string }[];
  /**
   * DM_SCREEN_SPEC.md item 11's Campaign Rules quick panel. All optional for backward
   * compatibility with a campaign linked before these existed — a missing field reads as the
   * stated default at each use site, never a migration. Four of these five mirror settings that
   * already exist fully built on the LEGACY Campaign/CampaignRules object (src/engine/
   * houseRules.ts's lockPlayerFreeEdit/homebrewNeedsApproval/permanentRewardsAutomatic/
   * ruleSuggestionsEnabled, set via the app/(tabs)/campaigns.tsx wizard) but were never wired to
   * the live session at all — that system and this one (CampaignPrep/CampaignPolicy) are
   * deliberately independent (see session/prep.ts's own file header), so these are fresh fields
   * on CampaignPrep, not a bridge into the legacy object.
   */
  monsterHpVisibilityDefault?: MonsterVisibilityPreset;
  /** Whether Players may freely edit their own character sheet without DM approval. DISPLAY-ONLY
   *  here — enforcing it is the character sheet screen's job (the legacy
   *  canPlayerFreeEdit(CampaignRules) check it already has), which this live layer has no
   *  equivalent gate for; a live session never stops a Player from editing their own local
   *  character regardless of this flag. Default true (matches canPlayerFreeEdit's own default). */
  freeEditAllowed?: boolean;
  /** Whether the DM must approve homebrew content before a Player can use it. DISPLAY-ONLY —
   *  homebrew approval happens at pack-install time, before a character ever joins a live
   *  session; there is no live-session-time gate this could enforce. Default false. */
  homebrewNeedsApproval?: boolean;
  /** CAMPAIGN_DM_AUTHORITY_RULES.md's "Permanent DM Rewards" policy — the gap Reward's own doc
   *  comment in session/types.ts calls out by name. ENFORCED: host.ts's dm.grant_reward
   *  auto-resolves a grant to ACCEPTED immediately when true, instead of leaving it PENDING for
   *  the Player's own accept/modify/reject. Default false (require Player approval). */
  permanentRewardsAutomatic?: boolean;
  /** Whether Players may suggest campaign-rule changes at all. ENFORCED: host.ts's
   *  player.suggest_rule rejects when false. Default true. */
  ruleSuggestionsEnabled?: boolean;
  /** Freeform short labels (e.g. "Flanking: advantage", "Crit = max + roll") — table-resolved and
   *  informational only, same as every other reminder-only setting in this app; there is no fixed
   *  taxonomy of "combat variants" defined anywhere in this codebase's own docs to encode as a
   *  closed enum instead. */
  combatVariants?: string[];
};

export type CompatibilityIssueKind = 'ruleset_mismatch' | 'level_cap' | 'banned_subclass' | 'banned_pack' | 'missing_pack';

export type CompatibilityIssue = {
  kind:    CompatibilityIssueKind;
  message: string;
};

/**
 * Compares one character against a campaign's published policy. `installedPacks` is THIS
 * device's own pack registry (src/db/packRegistryRepo.ts's loadInstalledPacks()) — used both to
 * resolve which pack a banned content ref came from, and to check `requiredPacks` (a pack the
 * campaign expects that this device doesn't have — the Host/DM side never sees this device's
 * registry, so this can only be checked here, on the joining device itself).
 */
export function checkCampaignCompatibility(
  entity: Entity,
  policy: CampaignPolicy,
  installedPacks: InstalledPack[],
): CompatibilityIssue[] {
  const issues: CompatibilityIssue[] = [];

  if (policy.rulesetId && entity.rulesetId && entity.rulesetId !== policy.rulesetId) {
    issues.push({
      kind: 'ruleset_mismatch',
      message: `This character is built for ${entity.rulesetId}, but the campaign runs ${policy.rulesetId}.`,
    });
  }

  if (typeof policy.maxLevel === 'number' && entity.identity.level > policy.maxLevel) {
    issues.push({
      kind: 'level_cap',
      message: `Level ${entity.identity.level} is above the campaign's cap of level ${policy.maxLevel}.`,
    });
  }

  const refs = collectTypedContentRefs(entity);

  if (policy.bannedSubclassIds.length > 0) {
    const banned = new Set(policy.bannedSubclassIds);
    const seen = new Set<string>();
    for (const r of refs) {
      if (r.type === 'subclass' && banned.has(r.id) && !seen.has(r.id)) {
        seen.add(r.id);
        issues.push({ kind: 'banned_subclass', message: `The subclass "${r.id}" isn't allowed in this campaign.` });
      }
    }
  }

  if (policy.bannedPackIds.length > 0) {
    const banned = new Set(policy.bannedPackIds);
    const ownership = buildPackOwnershipIndex(installedPacks);
    const seenPacks = new Set<string>();
    for (const r of refs) {
      const packId = ownership.get(refKey(r))?.packIds.find(id => banned.has(id));
      if (packId && !seenPacks.has(packId)) {
        seenPacks.add(packId);
        const { name } = installedPacks.find(p => p.id === packId)!;
        issues.push({ kind: 'banned_pack', message: `Uses content from "${name}", which this campaign doesn't allow.` });
      }
    }
  }

  for (const required of policy.requiredPacks) {
    if (!installedPacks.some(p => p.id === required.id)) {
      issues.push({ kind: 'missing_pack', message: `This campaign expects the "${required.name}" pack, which isn't installed on this device.` });
    }
  }

  return issues;
}

/** One row of a player's report: held content the room's campaign does not allow (CONTRACTS.md, decision 8 of 2026-11-25). */
export type NotAllowedRow = { type: string; id: string; name: string };
export const NOT_ALLOWED_MAX = 64;
// the desktop's order (CampaignContent.h roomPolicyIssues): species, background, classes and subclasses, spells, items
const NOT_ALLOWED_ORDER: Record<string, number> = { race: 0, subrace: 0, background: 1, class: 2, subclass: 2, spell: 3, item: 4 };

/**
 * What a character holds that a room's campaign policy does not allow, as the desktop works it out: a subclass the campaign bans, or a
 * record every installed pack carrying it is banned for (content no pack carries is never named). Each once, at most 64, each text cut
 * to 200 characters; named by `nameOf`, else by its id. A notice for the DM, never a refusal (decision 8 of 2026-11-25).
 */
export function notAllowedRows(
  entity: Entity,
  policy: Pick<CampaignPolicy, 'bannedPackIds' | 'bannedSubclassIds'> | null | undefined,
  installedPacks: readonly InstalledPack[],
  nameOf: (type: string, id: string) => string | undefined,
): NotAllowedRow[] {
  const bannedPacks = new Set(policy?.bannedPackIds ?? []);
  const bannedSubclasses = new Set(policy?.bannedSubclassIds ?? []);
  if (bannedPacks.size === 0 && bannedSubclasses.size === 0) return [];
  const refs = collectTypedContentRefs(entity)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (NOT_ALLOWED_ORDER[a.r.type] ?? 9) - (NOT_ALLOWED_ORDER[b.r.type] ?? 9) || a.i - b.i)
    .map(x => x.r);
  const seen = new Set<string>();
  const out: NotAllowedRow[] = [];
  for (const r of refs) {
    const key = `${r.type}:${r.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const carriers = installedPacks.filter(p => p.itemRefs.some(x => x.type === r.type && x.id === r.id));
    const banned = (r.type === 'subclass' && bannedSubclasses.has(r.id)) || (carriers.length > 0 && carriers.every(p => bannedPacks.has(p.id)));
    if (!banned) continue;
    out.push({ type: r.type, id: r.id.slice(0, 200), name: (nameOf(r.type, r.id) || r.id).slice(0, 200) });
    if (out.length === NOT_ALLOWED_MAX) break;
  }
  return out;
}

/** The campaigns on this device as the offline notice needs them: who is in it and which packs it bans. */
export type PolicyCampaign = {
  id: string;
  name: string;
  characterIds: readonly string[];
  bannedPackIds?: readonly string[];
  bannedSubclassIds?: readonly string[];
};
/** Whether a campaign's package rules can find anything not allowed: a banned pack or a banned subclass. */
export const hasPackageRules = (c: PolicyCampaign): boolean => (c.bannedPackIds?.length ?? 0) > 0 || (c.bannedSubclassIds?.length ?? 0) > 0;
export type CampaignNotAllowed = { campaignId: string; name: string; rows: NotAllowedRow[] };

/** For each campaign the character is in, what it holds that the campaign's package rules do not allow (decision 8, offline). */
export function notAllowedByCampaign(
  entity: Entity,
  campaigns: readonly PolicyCampaign[],
  installedPacks: readonly InstalledPack[],
  nameOf: (type: string, id: string) => string | undefined,
): CampaignNotAllowed[] {
  return campaigns
    .filter(c => c.characterIds.includes(entity.id) && hasPackageRules(c))
    .map(c => ({
      campaignId: c.id,
      name: c.name,
      rows: notAllowedRows(
        entity,
        { bannedPackIds: [...(c.bannedPackIds ?? [])], bannedSubclassIds: [...(c.bannedSubclassIds ?? [])] },
        installedPacks,
        nameOf,
      ),
    }))
    .filter(c => c.rows.length > 0);
}

/** What a change of a character newly took that a campaign it is in does not allow, per campaign: each gets a session log line. */
export function newlyNotAllowed(
  before: Entity,
  after: Entity,
  campaigns: readonly PolicyCampaign[],
  installedPacks: readonly InstalledPack[],
  nameOf: (type: string, id: string) => string | undefined,
): CampaignNotAllowed[] {
  const had = new Map(notAllowedByCampaign(before, campaigns, installedPacks, nameOf).map(c => [c.campaignId, new Set(c.rows.map(r => `${r.type}:${r.id}`))]));
  return notAllowedByCampaign(after, campaigns, installedPacks, nameOf)
    .map(c => ({ ...c, rows: c.rows.filter(r => !had.get(c.campaignId)?.has(`${r.type}:${r.id}`)) }))
    .filter(c => c.rows.length > 0);
}

/** The desktop's session log line for it (CharacterViewModelCreation.cpp). */
export const tookNotAllowedLine = (characterName: string, contentName: string): string =>
  `${characterName} took ${contentName}, which this campaign's package rules do not allow.`;

/** The campaigns whose package rules apply to a character: those it is in, and the one it is being made for (creation's campaign). */
export const campaignsFor = (characterId: string, campaigns: readonly PolicyCampaign[], forCampaignId?: string | null): PolicyCampaign[] =>
  campaigns.filter(c => c.characterIds.includes(characterId) || (!!forCampaignId && c.id === forCampaignId));

/**
 * Why a record may not be taken under those campaigns' package rules, as the desktop says it before it is taken (CampaignContent.cpp
 * contentPermission): 'Not allowed by "<campaign>": from <pack>, which <campaign> does not allow', when every installed pack carrying
 * it is banned there. Content no pack carries is outside the rules. A notice, never a refusal: the option can still be taken.
 */
export function campaignRefusal(
  type: string,
  id: string,
  campaigns: readonly PolicyCampaign[],
  installedPacks: readonly InstalledPack[],
): string | null {
  const carriers = installedPacks.filter(p => p.itemRefs.some(r => r.type === type && r.id === id));
  for (const c of campaigns) {
    // a banned subclass, in the words of the desktop's room check (roomPolicyIssues)
    if (type === 'subclass' && (c.bannedSubclassIds ?? []).includes(id)) return `Not allowed by "${c.name}": ${c.name} does not allow this subclass`;
    const banned = new Set(c.bannedPackIds ?? []);
    if (carriers.length > 0 && carriers.every(p => banned.has(p.id)))
      return `Not allowed by "${c.name}": from ${carriers[0].name}, which ${c.name} does not allow`;
  }
  return null;
}
