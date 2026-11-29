// Character ops: a player reports their own character's summary and sets its public persona.
import { OpResult, ParticipantId, PublicPersona, ReportedCharacter } from '../types';
import { int, isObj, str, validVitals } from '../hostValidation';
import { Done, OpHost, OpOf } from './opHost';

export type CharacterHost = Pick<OpHost, 'state' | 'commit'>;

export type CharacterOp = OpOf<'player.report_character' | 'player.set_persona'>;

export function characterOp(h: CharacterHost, pid: ParticipantId, body: CharacterOp, done: Done): OpResult {
  switch (body.kind) {
    case 'player.report_character': {
      if (!str(body.characterId) || !int(body.revision) || body.revision < 0 || !isObj(body.summary)) return done('rejected', 'malformed');
      const s = body.summary;
      if (!str(s.name) || typeof s.hp !== 'number' || typeof s.maxHp !== 'number' || typeof s.ac !== 'number')
        return done('rejected', 'malformed');
      if (body.vitals !== undefined && !validVitals(body.vitals)) return done('rejected', 'malformed');
      if (body.rulesetId !== undefined && (!str(body.rulesetId) || body.rulesetId.length > 64)) return done('rejected', 'malformed');
      if (body.notAllowed !== undefined && !validNotAllowed(body.notAllowed)) return done('rejected', 'malformed');
      const prev = h.state().characters[pid];
      if (prev && body.revision < prev.revision) return done('rejected', 'stale-report');
      if (
        prev &&
        prev.revision === body.revision &&
        prev.characterId === body.characterId &&
        JSON.stringify(prev.summary) === JSON.stringify(body.summary) &&
        JSON.stringify(prev.vitals) === JSON.stringify(body.vitals) &&
        prev.rulesetId === body.rulesetId &&
        JSON.stringify(prev.notAllowed) === JSON.stringify(body.notAllowed)
      )
        return done('applied', 'no-op');
      const character: ReportedCharacter = {
        participantId: pid,
        characterId: body.characterId,
        revision: body.revision,
        summary: { name: s.name, hp: s.hp, maxHp: s.maxHp, ac: s.ac },
        // Preserve an existing persona across an ordinary character report (HP changing, etc.)
        // — this op has nothing to do with Public Persona, so it must never silently clear one.
        ...(prev?.persona ? { persona: prev.persona } : {}),
        ...(body.vitals ? { vitals: body.vitals } : {}),
        ...(body.rulesetId ? { rulesetId: body.rulesetId } : {}),
        // only the three members of each row are kept: the room copies only what it knows
        ...(body.notAllowed?.length ? { notAllowed: body.notAllowed.map(({ type, id, name }) => ({ type, id, name })) } : {}),
      };
      h.commit({ t: 'character_reported', character }, pid, null);
      return done('applied');
    }

    case 'player.set_persona': {
      const prev = h.state().characters[pid];
      if (!prev) return done('rejected', 'no-character-reported');
      const p = body.persona;
      if (
        !isObj(p) ||
        typeof p.enabled !== 'boolean' ||
        !str(p.name) ||
        typeof p.hp !== 'number' ||
        typeof p.maxHp !== 'number' ||
        typeof p.ac !== 'number'
      ) {
        return done('rejected', 'malformed');
      }
      const persona: PublicPersona = { enabled: p.enabled, name: p.name, hp: p.hp, maxHp: p.maxHp, ac: p.ac };
      h.commit({ t: 'persona_set', participantId: pid, persona }, pid, null);
      return done('applied');
    }
  }
}

/** CONTRACTS.md: at most 64 rows of {type, id, name}, each a non-empty text of at most 200 characters. */
function validNotAllowed(v: unknown): boolean {
  const text = (t: unknown) => str(t) && t.length <= 200;
  return Array.isArray(v) && v.length <= 64 && v.every(r => isObj(r) && text(r.type) && text(r.id) && text(r.name));
}
