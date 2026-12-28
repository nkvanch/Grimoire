// ============================================================================
// FILE: src/content/monsters/srd.ts
// The official monsters: those of the SRD 5.1 (322) and of the SRD 5.2.1 (330), both generated from the documents' own text.
// ============================================================================
import { MONSTERS_2014 } from './monsters2014Data';
import { MONSTERS_2024 } from './monsters2024Data';
import type { MonsterTemplate } from './types';

export const FULL_MONSTER_LIBRARY: MonsterTemplate[] = [...MONSTERS_2014, ...MONSTERS_2024];

const SRD_ONLY = process.env.EXPO_PUBLIC_SRD_ONLY === 'true';

/** The monster list the app should use. Every record here is SRD, so the filter only protects one that is added later and is not. */
export const ALL_MONSTER_TEMPLATES: MonsterTemplate[] = SRD_ONLY ? FULL_MONSTER_LIBRARY.filter(m => m.srd === true) : FULL_MONSTER_LIBRARY;
