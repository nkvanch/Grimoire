// src/session/prepEnvelope.ts
// The session prep's envelope (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device identity", point 3):
// {"format":"grimoire-session-prep","version":1,campaignId,campaignName,rulesetId,rulesetRevision,"payloadFormat":1,revision,view,from,
// madeAt,payload}. Checked whole before anything is kept, in the contract's words. What each part holds is engine/sessionPrepParts.ts.
// Also how a receiver keeps them: one per campaign and sending device, trust on first use (point 4).

export const PREP_FORMAT = 'grimoire-session-prep';
export const PREP_PAYLOAD_FORMAT = 1;

export type PrepEnvelope = {
  format: typeof PREP_FORMAT;
  version: 1;
  campaignId: string;
  campaignName: string;
  rulesetId: string;
  rulesetRevision: string;
  payloadFormat: number;
  revision: number;
  view: 'full' | 'blocked';
  from: { deviceId: string; nickname: string };
  madeAt: number;
  payload: Record<string, unknown>;
};

/** What the receiver knows of a ruleset: its label and the parts its DM side declares (null: it has no DM side). */
export type PrepRuleset = { label: string; prepParts: readonly string[] | null };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** The envelope, or why it cannot be opened. `rulesetOf` answers for a ruleset id this app has, else undefined. */
export function checkPrepEnvelope(
  v: unknown,
  rulesetOf: (id: string) => PrepRuleset | undefined,
): { envelope: PrepEnvelope } | { refused: string } {
  const notOne = { refused: 'This is not a session prep this app can read.' };
  if (!isObject(v) || v.format !== PREP_FORMAT || v.version !== 1) return notOne;
  if (typeof v.payloadFormat !== 'number' || !Number.isInteger(v.payloadFormat)) return notOne;
  if (v.payloadFormat > PREP_PAYLOAD_FORMAT)
    return {
      refused: `This session prep is in a newer format (${v.payloadFormat}) than this app reads (${PREP_PAYLOAD_FORMAT}). Update the app to open it.`,
    };
  if (!text(v.rulesetId)) return notOne;
  const ruleset = rulesetOf(v.rulesetId);
  if (!ruleset) return { refused: `This session prep is for ${v.rulesetId}, which this app does not have.` };
  if (!ruleset.prepParts) return { refused: `${ruleset.label} has no DM side in this app, so its session prep cannot be opened.` };
  const from = v.from;
  if (
    !text(v.campaignId) ||
    typeof v.campaignName !== 'string' ||
    typeof v.rulesetRevision !== 'string' ||
    typeof v.revision !== 'number' ||
    !Number.isInteger(v.revision) ||
    v.revision < 1 ||
    (v.view !== 'full' && v.view !== 'blocked') ||
    !isObject(from) ||
    typeof from.deviceId !== 'string' ||
    typeof from.nickname !== 'string' ||
    typeof v.madeAt !== 'number' ||
    !isObject(v.payload) ||
    !Object.keys(v.payload).every(part => ruleset.prepParts!.includes(part))
  )
    return notOne;
  return { envelope: v as PrepEnvelope };
}

/** A prep from the parts its game's DM side declares (only those travel), for the room or a file. */
export function buildPrepEnvelope(p: {
  campaignId: string;
  campaignName: string;
  rulesetId: string;
  rulesetRevision: string;
  revision: number;
  view: 'full' | 'blocked';
  from: { deviceId: string; nickname: string };
  madeAt: number;
  prepParts: readonly string[];
  parts: Record<string, unknown>;
}): PrepEnvelope {
  const payload = Object.fromEntries(Object.entries(p.parts).filter(([part, value]) => p.prepParts.includes(part) && value !== undefined));
  return {
    format: PREP_FORMAT,
    version: 1,
    campaignId: p.campaignId,
    campaignName: p.campaignName,
    rulesetId: p.rulesetId,
    rulesetRevision: p.rulesetRevision,
    payloadFormat: PREP_PAYLOAD_FORMAT,
    revision: p.revision,
    view: p.view,
    from: p.from,
    madeAt: p.madeAt,
    payload,
  };
}

/** A received prep as this device keeps it. `senderKey`: the device key that sealed it (base64), null when it was opened from a file.
 *  `otherDevice`: the campaign already had a prep from another key; this one is kept beside it, never in its place. */
export type KeptPrep = { envelope: PrepEnvelope; senderKey: string | null; receivedAt: number; otherDevice: boolean; unlocked?: boolean };
export type KeepOutcome = 'kept' | 'updated' | 'not-newer' | 'other-device';

/**
 * The contract's keeping rule (point 3 and 4): one prep per campaign and sending key; a higher revision replaces it, a lower or equal one
 * is ignored; a prep for a campaign that already has one from another key is kept beside it, said to be from another device.
 */
export function keepPrep(
  kept: readonly KeptPrep[],
  envelope: PrepEnvelope,
  senderKey: string | null,
  now: number,
): { kept: KeptPrep[]; outcome: KeepOutcome } {
  const same = kept.find(k => k.envelope.campaignId === envelope.campaignId && k.senderKey === senderKey);
  if (same) {
    if (envelope.revision <= same.envelope.revision) return { kept: [...kept], outcome: 'not-newer' };
    return { kept: kept.map(k => (k === same ? { ...k, envelope, receivedAt: now, unlocked: false } : k)), outcome: 'updated' };
  }
  const otherDevice = kept.some(k => k.envelope.campaignId === envelope.campaignId);
  return { kept: [...kept, { envelope, senderKey, receivedAt: now, otherDevice }], outcome: otherDevice ? 'other-device' : 'kept' };
}
