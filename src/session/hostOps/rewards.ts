// Reward ops: the DM grants or withdraws a reward, and its player accepts, modifies or declines it.
import { OpResult, ParticipantId, PublicParticipant, Reward, RewardStatus } from '../types';
import { optStr, rewardKind, str } from '../hostValidation';
import { Done, nick, OpHost, OpOf } from './opHost';

export type RewardHost = Pick<OpHost, 'state' | 'commit'>;

export type RewardOp = OpOf<'dm.grant_reward' | 'dm.cancel_reward' | 'player.respond_reward'>;

export function rewardOp(h: RewardHost, pid: ParticipantId, actor: PublicParticipant, body: RewardOp, done: Done): OpResult {
  switch (body.kind) {
    case 'dm.grant_reward': {
      if (!str(body.rewardId) || !str(body.targetId) || !rewardKind(body.rewardKind) || !str(body.label))
        return done('rejected', 'malformed');
      if (body.description !== undefined && !optStr(body.description)) return done('rejected', 'malformed');
      if (body.tierTrack !== undefined && body.tierTrack !== null && !str(body.tierTrack)) return done('rejected', 'malformed');
      if (h.state().rewards[body.rewardId]) return done('rejected', 'reward-exists');
      const target = h.state().participants[body.targetId];
      if (!target || !target.capabilities.includes('player')) return done('rejected', 'unknown-target');
      const reward: Reward = {
        id: body.rewardId,
        requesterId: pid,
        targetId: body.targetId,
        kind: body.rewardKind,
        label: body.label,
        description: body.description ?? null,
        tierTrack: body.tierTrack ?? null,
        status: 'PENDING',
        playerNote: null,
        supersededBy: null,
        createdAtRevision: h.state().revision + 1,
        resolvedAtRevision: null,
      };
      h.commit({ t: 'reward_granted', reward }, pid, {
        kind: 'reward',
        text: `DM granted ${nick(h.state(), target.id)} a reward: "${reward.label}"`,
        scope: 'participants',
        participantIds: [target.id],
        refId: reward.id,
      });
      // DM_SCREEN_SPEC.md item 13's "applies immediately" branch of the Permanent DM Rewards
      // policy (item 11) — ENFORCED, closing the gap Reward's own doc comment in types.ts
      // explicitly named ("this wire format doesn't carry [a policy field]... disclosed, not
      // silently assumed"). Default false (require Player approval, the PENDING status above).
      if (h.state().campaign?.permanentRewardsAutomatic === true) {
        const audienceScope = { scope: 'participants' as const, participantIds: [target.id], refId: reward.id };
        h.commit({ t: 'reward_resolved', rewardId: reward.id, status: 'ACCEPTED', playerNote: null }, pid, {
          kind: 'reward',
          text: `"${reward.label}" applied automatically (campaign policy)`,
          ...audienceScope,
        });
        supersedePriorTier(h, reward, pid, audienceScope);
      }
      return done('applied');
    }

    case 'dm.cancel_reward': {
      const r = h.state().rewards[body.rewardId];
      if (!r) return done('rejected', 'unknown-reward');
      if (r.status !== 'PENDING') return done('rejected', 'already-resolved');
      h.commit({ t: 'reward_resolved', rewardId: r.id, status: 'CANCELLED', playerNote: null }, pid, {
        kind: 'reward',
        text: `DM withdrew the reward "${r.label}"`,
        scope: 'participants',
        participantIds: [r.targetId],
        refId: r.id,
      });
      return done('applied');
    }

    case 'player.respond_reward':
      return respondReward(h, pid, actor, body, done);
  }
}

function respondReward(
  h: RewardHost,
  pid: ParticipantId,
  actor: PublicParticipant,
  body: OpOf<'player.respond_reward'>,
  done: Done,
): OpResult {
  const reward = h.state().rewards[body.rewardId];
  if (!reward) return done('rejected', 'unknown-reward');
  if (reward.targetId !== pid) return done('forbidden', 'not-your-reward');
  if (reward.status !== 'PENDING') return done('rejected', 'already-resolved');
  if (body.decision !== 'accept' && body.decision !== 'reject' && body.decision !== 'modify') return done('rejected', 'malformed');
  if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 2000)) return done('rejected', 'malformed');
  const audienceScope = { scope: 'participants' as const, participantIds: [reward.targetId], refId: reward.id };

  if (body.decision === 'reject') {
    h.commit({ t: 'reward_resolved', rewardId: reward.id, status: 'REJECTED', playerNote: body.note ?? null }, pid, {
      kind: 'reward',
      text: `${actor.nickname} declined the reward "${reward.label}"`,
      ...audienceScope,
    });
    return done('applied');
  }

  if (body.decision === 'modify' && !str(body.note)) return done('rejected', 'malformed');
  const status: RewardStatus = body.decision === 'modify' ? 'MODIFIED' : 'ACCEPTED';
  const playerNote = body.decision === 'modify' ? body.note! : (body.note ?? null);
  h.commit({ t: 'reward_resolved', rewardId: reward.id, status, playerNote }, pid, {
    kind: 'reward',
    text: `${actor.nickname} accepted the reward "${reward.label}"${status === 'MODIFIED' ? ' (with their own note)' : ''}`,
    ...audienceScope,
  });

  supersedePriorTier(h, reward, pid, audienceScope);
  return done('applied');
}

/** Tiered rewards replace the previous tier in the same track (DM_SCREEN_SPEC.md item 13) — the
 *  OLD tier is kept, only marked SUPERSEDED, never deleted (see Reward's own doc comment for why
 *  "preserve spent uses" stays a DM-carried note rather than a tracked number). Shared by both
 *  the Player's own accept/modify and dm.grant_reward's auto-apply path (permanentRewardsAutomatic). */
function supersedePriorTier(
  h: RewardHost,
  reward: Reward,
  pid: ParticipantId,
  audienceScope: { scope: 'participants'; participantIds: ParticipantId[]; refId: string },
): void {
  if (reward.kind !== 'reward_tier' || !reward.tierTrack) return;
  const prior = Object.values(h.state().rewards).find(
    r =>
      r.id !== reward.id &&
      r.targetId === reward.targetId &&
      r.kind === 'reward_tier' &&
      r.tierTrack === reward.tierTrack &&
      (r.status === 'ACCEPTED' || r.status === 'MODIFIED'),
  );
  if (prior) {
    h.commit({ t: 'reward_superseded', rewardId: prior.id, supersededBy: reward.id }, pid, {
      kind: 'reward',
      text: `"${reward.label}" supersedes the previous ${reward.tierTrack} tier`,
      ...audienceScope,
    });
  }
}
