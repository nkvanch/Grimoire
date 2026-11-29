// The weapon types packs add (decision 5 of 2026-11-25), each with the pack item of the same id or name. The item gives the base-weapon
// it). A type with no such item is a name only and is offered in neither. Kept in step with the homebrew store, as the vocabulary is.
import type { Item } from '../../engine/types';
import type { VocabWeaponType } from '../vocabulary';
import { BOOK_WEAPON_TYPES } from './baseWeapons';

export type PackWeapon = { type: VocabWeaponType; item: Item };

let current: PackWeapon[] = [];

/** Each weapon type that is not the books' (a record with a books' id renames that weapon, it adds none), with its item. */
export function matchPackWeapons(types: readonly VocabWeaponType[], items: readonly Item[]): PackWeapon[] {
  const books = new Set(BOOK_WEAPON_TYPES.map(w => w.id));
  const key = (s: string) => s.trim().toLowerCase();
  return types
    .filter(t => !books.has(t.id))
    .flatMap(type => {
      const item = items.find(i => i.id === type.id) ?? items.find(i => key(i.name) === key(type.name));
      return item ? [{ type, item }] : [];
    });
}

export function registerPackWeapons(types: readonly VocabWeaponType[], items: readonly Item[]): void {
  current = matchPackWeapons(types, items);
}

export const packWeapons = (): readonly PackWeapon[] => current;
