// What SessionHost hands the op handlers in this folder. Each handler file picks only the members it uses.
import { AuditEntry, LiveEvent, LiveEventBody, LiveState, OpBody, OpResult, ParticipantId } from '../types';

export type Audit = { kind: string; text: string; scope: AuditEntry['scope']; participantIds?: ParticipantId[]; refId?: string };

export type OpHost = {
  /** Read it again after every commit: a commit replaces the state. */
  state(): LiveState;
  /** Applies the event, sends it to every connected viewer and persists. */
  commit(body: LiveEventBody, actorId: ParticipantId | null, audit: Audit | null): LiveEvent;
  now(): number;
  sendSnapshot(pid: ParticipantId): void;
  /** Sends a fresh snapshot to every connected participant. */
  resyncAll(): void;
};

/** The op's result at the revision the state has when it is called. */
export type Done = (status: OpResult['status'], reason?: string) => OpResult;

export type OpOf<K extends OpBody['kind']> = Extract<OpBody, { kind: K }>;

export function nick(state: LiveState, id: ParticipantId): string {
  return state.participants[id]?.nickname ?? id;
}
