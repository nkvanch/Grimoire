// The session prep's envelope checked whole (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, point 3), in the contract's words.
import { buildPrepEnvelope, checkPrepEnvelope, keepPrep, type PrepEnvelope, type PrepRuleset } from '../prepEnvelope';

const RULESETS: Record<string, PrepRuleset> = {
  'dnd5e-2014': { label: 'D&D 5e (2014)', prepParts: ['preparedFights', 'quests', 'sessionLog', 'notes', 'liveFight'] },
  plain: { label: 'Plain Game', prepParts: null },
};
const rulesetOf = (id: string) => RULESETS[id];
const envelope = (over: Record<string, unknown> = {}) => ({
  format: 'grimoire-session-prep',
  version: 1,
  campaignId: 'c1',
  campaignName: 'Curse',
  rulesetId: 'dnd5e-2014',
  rulesetRevision: '1',
  payloadFormat: 1,
  revision: 1,
  view: 'full',
  from: { deviceId: 'd1', nickname: 'Dee' },
  madeAt: 1,
  payload: { quests: [], notes: '' },
  ...over,
});

it('opens a well-formed envelope whose parts its game declares', () => {
  expect(checkPrepEnvelope(envelope(), rulesetOf)).toMatchObject({ envelope: { campaignId: 'c1', view: 'full' } });
});

it("refuses in the contract's words: a ruleset not here, a newer payload format, a game with no DM side", () => {
  expect(checkPrepEnvelope(envelope({ rulesetId: 'pf2e' }), rulesetOf)).toEqual({
    refused: 'This session prep is for pf2e, which this app does not have.',
  });
  expect(checkPrepEnvelope(envelope({ payloadFormat: 2 }), rulesetOf)).toEqual({
    refused: 'This session prep is in a newer format (2) than this app reads (1). Update the app to open it.',
  });
  expect(checkPrepEnvelope(envelope({ rulesetId: 'plain' }), rulesetOf)).toEqual({
    refused: 'Plain Game has no DM side in this app, so its session prep cannot be opened.',
  });
});

it.each([
  ['another format', { format: 'something-else' }],
  ['a revision below 1', { revision: 0 }],
  ['a view that is neither full nor blocked', { view: 'peek' }],
  ['a part its game does not declare', { payload: { 'category:secret': [] } }],
  ['no sender', { from: null }],
])('refuses %s whole', (_what, over) => {
  expect(checkPrepEnvelope(envelope(over), rulesetOf)).toEqual({ refused: 'This is not a session prep this app can read.' });
});

it('builds an envelope holding only the parts its game declares, and it passes the check', () => {
  const env = buildPrepEnvelope({
    campaignId: 'c1',
    campaignName: 'Curse',
    rulesetId: 'dnd5e-2014',
    rulesetRevision: '1',
    revision: 3,
    view: 'blocked',
    from: { deviceId: 'd1', nickname: 'Dee' },
    madeAt: 5,
    prepParts: ['quests', 'notes'],
    parts: { quests: [], notes: 'n', sessionLog: [], liveFight: undefined },
  });
  expect(env.payload).toEqual({ quests: [], notes: 'n' });
  expect(checkPrepEnvelope(JSON.parse(JSON.stringify(env)), rulesetOf)).toMatchObject({ envelope: { revision: 3, view: 'blocked' } });
});

describe('keepPrep (trust on first use, per campaign)', () => {
  const env = (revision: number, campaignId = 'c1') => ({ ...envelope({ revision, campaignId }) }) as PrepEnvelope;
  it('keeps the first, replaces it only with a higher revision from the same key, and keeps another key beside it', () => {
    let kept = keepPrep([], env(1), 'K', 1);
    expect(kept.outcome).toBe('kept');
    expect(keepPrep(kept.kept, env(1), 'K', 2).outcome).toBe('not-newer');
    kept = keepPrep(kept.kept, env(2), 'K', 3);
    expect(kept.outcome).toBe('updated');
    expect(kept.kept).toHaveLength(1);
    expect(kept.kept[0].envelope.revision).toBe(2);
    const other = keepPrep(kept.kept, env(9), 'X', 4);
    expect(other.outcome).toBe('other-device');
    expect(other.kept.map(k => [k.senderKey, k.envelope.revision, k.otherDevice])).toEqual([
      ['K', 2, false],
      ['X', 9, true],
    ]);
    expect(keepPrep(other.kept, env(1, 'c2'), null, 5).kept.at(-1)).toMatchObject({ senderKey: null, otherDevice: false });
  });
});
