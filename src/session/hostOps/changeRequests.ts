// Change request ops: the DM asks for a change to a player's character, and that player accepts, modifies or rejects it.
import { ChangeRequest, CharacterChange, OpResult, ParticipantId, PublicParticipant } from '../types';
import { describeChanges, validChanges } from '../roles';
import { int, str } from '../hostValidation';
import { Done, OpHost, OpOf } from './opHost';

export type ChangeRequestHost = Pick<OpHost, 'state' | 'commit'>;

export type ChangeRequestOp = OpOf<'dm.request_change' | 'dm.cancel_request' | 'player.respond'>;

export function changeRequestOp(
  h: ChangeRequestHost,
  pid: ParticipantId,
  actor: PublicParticipant,
  body: ChangeRequestOp,
  done: Done,
): OpResult {
  switch (body.kind) {
    case 'dm.request_change':
      return requestChange(h, pid, body, done);

    case 'dm.cancel_request': {
      const r = h.state().requests[body.requestId];
      if (!r) return done('rejected', 'unknown-request');
      if (r.status !== 'PENDING') return done('rejected', 'already-resolved');
      h.commit(
        { t: 'request_resolved', requestId: r.id, status: 'CANCELLED', finalApplied: null, playerModified: null, acknowledgedStale: false },
        pid,
        { kind: 'request', text: `DM cancelled request "${r.label}"`, scope: 'participants', participantIds: [r.targetId], refId: r.id },
      );
      return done('applied');
    }

    case 'player.respond':
      return respond(h, pid, actor, body, done);
  }
}

function requestChange(h: ChangeRequestHost, pid: ParticipantId, body: OpOf<'dm.request_change'>, done: Done): OpResult {
  if (
    !str(body.requestId) ||
    !str(body.targetId) ||
    !int(body.baseRevision) ||
    body.baseRevision < 0 ||
    !str(body.label) ||
    !validChanges(body.changes)
  )
    return done('rejected', 'malformed');
  if (h.state().requests[body.requestId]) return done('rejected', 'request-exists');
  const target = h.state().participants[body.targetId];
  if (!target || !target.capabilities.includes('player')) return done('rejected', 'unknown-target');
  const request: ChangeRequest = {
    id: body.requestId,
    requesterId: pid,
    targetId: body.targetId,
    characterId: h.state().characters[body.targetId]?.characterId ?? target.characterId,
    label: body.label,
    baseRevision: body.baseRevision,
    original: JSON.parse(JSON.stringify(body.changes)) as CharacterChange[],
    status: 'PENDING',
    createdAtRevision: h.state().revision + 1,
    resolvedAtRevision: null,
    finalApplied: null,
    playerModified: null,
    acknowledgedStale: false,
    staleAgainst: null,
  };
  h.commit({ t: 'request_created', request }, pid, {
    kind: 'request',
    text: `DM requested "${request.label}": ${describeChanges(request.original)}`,
    scope: 'participants',
    participantIds: [target.id],
    refId: request.id,
  });
  return done('applied');
}

function respond(h: ChangeRequestHost, pid: ParticipantId, actor: PublicParticipant, body: OpOf<'player.respond'>, done: Done): OpResult {
  const req = h.state().requests[body.requestId];
  if (!req) return done('rejected', 'unknown-request');
  if (req.targetId !== pid) return done('forbidden', 'not-your-request');
  if (req.status !== 'PENDING') return done('rejected', 'already-resolved');
  if (body.decision !== 'accept' && body.decision !== 'reject' && body.decision !== 'modify') return done('rejected', 'malformed');
  const audienceScope = { scope: 'participants' as const, participantIds: [req.targetId], refId: req.id };

  if (body.decision === 'reject') {
    h.commit(
      { t: 'request_resolved', requestId: req.id, status: 'REJECTED', finalApplied: null, playerModified: null, acknowledgedStale: false },
      pid,
      { kind: 'request', text: `${actor.nickname} rejected "${req.label}"`, ...audienceScope },
    );
    return done('applied');
  }

  if (!int(body.currentRevision)) return done('rejected', 'malformed');
  const isStale = body.currentRevision !== req.baseRevision;
  if (isStale && body.acknowledgeStale !== true) {
    if (req.staleAgainst !== body.currentRevision) {
      h.commit({ t: 'request_stale_flag', requestId: req.id, staleAgainst: body.currentRevision }, pid, {
        kind: 'request',
        text: `"${req.label}" is stale: character changed since it was requested`,
        ...audienceScope,
      });
    }
    return done('stale', 'character-changed');
  }

  if (body.decision === 'modify') {
    if (!validChanges(body.modified)) return done('rejected', 'malformed');
    const modified = JSON.parse(JSON.stringify(body.modified)) as CharacterChange[];
    h.commit(
      {
        t: 'request_resolved',
        requestId: req.id,
        status: 'MODIFIED',
        finalApplied: modified,
        playerModified: modified,
        acknowledgedStale: isStale,
      },
      pid,
      {
        kind: 'request',
        text: `DM requested ${describeChanges(req.original)}; ${actor.nickname} modified it to ${describeChanges(modified)} and accepted${isStale ? ' (acknowledged the character had changed)' : ''}`,
        ...audienceScope,
      },
    );
    return done('applied');
  }

  const finalApplied = JSON.parse(JSON.stringify(req.original)) as CharacterChange[];
  h.commit(
    { t: 'request_resolved', requestId: req.id, status: 'ACCEPTED', finalApplied, playerModified: null, acknowledgedStale: isStale },
    pid,
    {
      kind: 'request',
      text: `${actor.nickname} accepted "${req.label}": ${describeChanges(finalApplied)}${isStale ? ' (acknowledged the character had changed)' : ''}`,
      ...audienceScope,
    },
  );
  return done('applied');
}
