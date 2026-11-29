// src/engine/desktopBackup.ts
// A desktop backup's own parts as this device's (backlog: "reading the campaigns of a desktop backup"). A desktop backup is the phone's
// .grimoire-pack with a top-level `desktop` member (the desktop's core/app/Backup.cpp): `campaigns` (its CampaignBook::toJson) and
// `ruleProfiles` (its house rule records). They are restored as the desktop restores them: a campaign never replaces one here (one here
// exactly as it is is skipped, one whose id is taken comes in under a new id: CampaignBook::merge), and its saved fights come in as
// prepared fights, as a received session prep's do. A rule profile goes through this app's own profile import.
import type { Campaign, CustomRuleProfile, PreparedEncounter, RulesetId } from './types';
import { DEFAULT_RULES } from './defaults';
import { preparedFightIn, questsIn, sessionLogIn } from './sessionPrepParts';
import { sanitizeProfileRules } from './customRuleProfiles';
import { gameIdForRuleset } from '../content/rulesets';
import { isPresetProfileId } from '../content/rulePresets';

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObject) : []);
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []);

/** The backup's `desktop` member, or an empty one (a phone backup, or one that is not an object). */
const desktopOf = (pack: unknown): Obj => (isObject(pack) && isObject(pack.desktop) ? pack.desktop : {});
const campaignsOf = (desktop: Obj): Obj[] => (isObject(desktop.campaigns) ? objects(desktop.campaigns.campaigns) : []);

/** How many campaigns and rule profiles a backup's `desktop` member holds, for the review before a restore. */
export function desktopPartCounts(pack: unknown): { campaigns: number; ruleProfiles: number } {
  const d = desktopOf(pack);
  return { campaigns: campaignsOf(d).length, ruleProfiles: objects(d.ruleProfiles).length };
}

/** The table rules the desktop keeps in a campaign's `rules` (the room-link policy) that this app keeps in its house rules. */
const CHOICE_RULES = ['monsterHpDisplay', 'bloodiedThreshold', 'revealMonsterAc'] as const;
const FLAG_RULES = ['permanentRewardsAutomatic', 'ruleSuggestionsEnabled', 'homebrewNeedsApproval'] as const;

function campaignIn(c: Obj, deviceId: string, now: number): Campaign {
  const rules = isObject(c.rules) ? c.rules : {};
  const lock = isObject(c.rulesetLock) ? c.rulesetLock : {};
  const rulesetId = text(lock.id) || text(rules.rulesetId);
  const customRules: Obj = {};
  for (const k of CHOICE_RULES) if (typeof rules[k] === 'string') customRules[k] = rules[k];
  for (const k of FLAG_RULES) if (typeof rules[k] === 'boolean') customRules[k] = rules[k];
  if (typeof rules.freeEditAllowed === 'boolean') customRules.lockPlayerFreeEdit = !rules.freeEditAllowed;
  const level = rules.maxLevel;
  const maxLevel = typeof level === 'number' && Number.isInteger(level) && level >= 1 ? level : DEFAULT_RULES.maxLevel;
  const banned = texts(rules.bannedPackIds);
  const bannedSubclasses = texts(rules.bannedSubclassIds);
  const required = objects(rules.requiredPacks)
    .filter(p => text(p.id))
    .map(p => ({ id: text(p.id) }));
  return {
    id: text(c.id),
    name: text(c.name) || 'Campaign',
    dmDeviceId: deviceId,
    joinCode: '',
    rules: { ...DEFAULT_RULES, maxLevel, customRules },
    playerIds: [],
    characterIds: texts(c.party),
    notes: text(c.notes),
    createdAt: now,
    ...(text(c.description) ? { description: text(c.description) } : {}),
    quests: questsIn(c.quests),
    // this app keeps the log newest first; the desktop keeps it newest last
    sessionLog: sessionLogIn(c.sessionLog).sort((a, b) => b.date - a.date),
    ...(banned.length > 0 ? { bannedPackIds: banned } : {}),
    ...(bannedSubclasses.length > 0 ? { bannedSubclassIds: bannedSubclasses } : {}),
    ...(required.length > 0 ? { requiredPacks: required } : {}),
    ...(rulesetId ? { rulesetId: rulesetId as RulesetId } : {}),
    ...(rulesetId && text(lock.revision) ? { rulesetRevision: text(lock.revision) } : {}),
  };
}

/** What makes two campaigns the same one, for "already here exactly as it is". */
const sameAs = (a: Campaign, b: Campaign): boolean => {
  const key = (c: Campaign) =>
    JSON.stringify([c.name, c.description ?? '', c.notes, c.characterIds, c.quests ?? [], c.sessionLog ?? [], c.rulesetId ?? '']);
  return key(a) === key(b);
};

/**
 * The backup's campaigns to add here, each with its saved fights as prepared fights (their ids are the backup's: give each a fresh one
 * when saving, as a received prep's are). Nothing here is replaced: a campaign here exactly as it is is left out, and one whose id is
 * taken (ids are counted per computer, so another computer's "camp1" is not this one's) comes in under `freshId()`.
 */
export function desktopCampaignsIn(
  pack: unknown,
  here: readonly Campaign[],
  deviceId: string,
  freshId: () => string,
  now = Date.now(),
): { campaign: Campaign; fights: PreparedEncounter[] }[] {
  const taken = [...here];
  const out: { campaign: Campaign; fights: PreparedEncounter[] }[] = [];
  for (const raw of campaignsOf(desktopOf(pack))) {
    let campaign = campaignIn(raw, deviceId, now);
    const mine = taken.find(c => c.id === campaign.id);
    if (mine && sameAs(mine, campaign)) continue;
    if (mine || !campaign.id) {
      let id = freshId();
      while (taken.some(c => c.id === id)) id = freshId();
      campaign = { ...campaign, id };
    }
    taken.push(campaign);
    out.push({ campaign, fights: objects(raw.encounters).map(f => preparedFightIn(f, campaign.id)) });
  }
  return out;
}

/** The backup's rule profiles as this app's, and the names of those it cannot use (rules of a game this app does not have). */
export function desktopRuleProfilesIn(pack: unknown): { profiles: CustomRuleProfile[]; skipped: string[] } {
  const profiles: CustomRuleProfile[] = [];
  const skipped: string[] = [];
  for (const r of objects(desktopOf(pack).ruleProfiles)) {
    const id = text(r.id);
    if (!id || isPresetProfileId(id)) continue; // the built-in ones are never kept, on either app
    const name = text(r.name) || id;
    const baseRulesetId = (text(r.baseRulesetId) || 'dnd5e-2014') as RulesetId; // the desktop's own fallback
    const gameId = gameIdForRuleset(baseRulesetId);
    if (!gameId) {
      skipped.push(`${name} (rules ${baseRulesetId}, not on this device)`);
      continue;
    }
    const rules = sanitizeProfileRules(isObject(r.rules) ? r.rules : {});
    profiles.push({
      id,
      name,
      gameId,
      baseRulesetId,
      rules,
      source: { kind: 'imported', label: 'Desktop backup' },
      createdAt: num(r.createdAt),
      updatedAt: num(r.updatedAt),
    });
  }
  return { profiles, skipped };
}
