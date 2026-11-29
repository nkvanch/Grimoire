// src/content/items/baseWeapons.ts
// The books' base weapons, by lowercase name: martial or simple, ranged or melee. Read by the item classifier (itemBrowse.ts) and by the
// vocabulary (content/vocabulary.ts, decision 5), which itemBrowse also reads: a file of its own keeps the two from importing each other.
export type WeaponClass = { martial: boolean; ranged: boolean };
export const BASE_WEAPONS: Record<string, WeaponClass> = {
  club: { martial: false, ranged: false },
  dagger: { martial: false, ranged: false },
  greatclub: { martial: false, ranged: false },
  handaxe: { martial: false, ranged: false },
  javelin: { martial: false, ranged: false },
  'light hammer': { martial: false, ranged: false },
  mace: { martial: false, ranged: false },
  quarterstaff: { martial: false, ranged: false },
  sickle: { martial: false, ranged: false },
  spear: { martial: false, ranged: false },
  yklwa: { martial: false, ranged: false },
  'light crossbow': { martial: false, ranged: true },
  dart: { martial: false, ranged: true },
  shortbow: { martial: false, ranged: true },
  sling: { martial: false, ranged: true },
  battleaxe: { martial: true, ranged: false },
  flail: { martial: true, ranged: false },
  glaive: { martial: true, ranged: false },
  greataxe: { martial: true, ranged: false },
  greatsword: { martial: true, ranged: false },
  halberd: { martial: true, ranged: false },
  lance: { martial: true, ranged: false },
  longsword: { martial: true, ranged: false },
  maul: { martial: true, ranged: false },
  morningstar: { martial: true, ranged: false },
  pike: { martial: true, ranged: false },
  rapier: { martial: true, ranged: false },
  scimitar: { martial: true, ranged: false },
  shortsword: { martial: true, ranged: false },
  trident: { martial: true, ranged: false },
  'war pick': { martial: true, ranged: false },
  warhammer: { martial: true, ranged: false },
  whip: { martial: true, ranged: false },
  blowgun: { martial: true, ranged: true },
  'hand crossbow': { martial: true, ranged: true },
  'heavy crossbow': { martial: true, ranged: true },
  longbow: { martial: true, ranged: true },
  net: { martial: true, ranged: true },
};

/** The books' weapon types (the vocabulary's books' part: content/vocabulary.ts), as the desktop declares them: id, name, martial, ranged. */
export const BOOK_WEAPON_TYPES: { id: string; name: string; martial: boolean; ranged: boolean }[] = Object.entries(BASE_WEAPONS).map(
  ([name, c]) => ({
    id: name.replace(/\s+/g, '_'),
    name: name.replace(/\b\w/g, ch => ch.toUpperCase()),
    ...c,
  }),
);
