// Room ops: the Host assigns roles and ends the session, and the DM adds to the session log.
import { Capability, OpResult, ParticipantId, PublicParticipant, SessionLogEntry } from '../types';
import { sanitizeRequested } from '../roles';
import { logText, sessionLogKind, str } from '../hostValidation';
import { Done, OpHost, OpOf } from './opHost';

export type RoomHost = Pick<OpHost, 'state' | 'commit' | 'now' | 'sendSnapshot'>;

export type RoomOp = OpOf<'dm.add_session_log' | 'host.assign_capabilities' | 'host.end_session'>;

export function roomOp(h: RoomHost, pid: ParticipantId, body: RoomOp, done: Done): OpResult {
  switch (body.kind) {
    case 'dm.add_session_log': {
      if (!str(body.entryId) || !sessionLogKind(body.logKind) || !logText(body.text)) return done('rejected', 'malformed');
      if (h.state().sessionLog.some(e => e.id === body.entryId)) return done('rejected', 'entry-exists');
      const entry: SessionLogEntry = {
        id: body.entryId,
        kind: body.logKind,
        text: body.text,
        actorId: pid,
        at: h.now(),
        createdAtRevision: h.state().revision + 1,
      };
      // No audit scope entitles a Host-only viewer to this ('session_log' isn't in HOST_AUDIT_
      // KINDS) — matches sessionLog itself being withheld from that level in state.ts.
      h.commit({ t: 'session_log_added', entry }, pid, { kind: 'session_log', text: `Session log: ${entry.text}`, scope: 'all' });
      return done('applied');
    }

    case 'host.assign_capabilities': {
      const target = h.state().participants[body.participantId];
      if (!target) return done('rejected', 'unknown-participant');
      const wanted = sanitizeRequested(body.capabilities);
      const roles: Capability[] = [...(target.capabilities.includes('host') ? ['host' as Capability] : []), ...wanted];
      // the co-host stays as it was: the room's rule gives and takes it (the desktop's CONTRACTS.md, "The co-host")
      const caps: Capability[] = [...roles, ...(target.capabilities.includes('cohost') ? ['cohost' as Capability] : [])];
      const next: PublicParticipant = { ...target, capabilities: caps };
      delete next.requestedDm;
      h.commit({ t: 'participant_upsert', participant: next }, pid, {
        kind: 'roles',
        text: `${target.nickname} is now ${roles.join(' + ') || 'observer'}`,
        scope: 'all',
      });
      h.sendSnapshot(target.id); // their view level may have changed
      return done('applied');
    }

    case 'host.end_session': {
      h.commit({ t: 'session_ended' }, pid, { kind: 'session', text: 'Session ended', scope: 'all' });
      return done('applied');
    }
  }
}
