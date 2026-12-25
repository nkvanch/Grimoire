// src/engine/desktopBackup.ts
// The parts of a backup beyond characters and homebrew, in the desktop's shape so either app reads the other's. A backup is a .grimoire-pack
// with a top-level `desktop` member (the desktop's core/app/Backup.cpp): `campaigns` (its CampaignBook::toJson) and `ruleProfiles` (its
// house rule records). This app writes the same member (desktopPartsOut), with what only it keeps riding along: `phoneCampaign` in a
// campaign, `phoneEncounter` in a fight, and `looseFights` for the prepared fights of no campaign. They are restored as the desktop
// restores them: a campaign never replaces one here (one here exactly as it is is skipped, one whose id is taken comes in under a new id:
// CampaignBook::merge), nor does a fight. A rule profile goes through this app's own profile import.
import type { Campaign, CampaignPage, CustomRuleProfile, PreparedEncounter, RulesetId } from './types';
import { DEFAULT_RULES } from './defaults';
import type { MonsterTemplate } from '../content/monsters/types';
import { foldersOf } from './campaignPages';
import { canonicalJson } from './contentPackManifest';
import {
  type PrepSavedFight,
  preparedFightIn,
  preparedFightsOut,
  questsIn,
  questsOut,
  seconds,
  sessionLogIn,
  sessionLogOut,
  without,
} from './sessionPrepParts';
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

/** How many campaigns, prepared fights and rule profiles a backup's `desktop` member holds, for the review before a restore. */
export function desktopPartCounts(pack: unknown): { campaigns: number; fights: number; ruleProfiles: number } {
  const d = desktopOf(pack);
  const campaigns = campaignsOf(d);
  const fights = campaigns.reduce((n, c) => n + objects(c.encounters).length, objects(d.looseFights).length);
  return { campaigns: campaigns.length, fights, ruleProfiles: objects(d.ruleProfiles).length };
}

/** The pictures of the backup's campaign pages: their names, and what each holds as base64. */
export function desktopPicturesIn(pack: unknown): { name: string; dataUri: string }[] {
  const campaigns = desktopOf(pack).campaigns;
  const pictures = isObject(campaigns) && isObject(campaigns.pictures) ? campaigns.pictures : {};
  return Object.entries(pictures).flatMap(([name, base64]) => {
    const type = /^[\w-]+\.(png|jpg)$/.exec(name)?.[1];
    return type && typeof base64 === 'string' ? [{ name, dataUri: `data:image/${type === 'png' ? 'png' : 'jpeg'};base64,${base64}` }] : [];
  });
}

const KINDS: readonly unknown[] = ['person', 'place', 'thing', 'note'] satisfies CampaignPage['kind'][];
const pagesIn = (v: unknown): CampaignPage[] =>
  objects(v)
    .filter(p => text(p.id) && text(p.name).trim())
    .map(p => ({
      ...p,
      id: text(p.id),
      kind: KINDS.includes(p.kind) ? (p.kind as CampaignPage['kind']) : 'note',
      name: text(p.name),
      also: texts(p.also),
      text: text(p.text),
      forPlayers: text(p.forPlayers),
      picture: text(p.picture),
      folder: text(p.folder).trim(),
      updatedAt: num(p.updatedAt),
    }));

const foldersIn = (c: { pageFolders?: unknown }, pages: CampaignPage[]): string[] =>
  foldersOf({ pages, pageFolders: texts(c.pageFolders).flatMap(name => name.trim() || []) });

/** The table rules the desktop keeps in a campaign's `rules` (the room-link policy) that this app keeps in its house rules. */
const CHOICE_RULES = ['monsterHpDisplay', 'bloodiedThreshold', 'revealMonsterAc'] as const;
const FLAG_RULES = ['permanentRewardsAutomatic', 'ruleSuggestionsEnabled', 'homebrewNeedsApproval'] as const;

/** A campaign's members that the desktop has too, each written in the desktop's own place: what is left rides along as `phoneCampaign`. */
const SHARED_MEMBERS = [
  'id',
  'name',
  'description',
  'notes',
  'characterIds',
  'quests',
  'sessionLog',
  'pages',
  'pageFolders',
  'bannedPackIds',
  'bannedSubclassIds',
  'requiredPacks',
  'rulesetId',
  'rulesetRevision',
] as const satisfies readonly (keyof Campaign)[];

/** A backup's `desktop` member as this app writes it. */
export type DesktopParts = {
  formatVersion: 1;
  /** `pictures`: those the pages name, as base64. */
  campaigns: { next: number; campaigns: Obj[]; pictures?: Record<string, string> };
  ruleProfiles: CustomRuleProfile[];
  looseFights: PrepSavedFight[];
};

export function desktopPartsOut(
  campaigns: readonly Campaign[],
  fights: readonly PreparedEncounter[],
  profiles: readonly CustomRuleProfile[],
  monsterOf: (id: string) => MonsterTemplate | undefined,
  /** The pictures the campaigns' pages name: data URIs by name. */
  pictures: ReadonlyMap<string, string> = new Map(),
): DesktopParts {
  const kept = new Set(campaigns.map(c => c.id));
  return {
    formatVersion: 1,
    campaigns: {
      next: 1,
      campaigns: campaigns.map(c =>
        campaignOut(
          c,
          preparedFightsOut(
            fights.filter(f => f.campaignId === c.id),
            monsterOf,
          ),
        ),
      ),
      ...(pictures.size > 0
        ? { pictures: Object.fromEntries([...pictures].map(([name, uri]) => [name, uri.slice(uri.indexOf(',') + 1)])) }
        : {}),
    },
    ruleProfiles: profiles.filter(p => !isPresetProfileId(p.id)),
    // a fight of no campaign, or of one that has been deleted
    looseFights: preparedFightsOut(
      fights.filter(f => !f.campaignId || !kept.has(f.campaignId)),
      monsterOf,
    ),
  };
}

function campaignOut(c: Campaign, encounters: PrepSavedFight[]): Obj {
  const house = c.rules.customRules;
  const rules: Obj = {
    bannedPackIds: c.bannedPackIds ?? [],
    bannedSubclassIds: c.bannedSubclassIds ?? [],
    requiredPacks: c.requiredPacks ?? [],
  };
  if (c.rules.maxLevel !== null) rules.maxLevel = c.rules.maxLevel;
  for (const k of [...CHOICE_RULES, ...FLAG_RULES]) if (house[k] !== undefined) rules[k] = house[k];
  if (typeof house.lockPlayerFreeEdit === 'boolean') rules.freeEditAllowed = !house.lockPlayerFreeEdit;
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? '',
    notes: c.notes,
    party: c.characterIds,
    rules,
    ...(c.rulesetId ? { rulesetLock: { id: c.rulesetId, revision: c.rulesetRevision ?? '' } } : {}),
    updatedAt: seconds(c.createdAt), // this app keeps no time of change in a campaign
    encounters,
    quests: questsOut(c.quests ?? []),
    // this app keeps the log newest first; the desktop keeps it newest last
    sessionLog: sessionLogOut(c.sessionLog ?? []).reverse(),
    ...(c.pages?.length ? { pages: c.pages } : {}),
    ...(foldersOf(c).length ? { pageFolders: foldersOf(c) } : {}),
    phoneCampaign: without(c, SHARED_MEMBERS),
  };
}

function campaignIn(c: Obj, deviceId: string, madeBy: string, now: number): Campaign {
  const rules = isObject(c.rules) ? c.rules : {};
  const lock = isObject(c.rulesetLock) ? c.rulesetLock : {};
  const rulesetId = text(lock.id) || text(rules.rulesetId);
  // what only this app keeps, when a phone wrote the backup. It comes from a file, so each member is read, not taken as it is.
  const phone = isObject(c.phoneCampaign) ? c.phoneCampaign : {};
  const own = isObject(phone.rules) ? sanitizeProfileRules(phone.rules) : null;
  const customRules: Obj = without(own?.customRules ?? {}, [...CHOICE_RULES, ...FLAG_RULES, 'lockPlayerFreeEdit']);
  for (const k of CHOICE_RULES) if (typeof rules[k] === 'string') customRules[k] = rules[k];
  for (const k of FLAG_RULES) if (typeof rules[k] === 'boolean') customRules[k] = rules[k];
  if (typeof rules.freeEditAllowed === 'boolean') customRules.lockPlayerFreeEdit = !rules.freeEditAllowed;
  const level = rules.maxLevel;
  const noLevel = own ? null : DEFAULT_RULES.maxLevel; // this app writes a limit when there is one; the desktop may name none
  const maxLevel = typeof level === 'number' && Number.isInteger(level) && level >= 1 ? level : noLevel;
  const banned = texts(rules.bannedPackIds);
  const bannedSubclasses = texts(rules.bannedSubclassIds);
  const pages = pagesIn(c.pages);
  const pageFolders = foldersIn(c, pages);
  const required = objects(rules.requiredPacks)
    .filter(p => text(p.id))
    .map(p => ({ id: text(p.id), ...(text(p.minVersion) ? { minVersion: text(p.minVersion) } : {}) }));
  const party = objects(phone.party).map(m => ({
    characterId: text(m.characterId),
    name: text(m.name),
    hp: num(m.hp),
    maxHp: num(m.maxHp),
    ac: num(m.ac),
    seenAt: num(m.seenAt),
  }));
  // the DM of the device that made the backup is the DM on the one it is restored to; a campaign it only played in stays its DM's
  const dm = text(phone.dmDeviceId);
  return {
    id: text(c.id),
    name: text(c.name) || 'Campaign',
    dmDeviceId: dm && madeBy && dm !== madeBy ? dm : deviceId,
    joinCode: text(phone.joinCode),
    rules: { ...DEFAULT_RULES, ...own, maxLevel, customRules },
    playerIds: texts(phone.playerIds),
    characterIds: texts(c.party),
    ...(party.length > 0 ? { party } : {}),
    notes: text(c.notes),
    createdAt: num(phone.createdAt) || now,
    ...(text(c.description) ? { description: text(c.description) } : {}),
    quests: questsIn(c.quests),
    sessionLog: sessionLogIn(c.sessionLog)
      .reverse()
      .sort((a, b) => b.date - a.date),
    ...(pages.length > 0 ? { pages } : {}),
    ...(pageFolders.length > 0 ? { pageFolders } : {}),
    ...(banned.length > 0 ? { bannedPackIds: banned } : {}),
    ...(bannedSubclasses.length > 0 ? { bannedSubclassIds: bannedSubclasses } : {}),
    ...(required.length > 0 ? { requiredPacks: required } : {}),
    ...(rulesetId ? { rulesetId: rulesetId as RulesetId } : {}),
    ...(rulesetId && text(lock.revision) ? { rulesetRevision: text(lock.revision) } : {}),
  };
}

/** What makes two campaigns the same one, for "already here exactly as it is": compared as a backup holds them (times in seconds). */
const sameAs = (a: Campaign, b: Campaign): boolean => {
  const key = (c: Campaign) =>
    canonicalJson([
      c.name,
      c.description ?? '',
      c.notes,
      c.characterIds,
      questsOut(c.quests ?? []),
      sessionLogOut(c.sessionLog ?? []),
      c.rulesetId ?? '',
      pagesIn(c.pages), // as they are read, so a page without its optional members is the same page
      foldersIn(c, pagesIn(c.pages)),
    ]);
  return key(a) === key(b);
};

/** What a restored copy is called beside the one already here; a name that already says it keeps it as it is. */
export const copyName = (name: string): string => (name.endsWith(' (copy)') ? name : `${name} (copy)`);

/**
 * The backup's campaigns, each with its saved fights as prepared fights (fightsToAdd says which of them to keep). Nothing here is
 * replaced: a campaign here exactly as it is comes back marked `here`, to be left as it is, and one whose id is taken (ids are counted
 * per computer, so another computer's "camp1" is not this one's) comes in under `freshId()`,
 * named as a copy when it has the name of the one here.
 */
export function desktopCampaignsIn(
  pack: unknown,
  here: readonly Campaign[],
  deviceId: string,
  freshId: () => string,
  now = Date.now(),
): { campaign: Campaign; fights: PreparedEncounter[]; here: boolean }[] {
  const madeBy = isObject(pack) ? text(pack.deviceId) : '';
  const taken = [...here];
  return campaignsOf(desktopOf(pack)).map(raw => {
    let campaign = campaignIn(raw, deviceId, madeBy, now);
    const mine = taken.find(c => c.id === campaign.id);
    let same = !!mine && sameAs(mine, campaign);
    if (mine && !same) {
      // a changed one keeps its place: the backup's goes beside it, told apart by its name, and once however often the backup is restored
      if (mine.name === campaign.name) campaign = { ...campaign, name: copyName(campaign.name) };
      const before = taken.find(c => sameAs(c, campaign));
      if (before) campaign = { ...campaign, id: before.id };
      same = !!before;
    }
    if (!same && (mine || !campaign.id)) {
      let id = freshId();
      while (taken.some(c => c.id === id)) id = freshId();
      campaign = { ...campaign, id };
    }
    if (!same) taken.push(campaign);
    return { campaign, fights: objects(raw.encounters).map(f => preparedFightIn(f, campaign.id)), here: same };
  });
}

/** The backup's prepared fights that belong to no campaign. */
export const looseFightsIn = (pack: unknown): PreparedEncounter[] =>
  objects(desktopOf(pack).looseFights).map(f => preparedFightIn(f, undefined));

/** The fights a restore adds: one already here as it is is left out, and one whose id is taken by another comes in under a fresh id. */
export function fightsToAdd(
  fights: readonly PreparedEncounter[],
  here: readonly PreparedEncounter[],
  freshId: () => string,
): PreparedEncounter[] {
  const key = (f: PreparedEncounter) => canonicalJson({ ...f, updatedAt: 0 }); // saving a fight sets its time of change
  return fights.flatMap(f => {
    const mine = here.find(h => h.id === f.id);
    if (mine && key(mine) === key(f)) return [];
    return [mine || !f.id ? { ...f, id: freshId() } : f];
  });
}

/** Where a profile came from: this app's own word for it when a phone wrote the backup. */
const sourceIn = (s: unknown): CustomRuleProfile['source'] =>
  isObject(s) && (s.kind === 'local' || s.kind === 'imported')
    ? { kind: s.kind, ...(text(s.label) ? { label: text(s.label) } : {}) }
    : { kind: 'imported', label: 'Desktop backup' };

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
      source: sourceIn(r.source),
      createdAt: num(r.createdAt),
      updatedAt: num(r.updatedAt),
    });
  }
  return { profiles, skipped };
}
