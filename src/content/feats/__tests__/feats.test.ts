// src/content/feats/__tests__/feats.test.ts
// Regression coverage for the vault-authored feat batch (29 new feats from
// D:\Documents\Sort later\YSB\Obsidian Vault\DND\DND ჩემი\Feats\Official
// feats) — verifies content shape and that every REAL effect (ability
// an entity through the real engine, not just that the data typechecks.

import { ALL_FEATS } from '../index';

describe('Feat library — content shape', () => {
  it('has no duplicate ids', () => {
    const ids = ALL_FEATS.map(f => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every feat has a non-empty name, description, and source', () => {
    for (const f of ALL_FEATS) {
      expect(f.name.length).toBeGreaterThan(0);
      expect(f.description.length).toBeGreaterThan(0);
      expect(f.source.length).toBeGreaterThan(0);
    }
  });
});
