// Monsters out of what a person brings (the text of a PDF or a web page, Markdown, another tool's file), as records of their own library; and a trait written or
// changed in the monster builder, read the same way, so an attack keeps rolling. The desktop app runs this file too
// (scripts/build-stat-block-reader.mjs), so it uses nothing newer than its JavaScript engine knows.
import { asRulesetId, type Feature } from '../../engine/types';
import { monstersOfJson } from './jsonMonsters';
import { findStatBlocks, printedLines, readStatBlock, slug } from './statBlock';
import { readAction } from './statBlockActions';
import type { MonsterTemplate } from './types';

export type ImportedMonster = { monster: MonsterTemplate; doubts: string[] };

/** The stat blocks of a text, or of a file of another tool (JSON), each with an id that is not taken and with what could not be read for certain. */
export function importMonsters(text: string, taken: readonly string[]): ImportedMonster[] {
  const ids = new Set(taken);
  const free = (base: string): string => {
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}_${n}`;
    ids.add(id);
    return id;
  };
  return (monstersOfJson(text) ?? [text]).flatMap(part => {
    if (typeof part !== 'string') return [{ monster: renamed(part, free(part.id)), doubts: [] }];
    return findStatBlocks(printedLines(part)).map(block => {
      const { monster, doubts, edition } = readStatBlock(block, free(slug(block.name) || 'monster'));
      const named = monster.name || 'Unnamed monster';
      return {
        monster: { ...monster, name: named, ...(edition === '5.5e' ? { rulesetId: asRulesetId('dnd5e-2024') } : {}) },
        doubts: monster.name ? doubts : ['The name could not be read.', ...doubts],
      };
    });
  });
}

/** A record under another id, with the ids of its traits that begin with it. */
function renamed(monster: MonsterTemplate, id: string): MonsterTemplate {
  if (id === monster.id) return monster;
  const text = JSON.stringify(monster).split(`"${monster.id}_`).join(`"${id}_`).split(`"refId":"${monster.id}"`).join(`"refId":"${id}"`);
  return { ...(JSON.parse(text) as MonsterTemplate), id };
}

const ACTS = /\b(?:Melee|Ranged)(?: or Ranged)? (?:Weapon |Spell )?Attack(?: Roll)?\b|\bDC \d+ [A-Z][a-z]+ sav|Saving Throw: DC \d+/;

/**
 * What the builder saves for a trait that is only a name and a text. One that came with the record keeps what it does; if its text is
 * another one now, an attack or a save is read from the new text. Null: a plain trait, for the builder's own compiler.
 */
export function traitFromText(
  trait: { name: string; description: string },
  original: Feature | null,
  newId: string,
  sourceId: string,
): Feature | null {
  const { name, description } = trait,
    acts = ACTS.test(description);
  if (!original) {
    if (!acts) return null;
    return {
      id: newId,
      name,
      description,
      source: { kind: 'campaign', refId: sourceId },
      level: null,
      effects: [],
      actions: [],
      choices: [],
      passive: false,
      ...readAction('action', description),
    };
  }
  const kept = { ...original, name, description };
  if (description === original.description || (!acts && !ACTS.test(original.description))) return kept;
  const read = readAction(original.activation?.actionType ?? 'action', description);
  return {
    ...kept,
    passive: false,
    activation: { ...read.activation, resourceCost: original.activation?.resourceCost ?? null },
    abilityEffects: read.abilityEffects,
  };
}
