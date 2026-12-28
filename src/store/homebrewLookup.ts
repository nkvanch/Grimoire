// src/store/homebrewLookup.ts
// HOMEBREW-PACKAGE-1: a plain {type,id} -> item lookup built from the
// homebrew store's own arrays — the one shared shape the package export
// (dependency closure) and import (conflict detection) flows both need,
// so neither the Homebrew screen nor the import screen reimplements its
// own per-type switch. Store-layer (not engine/) since it's built directly
// from HomebrewStore's field shape.
import { ContentCacheType, HomebrewContent, HomebrewArrays } from '../engine/contentRecords';
import { DependencyRef } from '../engine/contentDependencies';

export type { HomebrewArrays } from '../engine/contentRecords';

export const TYPE_TO_KEY: Record<ContentCacheType, keyof HomebrewArrays> = {
  race: 'races', subrace: 'subraces', class: 'classes', subclass: 'subclasses',
  spell: 'spells', background: 'backgrounds', feature: 'features', item: 'items',
  feat: 'feats', monster: 'monsters', condition: 'conditions', spellList: 'spellLists',
};

/** {type,id} -> the actual local item, or undefined if none exists with that id. */
export function makeHomebrewLookup(hb: HomebrewArrays): (ref: DependencyRef) => HomebrewContent | undefined {
  const byId = new Map<ContentCacheType, Map<string, HomebrewContent>>(); // a type is read once, when it is first asked for
  return ({ type, id }) => {
    let records = byId.get(type);
    if (!records) byId.set(type, records = new Map(hb[TYPE_TO_KEY[type]].map(r => [r.id, r])));
    return records.get(id);
  };
}

/** {type,id} -> the local item's NAME only (detectConflicts' shape), or
 *  undefined if none exists with that id. */
export function makeHomebrewNameLookup(hb: HomebrewArrays): (type: ContentCacheType, id: string) => string | undefined {
  return (type, id) => hb[TYPE_TO_KEY[type]].find(i => i.id === id)?.name;
}

export function homebrewArrayFor(hb: HomebrewArrays, type: ContentCacheType): HomebrewContent[] {
  return hb[TYPE_TO_KEY[type]];
}
