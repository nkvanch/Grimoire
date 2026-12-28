// What the readers of other tools' files share: a stat block in words, and careful looks into data that can hold anything.
export type Json = Record<string, unknown>;
export type Entry = { name: string; text: string };
/** A stat block in words, ready to be printed. */
export type Block = {
  name: string;
  head: string;
  ac: string;
  hp: string;
  speed: string;
  scores: number[];
  lines: [label: string, value: string][];
  cr: string;
  sections: [heading: string, entries: Entry[]][];
};

export const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
export const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
export const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, key) => (isObject(o) ? o[key] : undefined), v);
export const textOf = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
export const signed = (n: number): string => (n < 0 ? String(n) : `+${n}`);

export const ABILITY_NAMES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

export const rating = (cr: number): string => ({ '0.125': '1/8', '0.25': '1/4', '0.5': '1/2' })[String(cr)] ?? String(cr);

const MOVES = ['walk', 'burrow', 'climb', 'fly', 'swim'];
export function speedOf(v: unknown): string {
  if (!isObject(v)) return Array.isArray(v) ? v.map(textOf).join(', ') : typeof v === 'number' ? `${v} ft.` : textOf(v);
  return MOVES.filter(m => m === 'walk' || v[m])
    .map(m => {
      const far = isObject(v[m]) ? at(v[m], 'number') : v[m];
      const feet = `${parseInt(textOf(far), 10) || 0} ft.`;
      const hover = m === 'fly' && (v.hover === true || v.canHover === true) ? ' (hover)' : '';
      return `${m === 'walk' ? '' : `${m} `}${feet}${hover}`;
    })
    .join(', ');
}
