import type { CampaignRules, RulesetId } from './primitives';

// ── 11. Campaign system ──────────────────────────────────────────────────────

/**
 * One device's identity.
 * deviceId is a UUID generated once on first install (stored in SecureStore).
 * No accounts or logins required.
 */
export type DeviceSession = {
  deviceId:   string;
  nickname:   string;   // "Nick's iPad" — user sets once
  role:       'dm' | 'player';
  campaignId: string | null;
};

/**
 * Item 14 (Sessions) — a real-world sit-down play session, distinct from
 * DeviceSession (the device identity). A
 * session is "active" precisely when the newest entry in
 * Campaign.sessionLog has `startedAt` set but no `endedAt` — deliberately
 * not a separate Campaign.activeSessionId field, so there's exactly one
 * source of truth for session state instead of two that could drift.
 * `startedAt`/`endedAt`/`attendedCharacterIds` are optional so every
 * existing hand-added "+ Add Session Note" entry (summary-only, no real
 * start/end) keeps parsing unchanged — those are just session notes not
 * tied to a tracked start/end, same as before this existed.
 */
export type SessionLogEntry = {
  id:        string;
  summary:   string;
  date:      number;   // timestamp — kept as the "when this entry was created" field, unchanged
  startedAt?: number;
  endedAt?:   number;
  /** Snapshot of campaign.characterIds at the moment the session was
   *  started — "who was expected," not a live minute-by-minute attendance
   *  log (the app has no per-player join/leave tracking). */
  attendedCharacterIds?: string[];
  /** "note" or "milestone", as the desktop's log entries say (CONTRACTS.md 3a); none on entries written before it was kept. */
  kind?: string;
};

export type Quest = {
  id:          string;
  name:        string;
  description: string;
  status:      'active' | 'completed' | 'failed';
};

/** A person, place, thing or note the DM keeps on a page of its own, linked by its name (engine/campaignPages.ts). The desktop app's shape. */
export type CampaignPage = {
  id: string;
  kind: 'person' | 'place' | 'thing' | 'note';
  name: string;
  /** Other names it goes by; each is a link to it too. */
  also?: string[];
  /** The DM's own, in Markdown; never shown to players. */
  text: string;
  /** What the players may know, in Markdown. */
  forPlayers?: string;
  /** The name of a kept picture (db/campaignPictureRepo.ts). */
  picture?: string;
  /** The name of the folder the DM put it in; none when it is in no folder. */
  folder?: string;
  /** In seconds, as Grimoire Desktop keeps it. */
  updatedAt: number;
};

/** A campaign is owned by one DM device and is offline state on it. Playing over LAN is a Live Session (src/session). */
export type Campaign = {
  id:           string;
  name:         string;
  dmDeviceId:   string;
  /** Unused: the room code of the removed campaign sync. Nothing sets it; campaigns saved earlier still carry one. */
  joinCode:     string;
  rules:        CampaignRules;
  playerIds:    string[];
  characterIds: string[];
  /** Characters players joined this DM's Live Sessions with, as last seen: the summary a session shares, not the sheet (engine/campaignParty.ts). */
  party?:       { characterId: string; name: string; hp: number; maxHp: number; ac: number; seenAt: number }[];
  notes:        string;
  createdAt:    number;
  /** DM-authored session summaries, newest first. */
  sessionLog?:  SessionLogEntry[];
  /** Quest tracker — DM manages status. */
  quests?:      Quest[];
  /** The DM's pages. Never part of a session prep or of what a live session shares. */
  pages?:       CampaignPage[];
  /** The folders the DM made for the pages, so that one with nothing in it stays (engine/campaignPages.ts foldersOf). */
  pageFolders?: string[];
  /**
   * Item 15 (campaign content manifest) — InstalledPack.id values (see
   * src/db/packRegistryRepo.ts) the DM has banned from this specific
   * campaign. Deliberately scoped to whole homebrew packs, not individual
   * content or official content — see packDiagnostics.ts's
   * bannedContentIds() for the full reasoning. Optional/defaults to [] so
   * every existing campaign parses unchanged and is fully unrestricted.
   */
  bannedPackIds?: string[];
  /** Subclass ids this campaign does not allow (decision 8 of 2026-11-25, the desktop's campaign rules `bannedSubclassIds`): a notice,
   *  never a refusal, as banned packs are. */
  bannedSubclassIds?: string[];
  /**
   * The content packs (ids and minimum versions) this campaign's ruleset needs, recorded when the campaign is made or its
   * ruleset changes, so a player who joins can be told what they have not installed. See content/requiredPacks.ts.
   */
  requiredPacks?: { id: string; minVersion?: string }[];
  /** Optional free-text blurb set at creation (CREATE_CAMPAIGN_FLOW_SPEC.md's Basics step). */
  description?:   string;
  /** The ruleset this campaign is built for. Optional — undefined means no restriction, same
   *  "unset = unrestricted" convention as everywhere else a RulesetId is optional in this file. */
  rulesetId?:     RulesetId;
  /** The revision `rulesetId` had when it was chosen (LIFE-004), so a later revision can be told apart. Not a lock: a character of another
   *  ruleset is allowed, shown and the DM told (the decision of 2026-11-25; engine/campaignLock.ts). */
  rulesetRevision?: string;
};
