// Effect ops: applying an effect, its duration ticking down and ending, who sees it, and adding a target.
import { EffectApplication, EffectDefinition, OpResult, ParticipantId } from '../types';
import { int, isObj, optStr, str, STATS } from '../hostValidation';
import { Done, nick, OpHost, OpOf } from './opHost';

export type EffectsHost = Pick<OpHost, 'state' | 'commit' | 'resyncAll' | 'sendSnapshot'>;

export type EffectOp = OpOf<
  'dm.apply_effect' | 'dm.mark_due' | 'dm.tick_rounds' | 'dm.end_effect' | 'dm.convert_effect_visibility' | 'dm.add_effect_target'
>;

export function effectOp(h: EffectsHost, pid: ParticipantId, body: EffectOp, done: Done): OpResult {
  switch (body.kind) {
    case 'dm.apply_effect':
      return applyEffect(h, pid, body, done);

    case 'dm.mark_due': {
      const hit = findApp(h, body.applicationId);
      if (!hit || hit.app.state !== 'ACTIVE') return done('rejected', 'not-active');
      h.commit(
        { t: 'applications_due', applicationIds: [hit.app.id] },
        pid,
        effectAudit(h, hit.def, [hit.app.targetId], 'is due to end', 'effect_due'),
      );
      return done('applied');
    }

    case 'dm.tick_rounds': {
      if (!int(body.rounds) || body.rounds < 1 || body.rounds > 1000) return done('rejected', 'malformed');
      const ticked: { applicationId: string; remaining: number }[] = [];
      const due: string[] = [];
      for (const eff of Object.values(h.state().effects)) {
        for (const app of Object.values(eff.applications)) {
          if (app.state !== 'ACTIVE' || app.remaining === null) continue;
          const remaining = Math.max(0, app.remaining - body.rounds);
          ticked.push({ applicationId: app.id, remaining });
          if (remaining === 0) due.push(app.id);
        }
      }
      if (ticked.length === 0) return done('rejected', 'nothing-to-tick');
      h.commit({ t: 'applications_due', applicationIds: due, ticked }, pid, {
        kind: 'effect_tick',
        text: `${body.rounds} round(s) passed; ${due.length} effect(s) due to end`,
        scope: 'dm',
      });
      return done('applied');
    }

    case 'dm.end_effect': {
      const eff = h.state().effects[body.effectId];
      if (!eff) return done('rejected', 'unknown-effect');
      let ids: string[];
      if (body.applicationId !== undefined) {
        const app = eff.applications[body.applicationId];
        if (!app) return done('rejected', 'unknown-application');
        if (app.state === 'ENDED') return done('rejected', 'already-ended');
        ids = [app.id];
      } else {
        ids = Object.values(eff.applications)
          .filter(a => a.state !== 'ENDED')
          .map(a => a.id);
        if (ids.length === 0) return done('rejected', 'already-ended');
      }
      const targets = ids.map(id => eff.applications[id].targetId);
      h.commit(
        { t: 'applications_ended', applicationIds: ids },
        pid,
        effectAudit(
          h,
          eff.definition,
          targets,
          ids.length === Object.keys(eff.applications).length ? 'ended for everyone' : 'ended',
          'effect_end',
        ),
      );
      return done('applied');
    }

    case 'dm.convert_effect_visibility': {
      const eff = h.state().effects[body.effectId];
      if (!eff) return done('rejected', 'unknown-effect');
      if (body.visibility !== 'public' && body.visibility !== 'target' && body.visibility !== 'secret')
        return done('rejected', 'bad-visibility');
      const id = body.identity;
      if (!isObj(id) || !optStr(id.name) || !optStr(id.description) || !optStr(id.source)) return done('rejected', 'malformed');
      if (body.visibility === 'secret' && (id.name !== null || id.description !== null || id.source !== null)) {
        return done('rejected', 'secret-metadata-not-allowed');
      }
      if (body.visibility !== 'secret' && id.name === null) return done('rejected', 'malformed');
      h.commit(
        {
          t: 'effect_visibility_converted',
          effectId: eff.definition.id,
          visibility: body.visibility,
          name: id.name,
          description: id.description,
          source: id.source,
        },
        pid,
        {
          kind: 'effect_convert',
          text: `${id.name ?? eff.definition.id} is now ${body.visibility}`,
          scope: 'dm',
          refId: eff.definition.id,
        },
      );
      // Converting visibility can change WHO is entitled to see this effect at all (e.g. public
      // -> secret means non-targets must stop seeing it entirely; secret -> public means
      // everyone should start seeing identity they never had) — a narrow event can't express
      // that for a replica that has nothing, or too much, already. Full resync for everyone,
      // same fix as dm.set_combatant_visibility in encounter.ts.
      h.resyncAll();
      return done('applied');
    }

    case 'dm.add_effect_target': {
      const eff = h.state().effects[body.effectId];
      if (!eff) return done('rejected', 'unknown-effect');
      const target = h.state().participants[body.targetId];
      if (!target || !target.capabilities.includes('player')) return done('rejected', 'unknown-target');
      const already = Object.values(eff.applications).some(a => a.targetId === body.targetId && a.state !== 'ENDED');
      if (already) return done('rejected', 'already-targeted');
      const def = eff.definition;
      const application: EffectApplication = {
        id: `${def.id}:${body.targetId}`,
        effectId: def.id,
        targetId: body.targetId,
        state: 'ACTIVE',
        remaining: def.duration.unit === 'rounds' ? def.duration.remaining : null,
        appliedAtRevision: h.state().revision + 1,
        endedAtRevision: null,
      };
      h.commit(
        { t: 'effect_target_added', effectId: def.id, application },
        pid,
        effectAudit(h, def, [body.targetId], 'added as a target of', 'effect_apply'),
      );
      // The added target may never have seen this effect before (e.g. a 'target'-visibility
      // effect they weren't originally part of) — their replica would have nothing to attach
      // the new application to from the narrow event alone. A full resync is cheap and correct
      // regardless; same lesson as Monster Visibility's dm.set_combatant_visibility.
      h.sendSnapshot(body.targetId);
      return done('applied');
    }
  }
}

function findApp(h: EffectsHost, applicationId: string): { def: EffectDefinition; app: EffectApplication } | null {
  for (const eff of Object.values(h.state().effects)) {
    const app = eff.applications[applicationId];
    if (app) return { def: eff.definition, app };
  }
  return null;
}

function effectAudit(h: EffectsHost, def: EffectDefinition, targets: ParticipantId[], verb: string, kind: string) {
  const names = targets.map(t => nick(h.state(), t)).join(', ');
  if (def.visibility === 'secret') {
    return { kind, text: `Secret effect ${def.id} ${verb} (${names})`, scope: 'dm' as const, refId: def.id };
  }
  const label = def.name ?? def.id;
  if (def.visibility === 'target') {
    return { kind, text: `${label} ${verb} (${names})`, scope: 'participants' as const, participantIds: targets, refId: def.id };
  }
  return { kind, text: `${label} ${verb} (${names})`, scope: 'all' as const, refId: def.id };
}

function applyEffect(h: EffectsHost, pid: ParticipantId, body: OpOf<'dm.apply_effect'>, done: Done): OpResult {
  const e = body.effect;
  if (!isObj(e) || !str(e.id) || !Array.isArray(body.targets) || body.targets.length === 0) return done('rejected', 'malformed');
  if (h.state().effects[e.id]) return done('rejected', 'effect-exists');
  if (e.visibility !== 'public' && e.visibility !== 'target' && e.visibility !== 'secret') return done('rejected', 'bad-visibility');
  if (!optStr(e.name) || !optStr(e.description) || !optStr(e.source)) return done('rejected', 'malformed');
  if (e.visibility === 'secret' && (e.name !== null || e.description !== null || e.source !== null)) {
    return done('rejected', 'secret-metadata-not-allowed');
  }
  if (!Array.isArray(e.components)) return done('rejected', 'malformed');
  for (const c of e.components) {
    if (!isObj(c) || !STATS.includes(String(c.stat)) || c.operation !== 'add' || typeof c.value !== 'number' || !Number.isFinite(c.value))
      return done('rejected', 'bad-component');
  }
  const d = e.duration;
  if (!isObj(d) || (d.unit !== 'manual' && d.unit !== 'rounds')) return done('rejected', 'bad-duration');
  if (d.unit === 'rounds' && (!int(d.total) || !int(d.remaining) || d.total < 1 || d.remaining < 0 || d.remaining > d.total)) {
    return done('rejected', 'bad-duration');
  }
  const targets = [...new Set(body.targets)];
  for (const t of targets) {
    const p = h.state().participants[t];
    if (!p || !p.capabilities.includes('player')) return done('rejected', 'unknown-target');
  }
  const revision = h.state().revision + 1;
  const definition: EffectDefinition = {
    id: e.id,
    name: e.name,
    description: e.description,
    source: e.source,
    visibility: e.visibility,
    components: e.components.map(c => ({ stat: c.stat, operation: c.operation, value: c.value })),
    duration: d.unit === 'manual' ? { unit: 'manual' } : { unit: 'rounds', total: d.total, remaining: d.remaining },
  };
  const applications: EffectApplication[] = targets.map(t => ({
    id: `${definition.id}:${t}`,
    effectId: definition.id,
    targetId: t,
    state: 'ACTIVE',
    remaining: definition.duration.unit === 'rounds' ? definition.duration.remaining : null,
    appliedAtRevision: revision,
    endedAtRevision: null,
  }));
  h.commit({ t: 'effect_applied', definition, applications }, pid, effectAudit(h, definition, targets, 'applied', 'effect_apply'));
  return done('applied');
}
