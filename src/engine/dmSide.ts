// src/engine/dmSide.ts
// A game's DM side declared as data (decision 6 of 2026-11-25; the desktop's plan docs/superpowers/plans/2026-11-09-dm-identity-cohost.md,
// Task 6): for each kind of thing at the table, the fields players see hidden, shown or as a band ("bloodied" rather than hit points);
// a stand-in's fields; what session prep holds; the fight's initiative die and the field that adds to it. It lives in a person's own
// game, a record of type "ruleset" (the desktop's RulesetDeclaration). Checked whole: a malformed one is refused with its reason, never
// half used. The shape was sent to the desktop on 2026-11-25 (log step 92), which builds the same contract.
import { RULESETS } from '../content/rulesets';

export type VisibilityLevel = 'hidden' | 'shown' | 'band';
export type FieldVisibility = { field: string; level: VisibilityLevel; band?: number };
export type StandInField = { id: string; label?: string; kind: 'number' | 'text'; constraints?: { default?: unknown } };
export type DmSide = {
  /** A kind of thing ("combatant", "reward", "roll", or a category type) to its fields' visibility. */
  hidden: Record<string, FieldVisibility[]>;
  standIn: StandInField[];
  prepParts: string[];
  initiativeDie: string;
  initiativeField: string;
  payloadFormat: number;
};

export const RULESET_RECORD_TYPE = 'ruleset';
export const PREP_PARTS = ['preparedFights', 'quests', 'sessionLog', 'notes', 'liveFight'] as const;
export const PAYLOAD_FORMAT = 1;
/** The kinds of thing `hidden` can name, besides "category:<type>". */
export const HIDDEN_KINDS = ['combatant', 'reward', 'roll'] as const;
const LEVELS: readonly string[] = ['hidden', 'shown', 'band'];

/** What the builder starts from: a d20 game's stand-in, hit points as a band at half, armor class and initiative bonus hidden. */
export function d20Template(): DmSide {
  return {
    hidden: {
      combatant: [
        { field: 'hp', level: 'band', band: 0.5 },
        { field: 'ac', level: 'hidden' },
        { field: 'initBonus', level: 'hidden' },
      ],
    },
    standIn: [
      { id: 'name', label: 'Name', kind: 'text', constraints: { default: '' } },
      { id: 'level', label: 'Level', kind: 'number', constraints: { default: 1 } },
      { id: 'hp', label: 'Hit points', kind: 'number', constraints: { default: 10 } },
      { id: 'ac', label: 'Armor class', kind: 'number', constraints: { default: 10 } },
      { id: 'initBonus', label: 'Initiative bonus', kind: 'number', constraints: { default: 0 } },
    ],
    prepParts: [...PREP_PARTS],
    initiativeDie: 'd20',
    initiativeField: 'initBonus',
    payloadFormat: PAYLOAD_FORMAT,
  };
}

/** The member a band compares to: "hp" is measured against "maxHp". */
export const maxFieldOf = (field: string): string => `max${field.charAt(0).toUpperCase()}${field.slice(1)}`;

/** The desktop's rule (EncounterBridge hpStateOf): at or below 0 down, at or below floor(max x band) bloodied, else healthy. */
function bandWord(value: number, max: number, band: number): string {
  if (value <= 0) return 'down';
  return value <= Math.floor(max * band + 1e-9) ? 'bloodied' : 'healthy';
}

/** A thing as a player sees it: the declared hidden fields removed, the banded ones replaced by a word (their maximum removed too).
 *  A band with no usable maximum removes the field rather than guess. Fields and kinds not declared are shown as they are. */
export function playersView(thing: Readonly<Record<string, unknown>>, kind: string, side: DmSide): Record<string, unknown> {
  const out: Record<string, unknown> = { ...thing };
  for (const v of side.hidden[kind] ?? []) {
    if (v.level === 'shown') continue;
    if (v.level === 'hidden') {
      delete out[v.field];
      continue;
    }
    const value = thing[v.field];
    const max = thing[maxFieldOf(v.field)];
    delete out[maxFieldOf(v.field)];
    if (typeof value === 'number' && typeof max === 'number' && max > 0) out[v.field] = bandWord(value, max, v.band ?? 0.5);
    else delete out[v.field];
  }
  return out;
}

/** An example stand-in for the "What players see" preview: each field's default (an empty text "Example"), with a maximum for each
 *  banded field at its value, so the band reads as it starts. */
export function standInExample(side: DmSide): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of side.standIn) {
    const d = f.constraints?.default;
    out[f.id] = f.kind === 'number' ? (typeof d === 'number' ? d : 0) : typeof d === 'string' && d !== '' ? d : 'Example';
  }
  for (const v of side.hidden.combatant ?? [])
    if (v.level === 'band' && typeof out[v.field] === 'number') out[maxFieldOf(v.field)] = out[v.field];
  return out;
}

type Problem = { message: string; path: string };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function sideProblem(v: unknown, at: string): Problem | null {
  const fail = (message: string, path = at): Problem => ({ message, path });
  if (!isObject(v)) return fail('the DM side must be an object');
  if (v.hidden !== undefined) {
    if (!isObject(v.hidden)) return fail('hidden must be an object of lists', `${at}/hidden`);
    for (const [kind, list] of Object.entries(v.hidden)) {
      const where = `${at}/hidden/${kind}`;
      // a category is keyed as in prepParts (agreed with the desktop 2026-11-25)
      if (!(HIDDEN_KINDS as readonly string[]).includes(kind) && !/^category:.+/.test(kind))
        return fail(`the kind "${kind}" is not combatant, reward, roll or category:<type>`, where);
      if (!Array.isArray(list)) return fail('hidden must be an object of lists', where);
      const seen = new Set<string>();
      for (const [i, e] of list.entries()) {
        if (!isObject(e) || typeof e.field !== 'string' || e.field === '') return fail('each entry needs a field', `${where}/${i}`);
        if (seen.has(e.field)) return fail(`the field "${e.field}" is listed twice`, `${where}/${i}`);
        seen.add(e.field);
        if (typeof e.level !== 'string' || !LEVELS.includes(e.level))
          return fail(`the level "${String(e.level)}" is not hidden, shown or band`, `${where}/${i}/level`);
        if (e.level === 'band' && e.band !== undefined && !(typeof e.band === 'number' && e.band > 0 && e.band < 1))
          return fail('a band must be a number above 0 and below 1', `${where}/${i}/band`);
      }
    }
  }
  const numberFields = new Set<string>();
  if (v.standIn !== undefined) {
    if (!Array.isArray(v.standIn)) return fail('the stand-in must be a list of fields', `${at}/standIn`);
    const seen = new Set<string>();
    for (const [i, f] of v.standIn.entries()) {
      const where = `${at}/standIn/${i}`;
      if (!isObject(f) || typeof f.id !== 'string' || f.id === '') return fail('a stand-in field needs an id', where);
      if (seen.has(f.id)) return fail(`the stand-in field "${f.id}" is listed twice`, where);
      seen.add(f.id);
      if (f.kind !== 'number' && f.kind !== 'text') return fail('a stand-in field is a number or text', `${where}/kind`);
      const d = isObject(f.constraints) ? f.constraints.default : undefined;
      if (d !== undefined && typeof d !== (f.kind === 'number' ? 'number' : 'string'))
        return fail(`the default of "${f.id}" must be ${f.kind === 'number' ? 'a number' : 'text'}`, `${where}/constraints/default`);
      if (f.kind === 'number') numberFields.add(f.id);
    }
  }
  if (v.prepParts !== undefined) {
    if (!Array.isArray(v.prepParts)) return fail('the prep parts must be a list', `${at}/prepParts`);
    for (const [i, p] of v.prepParts.entries()) {
      const known = typeof p === 'string' && ((PREP_PARTS as readonly string[]).includes(p) || /^category:.+/.test(p));
      if (!known) return fail(`the prep part "${String(p)}" is not one the app knows`, `${at}/prepParts/${i}`);
    }
  }
  if (v.initiativeDie !== undefined) {
    const m = typeof v.initiativeDie === 'string' ? /^d(\d{1,3})$/.exec(v.initiativeDie) : null;
    if (!m || Number(m[1]) < 2 || Number(m[1]) > 100) return fail('the initiative die must be d2 to d100', `${at}/initiativeDie`);
  }
  if (
    v.initiativeField !== undefined &&
    numberFields.size > 0 &&
    !(typeof v.initiativeField === 'string' && numberFields.has(v.initiativeField))
  )
    return fail(`the initiative field "${String(v.initiativeField)}" is not a number field of the stand-in`, `${at}/initiativeField`);
  if (v.payloadFormat !== undefined && v.payloadFormat !== PAYLOAD_FORMAT)
    return fail(`payload format ${String(v.payloadFormat)} is not one this app reads`, `${at}/payloadFormat`);
  return null;
}

/** Why a DM side cannot be used ("<why> (<path>)"), or null. */
export function dmSideProblem(v: unknown): string | null {
  const p = sideProblem(v, '/dmSide');
  return p && `${p.message} (${p.path})`;
}

/** Why a ruleset record cannot be used, in the desktop's words (RulesetDeclaration::fromJson and appGenericChecks), or null. */
export function rulesetProblem(record: unknown): string | null {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const id = isObject(record) ? text(record.id) : '';
  const say = (p: Problem) => `ruleset "${id}": ${p.message}${p.path ? ` (${p.path})` : ''}.`;
  if (!isObject(record)) return say({ message: 'a ruleset declaration must be an object', path: '' });
  if (!id) return say({ message: 'a ruleset needs an id', path: '/id' });
  if (!text(record.label)) return say({ message: `ruleset "${id}" needs a label`, path: '/label' });
  if (!text(record.gameId)) return say({ message: `ruleset "${id}" needs the game it belongs to`, path: '/gameId' });
  if (record.dmSide === undefined) return null;
  const p = sideProblem(record.dmSide, '/dmSide');
  return p && say(p);
}

/** A ruleset record's DM side, a part left out taking the desktop struct's default; none when it declares none or cannot be used. */
export function dmSideOf(record: Readonly<Record<string, unknown>>): DmSide | null {
  if (record.dmSide === undefined || sideProblem(record.dmSide, '/dmSide')) return null;
  const empty: DmSide = {
    hidden: {},
    standIn: [],
    prepParts: [],
    initiativeDie: 'd20',
    initiativeField: 'initBonus',
    payloadFormat: PAYLOAD_FORMAT,
  };
  return { ...empty, ...(record.dmSide as Partial<DmSide>) };
}

/** The rulesets both apps ship a DM side for: D&D 5e's is the d20 template exactly (the desktop's CONTRACTS.md, decision 3, point 7). */
const BUILT_IN_DM_SIDE: readonly string[] = ['dnd5e-2014', 'dnd5e-2024'];

/**
 * A ruleset's DM side as a session prep needs it: a built-in D&D 5e edition's (the d20 template), a person's own game's (its "ruleset"
 * record's dmSide), or null when it declares none; undefined when this app does not have the ruleset at all.
 */
export function dmSideForRuleset(
  rulesetId: string,
  generic: readonly { type: string; id: string; record: Record<string, unknown> }[],
): { label: string; side: DmSide | null } | undefined {
  const own = generic.find(d => d.type === RULESET_RECORD_TYPE && d.record.id === rulesetId);
  if (own)
    return { label: typeof own.record.label === 'string' && own.record.label ? own.record.label : rulesetId, side: dmSideOf(own.record) };
  const built = RULESETS[rulesetId];
  if (!built) return undefined;
  return { label: built.name, side: BUILT_IN_DM_SIDE.includes(rulesetId) ? d20Template() : null };
}
