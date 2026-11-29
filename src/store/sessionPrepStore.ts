// src/store/sessionPrepStore.ts
// The DM's session prep handed to another device (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device
// identity"): built from an offline campaign (its notes, quests, session log, prepared encounters, and the fight under way when it is
// that campaign's), sealed to a device in the room or written to a .grimoire-prep file, full or blocked, and Updated with a higher
// revision. Received ones are kept one per campaign and sending device (trust on first use). A blocked one stays locked until this device
// is seated DM for its campaign; then it becomes the device's own campaign. Persisted in the session store (SQLite).
import { create } from 'zustand';
import { x25519 } from '@noble/curves/ed25519';
import type { Campaign } from '../engine/types';
import { dmSideForRuleset } from '../engine/dmSide';
import { campaignFromParts, liveFightOut, preparedFightIn, preparedFightsOut, questsOut, sessionLogOut } from '../engine/sessionPrepParts';
import { RULESET_REVISION } from '../engine/ruleset/dnd5eOperations';
import { DEFAULT_RULES } from '../engine/defaults';
import { newId } from '../engine/ids';
import { blake2b } from '@noble/hashes/blake2b';
import { resolveMonsterById } from '../content/contentResolution';
import {
  buildPrepEnvelope,
  checkPrepEnvelope,
  keepPrep,
  type KeepOutcome,
  type KeptPrep,
  type PrepEnvelope,
  type PrepRuleset,
} from '../session/prepEnvelope';
import { openBox, sealBox } from '../session/prepBox';
import { fromBase64, toBase64 } from '../session/sealed';
import type { ParticipantId } from '../session/types';
import { getSessionKv } from '../db/sessionDocRepo';
import { getOrCreateDeviceSecret } from '../db/deviceRepo';
import { saveCampaign } from '../db/campaignRepo';
import { useCampaignStore } from './campaignStore';
import { useCombatStore } from './combatStore';
import { useDeviceStore } from './deviceStore';
import { useEncounterStore } from './encounterStore';
import { useHomebrewStore } from './homebrewStore';

const KEPT_KEY = 'prep/received';
const PINNED_KEY = 'prep/pinned-keys';
const revisionKey = (campaignId: string) => `prep/revision/${campaignId}`;
const randomBytes = (n: number): Uint8Array => (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(n);

async function deviceSecret(): Promise<Uint8Array> {
  return fromBase64(await getOrCreateDeviceSecret(() => toBase64(randomBytes(32))));
}

/** What this app knows of a ruleset for a prep: its label and the parts its DM side declares. */
export function prepRulesetOf(id: string): PrepRuleset | undefined {
  const found = dmSideForRuleset(id, useHomebrewStore.getState().generic);
  return found && { label: found.label, prepParts: found.side ? found.side.prepParts : null };
}

/** The campaign's ruleset for a prep: the one it was made under, else D&D 5e (2014), the app's first. */
const rulesetOfCampaign = (c: Campaign): string => c.rulesetId ?? 'dnd5e-2014';

type Sent = { to: ParticipantId; campaignId: string; view: 'full' | 'blocked' };
type Exported = { campaignId: string; view: 'full' | 'blocked' };

type PrepStore = {
  kept: KeptPrep[];
  loaded: boolean;
  /** Preps sent through the room this session, for "Update sent session prep". */
  sent: Sent[];
  lastExport: Exported | null;
  /** The last thing said about an arriving prep (kept, updated, refused and why). */
  notice: string | null;
  load: () => Promise<void>;
  receiveSealed: (fromNickname: string, sealed: string) => Promise<void>;
  openFile: (text: string) => Promise<KeepOutcome | { refused: string }>;
  remove: (k: KeptPrep) => Promise<void>;
  unlockSeated: (campaignId: string) => Promise<number>;
};

async function persist(kept: KeptPrep[]): Promise<void> {
  await getSessionKv().set(KEPT_KEY, kept);
}

async function keepOne(envelope: PrepEnvelope, senderKey: string | null): Promise<KeepOutcome> {
  const st = usePrepStore.getState();
  if (!st.loaded) await st.load();
  const result = keepPrep(usePrepStore.getState().kept, envelope, senderKey, Date.now());
  usePrepStore.setState({ kept: result.kept });
  await persist(result.kept);
  return result.outcome;
}

const saidOf = (outcome: KeepOutcome, e: PrepEnvelope): string =>
  outcome === 'kept'
    ? `Session prep for "${e.campaignName}" from ${e.from.nickname} received.`
    : outcome === 'updated'
      ? `Session prep for "${e.campaignName}" updated (revision ${e.revision}).`
      : outcome === 'other-device'
        ? `A session prep for "${e.campaignName}" came from another device; it is kept beside the one you had.`
        : `A session prep for "${e.campaignName}" that is not newer than yours was ignored.`;

export const usePrepStore = create<PrepStore>((set, get) => ({
  kept: [],
  loaded: false,
  sent: [],
  lastExport: null,
  notice: null,
  load: async () => {
    const kept =
      (await getSessionKv()
        .get<KeptPrep[]>(KEPT_KEY)
        .catch(() => null)) ?? [];
    set({ kept: Array.isArray(kept) ? kept : [], loaded: true });
  },
  receiveSealed: async (fromNickname, sealed) => {
    const opened = openBox(sealed, await deviceSecret());
    if (!opened) return; // not for this device's key, changed, or not a box: dropped (the contract)
    let value: unknown;
    try {
      value = JSON.parse(opened.plain);
    } catch {
      set({ notice: `A session prep from ${fromNickname} could not be read.` });
      return;
    }
    const checked = checkPrepEnvelope(value, prepRulesetOf);
    if ('refused' in checked) {
      set({ notice: `A session prep from ${fromNickname} was not opened: ${checked.refused}` });
      return;
    }
    const outcome = await keepOne(checked.envelope, toBase64(opened.senderPublic));
    set({ notice: saidOf(outcome, checked.envelope) });
  },
  openFile: async text => {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { refused: 'This is not a session prep this app can read.' };
    }
    const checked = checkPrepEnvelope(value, prepRulesetOf);
    if ('refused' in checked) return checked;
    return keepOne(checked.envelope, null);
  },
  remove: async k => {
    const kept = get().kept.filter(x => x !== k);
    set({ kept });
    await persist(kept);
  },
  unlockSeated: async campaignId => {
    if (!get().loaded) await get().load();
    const locked = get().kept.filter(
      k => k.envelope.campaignId === campaignId && k.envelope.view === 'blocked' && !k.unlocked && !k.otherDevice,
    );
    for (const k of locked) await makeOwn(k.envelope);
    if (locked.length === 0) return 0;
    const kept = get().kept.map(k => (locked.includes(k) ? { ...k, unlocked: true } : k));
    set({ kept, notice: `The session prep for "${locked[0].envelope.campaignName}" is now this device's own.` });
    await persist(kept);
    return locked.length;
  },
}));

/**
 * A prep becoming this device's own (a blocked one, unlocked): readable here from now on, and, when no campaign on this device has its
 * id, made into one with its prepared fights. A campaign already here is never changed by a prep (it came from another device; the
 * person reads it and copies what they want), and imported fights get fresh ids, so none takes the place of one already here.
 */
async function makeOwn(e: PrepEnvelope): Promise<void> {
  const cs = useCampaignStore.getState();
  const deviceId = useDeviceStore.getState().session?.deviceId ?? '';
  if (cs.campaigns.some(c => c.id === e.campaignId)) return;
  const base: Campaign = {
    id: e.campaignId,
    name: e.campaignName,
    dmDeviceId: deviceId,
    joinCode: '',
    rules: { ...DEFAULT_RULES },
    playerIds: [],
    characterIds: [],
    notes: '',
    createdAt: Date.now(),
    rulesetId: e.rulesetId as Campaign['rulesetId'],
    rulesetRevision: e.rulesetRevision,
  };
  await saveCampaign(campaignFromParts(base, e.payload));
  await cs.loadCampaigns();
  const fights = Array.isArray(e.payload.preparedFights) ? e.payload.preparedFights : [];
  for (const f of fights) {
    if (typeof f === 'object' && f !== null)
      await useEncounterStore
        .getState()
        .saveEncounterDraft({ ...preparedFightIn(f as Record<string, unknown>, e.campaignId), id: newId('enc') });
  }
}

/** The envelope for one of this device's campaigns, its revision one higher than the last sent or written. */
export async function buildPrepFor(campaignId: string, view: 'full' | 'blocked'): Promise<PrepEnvelope | { refused: string }> {
  const campaign = useCampaignStore.getState().campaigns.find(c => c.id === campaignId);
  if (!campaign) return { refused: 'That campaign is not on this device.' };
  const rulesetId = rulesetOfCampaign(campaign);
  const ruleset = prepRulesetOf(rulesetId);
  if (!ruleset?.prepParts)
    return { refused: `Session prep cannot be sent for ${ruleset?.label ?? rulesetId}: it has no DM side in this app.` };
  const homebrew = useHomebrewStore.getState();
  const combat = useCombatStore.getState();
  const fightHere = combat.combat.active && useCampaignStore.getState().activeCampaign?.id === campaignId;
  const parts: Record<string, unknown> = {
    notes: campaign.notes ?? '',
    quests: questsOut(campaign.quests ?? []),
    sessionLog: sessionLogOut(campaign.sessionLog ?? []),
    preparedFights: preparedFightsOut(
      useEncounterStore.getState().encounters.filter(enc => enc.campaignId === campaignId),
      id => resolveMonsterById(id, homebrew.monsters),
    ),
    ...(fightHere ? { liveFight: liveFightOut(combat.combat, combat.entities) } : {}),
  };
  for (const part of ruleset.prepParts) {
    if (part.startsWith('category:')) {
      const type = part.slice('category:'.length);
      parts[part] = homebrew.generic.filter(d => d.type === type).map(d => d.record);
    }
  }
  const kv = getSessionKv();
  const revision = ((await kv.get<number>(revisionKey(campaignId))) ?? 0) + 1;
  await kv.set(revisionKey(campaignId), revision);
  const session = useDeviceStore.getState().session;
  return buildPrepEnvelope({
    campaignId,
    campaignName: campaign.name,
    rulesetId,
    rulesetRevision: campaign.rulesetRevision ?? RULESET_REVISION[rulesetId] ?? '1',
    revision,
    view,
    from: { deviceId: session?.deviceId ?? '', nickname: session?.nickname || 'DM' },
    madeAt: Date.now(),
    prepParts: ruleset.prepParts,
    parts,
  });
}

/** A short fingerprint of a device key, for two people to compare on their screens ("3F2A 9C10"). */
export function keyFingerprint(key: string): string {
  try {
    const h = Array.from(blake2b(fromBase64(key), { dkLen: 4 }), b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `${h.slice(0, 4)} ${h.slice(4)}`;
  } catch {
    return '?';
  }
}

/** The key this device first saw for a participant (trust on first use), or null. */
export async function pinnedKeyOf(to: ParticipantId): Promise<string | null> {
  return ((await getSessionKv().get<Record<string, string>>(PINNED_KEY)) ?? {})[to] ?? null;
}

/**
 * Seals a campaign's prep to one participant's device and sends it through the room; remembered for Update. The key a participant
 * first gave is kept; one that has changed since (another install, or a room that swapped it) is not sent to unless `acceptNewKey`.
 */
export async function sendPrep(
  peer: { sendPrep: (to: ParticipantId, sealed: string) => string },
  to: ParticipantId,
  deviceKey: string,
  campaignId: string,
  view: 'full' | 'blocked',
  acceptNewKey = false,
): Promise<string | null | 'key-changed'> {
  const kv = getSessionKv();
  const pinned = (await kv.get<Record<string, string>>(PINNED_KEY)) ?? {};
  if (pinned[to] && pinned[to] !== deviceKey && !acceptNewKey) return 'key-changed';
  if (pinned[to] !== deviceKey) await kv.set(PINNED_KEY, { ...pinned, [to]: deviceKey });
  const env = await buildPrepFor(campaignId, view);
  if ('refused' in env) return env.refused;
  const box = sealBox(JSON.stringify(env), await deviceSecret(), fromBase64(deviceKey), randomBytes);
  if (box.length > 3_000_000) return 'This session prep is too large to send through the room; export it as a file instead.';
  peer.sendPrep(to, box);
  usePrepStore.setState(s => ({ sent: [...s.sent.filter(x => !(x.to === to && x.campaignId === campaignId)), { to, campaignId, view }] }));
  return null;
}

/** "Update sent session prep": every prep sent this session goes again, one revision higher, to the devices still in the room. */
export async function updateSentPreps(
  peer: { sendPrep: (to: ParticipantId, sealed: string) => string },
  devices: Record<string, string>,
): Promise<number> {
  let n = 0;
  for (const s of usePrepStore.getState().sent) {
    const key = devices[s.to];
    if (!key) continue;
    if ((await sendPrep(peer, s.to, key, s.campaignId, s.view)) === null) n++; // a changed key is not sent to on an Update
  }
  return n;
}

/** The file's text and name for an export (and "Update export", the same file one revision higher). */
export async function prepFileFor(
  campaignId: string,
  view: 'full' | 'blocked',
): Promise<{ text: string; filename: string } | { refused: string }> {
  const env = await buildPrepFor(campaignId, view);
  if ('refused' in env) return env;
  usePrepStore.setState({ lastExport: { campaignId, view } });
  const safe = env.campaignName.replace(/[^A-Za-z0-9 _-]+/g, '').trim() || 'campaign';
  return { text: JSON.stringify(env, null, 1), filename: `${safe} session prep.grimoire-prep` };
}

/** This device's public key (base64), for showing which device it is. */
export async function devicePublicKey(): Promise<string> {
  return toBase64(x25519.getPublicKey(await deviceSecret()));
}

// Offline seating: opening a campaign on this device as its DM unlocks a blocked prep for it (the contract's point 7).
useCampaignStore.subscribe(s => {
  if (s.isDm && s.activeCampaign)
    void usePrepStore
      .getState()
      .unlockSeated(s.activeCampaign.id)
      .catch(() => undefined);
});
