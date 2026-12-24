// src/engine/sessionPrepParts.ts
// A session prep's parts in the shape both apps read (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device
// identity", point 3a): the desktop campaign file's members and units, times in SECONDS. The phone converts its own campaign (quests,
// session log, notes), prepared encounters and the fight under way to them, and back when a received prep becomes its own; a member
// either side does not know travels as it came. A phone prepared encounter also rides along whole, as `phoneEncounter`, so one that
// goes to the desktop and comes back, or to another phone, loses nothing.
import type { Campaign, Entity, PreparedCombatant, PreparedEncounter, Quest, SessionLogEntry } from './types';
import type { CombatState } from './combat';
import type { MonsterTemplate } from '../content/monsters/types';
import { resolveMonsterHp } from './monsterFactory';
import { modifier } from './abilityMath';

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
export const seconds = (ms: number): number => Math.floor(ms / 1000);
/** The object without the named members: what the other side keeps as it came. */
export const without = (o: Obj, names: readonly string[]): Obj => Object.fromEntries(Object.entries(o).filter(([k]) => !names.includes(k)));

export type PrepQuest = { id: string; title: string; status: string; notes: string; updatedAt: number } & Obj;
export type PrepLogEntry = { id: string; kind: string; text: string; at: number } & Obj;
export type PrepCombatant = {
  id: string;
  name: string;
  kind: string;
  refId: string;
  info: string;
  initiative: number;
  initBonus: number;
  hp: number;
  maxHp: number;
  tempHp: number;
  ac: number;
  hideHp: boolean;
  conditions: string[];
  passives: Obj;
  note: string;
} & Obj;
export type PrepFight = {
  name: string;
  round: number;
  activeId: string;
  nextNumber: number;
  combatants: PrepCombatant[];
  log: { round: number; text: string; hidden: boolean }[];
} & Obj;
export type PrepSavedFight = { id: string; name: string; combatants: number; round: number; savedAt: number; data: PrepFight } & Obj;

// ── out: the phone's own to the shared shape ─────────────────────────────────

export const questsOut = (quests: readonly Quest[]): PrepQuest[] =>
  quests.map(q => {
    const o = q as unknown as Obj;
    return {
      ...without(o, ['name', 'description']),
      id: q.id,
      title: q.name,
      status: q.status,
      notes: q.description ?? '',
      updatedAt: num(o.updatedAt),
    };
  });

export const sessionLogOut = (log: readonly SessionLogEntry[]): PrepLogEntry[] =>
  log.map(e => {
    const o = e as unknown as Obj;
    return { ...without(o, ['summary', 'date']), id: e.id, kind: text(o.kind) || 'note', text: e.summary, at: seconds(e.date) };
  });

/** The monsters a prepared encounter starts with and brings in waves, each one a combatant with its numbers worked out from its monster. */
function preparedCombatants(enc: PreparedEncounter, monsterOf: (id: string) => MonsterTemplate | undefined): PrepCombatant[] {
  const out: PrepCombatant[] = [];
  for (const c of enc.combatants) {
    const m = monsterOf(c.monsterId);
    const count = Math.max(1, c.quantity);
    // a rolled hit point total is rolled when the fight starts: until then it is the average
    const hp = m ? resolveMonsterHp(m, c.hpMode === 'roll' ? 'average' : c.hpMode, c.manualHp) : num(c.manualHp);
    for (let i = 0; i < count; i++) {
      const name = c.displayName || m?.name || c.monsterId;
      out.push({
        id: count > 1 ? `${c.id}-${i + 1}` : c.id,
        name: count > 1 ? `${name} ${i + 1}` : name,
        kind: 'monster',
        refId: c.monsterId,
        info: '',
        initiative: num(c.initiativePreference),
        initBonus: m ? modifier(m.stats.dex) : 0,
        hp,
        maxHp: hp,
        tempHp: 0,
        ac: m?.ac.value ?? 10,
        hideHp: c.hidden === true,
        conditions: [...(c.startingConditionIds ?? [])],
        passives: {},
        note: c.notes ?? '',
      });
    }
  }
  return out;
}

export const preparedFightsOut = (
  encounters: readonly PreparedEncounter[],
  monsterOf: (id: string) => MonsterTemplate | undefined,
): PrepSavedFight[] =>
  encounters.map(enc => {
    const combatants = preparedCombatants(enc, monsterOf);
    return {
      id: enc.id,
      name: enc.name,
      combatants: combatants.length,
      round: 1,
      savedAt: seconds(enc.updatedAt),
      prepared: true,
      ...(enc.dmNotes ? { notes: enc.dmNotes } : {}),
      data: { name: enc.name, round: 1, activeId: '', nextNumber: combatants.length + 1, combatants, log: [] },
      phoneEncounter: enc,
    };
  });

/** The fight under way on this device's tracker, as the shared fight. */
export function liveFightOut(combat: CombatState, entities: readonly Entity[]): PrepFight {
  const byId = new Map(entities.map(e => [e.id, e]));
  const combatants = combat.order.map(o => {
    const e = byId.get(o.entityId);
    let meta: Obj = {};
    try {
      meta = e?.notes ? (JSON.parse(e.notes) as Obj) : {};
    } catch {
      /* free text notes: no prep metadata */
    }
    return {
      id: o.entityId,
      name: o.name,
      kind: o.isPlayer ? 'player' : 'monster',
      refId: o.isPlayer ? o.entityId : text(meta.monsterId),
      info: '',
      initiative: o.initiative,
      initBonus: o.tiebreak,
      hp: e?.resources.hp.current ?? 0,
      maxHp: e?.resources.hp.maximum ?? 0,
      tempHp: e?.resources.hp.temp ?? 0,
      ac: e?.derived.ac ?? 10,
      hideHp: meta.dmHidden === true,
      conditions: (e?.conditions ?? []).map(c => c.id),
      passives: {},
      note: text(meta.combatantNotes),
    };
  });
  return {
    name: 'Fight',
    round: Math.max(1, combat.round),
    activeId: combat.order[combat.turnIndex]?.entityId ?? '',
    nextNumber: combatants.length + 1,
    combatants,
    log: [],
  };
}

// ── in: a received prep becoming this device's own ───────────────────────────

export const questsIn = (quests: unknown): Quest[] =>
  (Array.isArray(quests) ? quests : []).filter(isObject).map(q => ({
    ...without(q, ['title', 'notes']),
    id: text(q.id),
    name: text(q.title),
    description: text(q.notes),
    status: text(q.status) as Quest['status'], // a status the phone does not use is shown as written
  }));

export const sessionLogIn = (log: unknown): SessionLogEntry[] =>
  (Array.isArray(log) ? log : []).filter(isObject).map(e => ({
    ...without(e, ['text', 'at']),
    id: text(e.id),
    summary: text(e.text),
    date: num(e.at) * 1000,
  }));

/** A shared saved fight as a phone prepared encounter: the phone's own whole when it rode along, else its monsters, one each. */
const HP_MODES: readonly string[] = ['average', 'max', 'roll', 'manual'];
const isList = (v: unknown, each: (x: unknown) => boolean): boolean => Array.isArray(v) && v.every(each);
/** A phone encounter that rode along, used only when it has the shape of one: it came from another device. */
function isPhoneEncounter(v: unknown): v is PreparedEncounter {
  return (
    isObject(v) &&
    typeof v.name === 'string' &&
    isList(v.tags, x => typeof x === 'string') &&
    ['draft', 'ready', 'completed', 'archived'].includes(text(v.status)) &&
    isList(v.groups, isObject) &&
    isList(v.waves, isObject) &&
    isList(v.environment, isObject) &&
    isList(v.rewards, isObject) &&
    typeof v.createdAt === 'number' &&
    typeof v.updatedAt === 'number' &&
    isList(
      v.combatants,
      c =>
        isObject(c) &&
        typeof c.id === 'string' &&
        typeof c.monsterId === 'string' &&
        typeof c.quantity === 'number' &&
        Number.isInteger(c.quantity) &&
        c.quantity >= 1 &&
        c.quantity <= 99 &&
        HP_MODES.includes(text(c.hpMode)),
    )
  );
}

export function preparedFightIn(f: Obj, campaignId: string | undefined): PreparedEncounter {
  if (isPhoneEncounter(f.phoneEncounter)) return { ...f.phoneEncounter, campaignId };
  const data = isObject(f.data) ? f.data : {};
  const combatants: PreparedCombatant[] = (Array.isArray(data.combatants) ? data.combatants : [])
    .filter(isObject)
    .filter(c => c.kind === 'monster' && text(c.refId))
    .map(c => ({
      id: text(c.id),
      monsterId: text(c.refId),
      displayName: text(c.name) || undefined,
      quantity: 1,
      hpMode: 'manual' as const,
      manualHp: num(c.maxHp),
      ...(text(c.note) ? { notes: text(c.note) } : {}),
      ...(c.hideHp === true ? { hidden: true } : {}),
    }));
  const at = num(f.savedAt) * 1000;
  return {
    id: text(f.id),
    campaignId,
    name: text(f.name) || 'Fight',
    ...(text(f.notes) ? { dmNotes: text(f.notes) } : {}),
    tags: [],
    status: 'ready',
    combatants,
    groups: [],
    waves: [],
    environment: [],
    rewards: [],
    createdAt: at,
    updatedAt: at,
  };
}

/** The campaign the parts build (a full prep's own copy, or a blocked one unlocked), keeping what the device already had. */
export function campaignFromParts(base: Campaign, payload: Obj): Campaign {
  return {
    ...base,
    ...(typeof payload.notes === 'string' ? { notes: payload.notes } : {}),
    ...(payload.quests !== undefined ? { quests: questsIn(payload.quests) } : {}),
    ...(payload.sessionLog !== undefined ? { sessionLog: sessionLogIn(payload.sessionLog) } : {}),
  };
}
