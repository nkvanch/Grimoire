// Import Homebrew screen: a first-time import is an IMPORT (no "Updating installed pack" line, an "Import" button);
// an already-installed pack goes through the update prompt and then names the real installed pack.
// Regression for the creator stress test, where every first import read `Updating installed pack ""` + "Update".
const mockInstalled: { current: { id: string; name: string; importedAt: number; itemRefs: unknown[]; packageVersion?: string; author?: string }[] } = { current: [] };
const mockPick = jest.fn();
jest.mock('../db/packRegistryRepo', () => ({
  loadInstalledPacks: () => Promise.resolve(mockInstalled.current),
  recordInstalledPack: jest.fn(() => Promise.resolve()),
}));
jest.mock('../db/encounterRepo', () => ({ loadAllEncounters: () => Promise.resolve([]) }));
jest.mock('../io/packageIO', () => ({ pickAndValidatePackage: (...args: unknown[]) => mockPick(...args) }));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));
jest.mock('../content/officialRefs', () => ({ isOfficialRef: () => false }));
jest.mock('../utils/alert', () => ({ Alert: { alert: jest.fn() } }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import ImportPackageScreen from '../../app/homebrew/import-package';
import { buildUnderstudyPack, buildBreadthPack } from '../../demo/sample-packs/samplePacks';
import { sortGenericImport, type GenericDefinition } from '../engine/genericDefinitions';
import { flattenPackageContents } from '../engine/packageConflicts';
import { useHomebrewStore } from '../store/homebrewStore';
import { recordInstalledPack } from '../db/packRegistryRepo';

const texts = (r: TestRenderer.ReactTestRenderer): string[] => {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string') { out.push(n); return; }
    if (!n || typeof n !== 'object') return;
    ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(r.toJSON());
  return out;
};
const joined = (r: TestRenderer.ReactTestRenderer) => texts(r).join(' | ');

function pressText(r: TestRenderer.ReactTestRenderer, label: string) {
  const btn = r.root.findAll(n => typeof n.props.onPress === 'function' && n.findAll(c => c.children.includes(label)).length > 0)[0];
  if (!btn) throw new Error(`no pressable with text "${label}" in: ${joined(r)}`);
  return act(async () => { await btn.props.onPress(); });
}

async function openPreview(pack: ReturnType<typeof buildUnderstudyPack>, generic = sortGenericImport([], [])) {
  mockPick.mockResolvedValueOnce({
    pack, validation: { blocking: [], blockingIssues: [], issues: [] }, conflicts: [], identical: [], generic, suggestedName: pack.name ?? 'Pack',
  });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<ImportPackageScreen />); await Promise.resolve(); });
  await pressText(r, 'Choose Package File…');
  return r;
}

beforeEach(() => { mockInstalled.current = []; mockPick.mockReset(); });

describe('first import (nothing installed matches)', () => {
  it('reads as an import: no "Updating installed pack", and the button says Import', async () => {
    const r = await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_understudy' });
    const t = joined(r);
    expect(t).toContain('Understudy Test Pack');
    expect(t).not.toContain('Updating installed pack');
    expect(t).not.toContain('Update available');
    expect(texts(r)).not.toContain('Update');
    expect(texts(r)).toContain('Import All'); // 2 items (subclass + its condition dependency)
  });

  it('a multi-content pack still says Import All, never Update', async () => {
    const r = await openPreview({ ...buildBreadthPack(), packageId: 'pkg_breadth' });
    expect(texts(r)).toContain('Import All');
    expect(texts(r)).not.toContain('Update');
  });

  // A pack of 1,656 items put the Import button under 1,656 names (2026-12-26).
  it('names the first entries of a long pack, and the rest when asked', async () => {
    const feats = Array.from({ length: 100 }, (_, i) => ({ id: `feat_${i}`, name: `Feat number ${i}`, description: '', features: [] }));
    const r = await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_long', homebrew: { feats }, contents: feats.map(f => ({ type: 'feat', id: f.id, name: f.name, included: 'selected' })) } as never);
    expect(joined(r)).toContain('Feat number 0');
    expect(joined(r)).not.toContain('Feat number 99');
    await pressText(r, 'Show all 100');
    expect(joined(r)).toContain('Feat number 99');
  });

  it('passes the official-content check to the validator (so bundled Bard/Fighter are not reported missing)', async () => {
    await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_understudy' });
    const [, , isOfficial] = mockPick.mock.calls[0];
    expect(typeof isOfficial).toBe('function');
  });
});

describe('the same pack is already installed', () => {
  it('asks update-or-copy first, naming the real installed pack', async () => {
    mockInstalled.current = [{ id: 'pkg_understudy', name: 'Understudy Test Pack', importedAt: 1, itemRefs: [], packageVersion: '0.9' }];
    const r = await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_understudy' });
    const t = joined(r);
    expect(t).toContain('Update available');
    expect(texts(r).join('')).toContain('"Understudy Test Pack" is already installed');
    expect(t).toContain('Update Pack');
    expect(t).toContain('Install As Separate Copy');
  });

  it('after choosing Update Pack: shows the real installed name and an Update button', async () => {
    mockInstalled.current = [{ id: 'pkg_understudy', name: 'Understudy Test Pack', importedAt: 1, itemRefs: [] }];
    const r = await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_understudy' });
    await pressText(r, 'Update Pack');
    expect(joined(r)).toContain('Updating installed pack "Understudy Test Pack"');
    expect(texts(r)).toContain('Update');
  });

  it('an update whose file has an empty contents list deletes nothing it has just saved (audit 2026-12-08, 14)', async () => {
    const pack = { ...buildUnderstudyPack(), packageId: 'pkg_understudy', contents: [] };
    const itemRefs = flattenPackageContents(pack.homebrew).map(c => ({ type: c.type, id: c.item.id }));
    expect(itemRefs.length).toBeGreaterThan(0);
    mockInstalled.current = [{ id: 'pkg_understudy', name: 'Understudy Test Pack', importedAt: 1, itemRefs }];
    const real = useHomebrewStore.getState();
    const saveItems = jest.fn(async () => {});
    const deleteItems = jest.fn(async () => {});
    useHomebrewStore.setState({ saveItems, deleteItems } as never);
    try {
      const r = await openPreview(pack);
      await pressText(r, 'Update Pack');
      await pressText(r, 'Update');
      expect(saveItems).toHaveBeenCalledTimes(1);
      expect(deleteItems).toHaveBeenCalledWith([]);
    } finally {
      useHomebrewStore.setState({ saveItems: real.saveItems, deleteItems: real.deleteItems } as never);
    }
  });

  it('an update keeps the records that did not change on the pack\'s list (audit of 2026-12-24, 6)', async () => {
    const pack = { ...buildUnderstudyPack(), packageId: 'pkg_understudy' };
    const all = flattenPackageContents(pack.homebrew);
    const itemRefs = all.map(c => ({ type: c.type, id: c.item.id }));
    expect(itemRefs.length).toBeGreaterThan(1);
    mockInstalled.current = [{ id: 'pkg_understudy', name: 'Understudy Test Pack', importedAt: 1, itemRefs }];
    const real = useHomebrewStore.getState();
    useHomebrewStore.setState({ saveItems: jest.fn(async () => {}), deleteItems: jest.fn(async () => {}) } as never);
    (recordInstalledPack as jest.Mock).mockClear();
    try {
      mockPick.mockResolvedValueOnce({
        pack, validation: { blocking: [], blockingIssues: [], issues: [] }, conflicts: [], identical: [{ type: all[0].type, id: all[0].item.id }],
        generic: sortGenericImport([], []), suggestedName: 'Pack',
      });
      let r!: TestRenderer.ReactTestRenderer;
      await act(async () => { r = TestRenderer.create(<ImportPackageScreen />); await Promise.resolve(); });
      await pressText(r, 'Choose Package File…');
      await pressText(r, 'Update Pack');
      await pressText(r, 'Update');
      const recorded = (recordInstalledPack as jest.Mock).mock.calls[0][2] as { type: string; id: string }[];
      const keys = (refs: { type: string; id: string }[]) => refs.map(x => `${x.type}:${x.id}`).sort();
      expect(keys(recorded)).toEqual(keys(itemRefs));
    } finally {
      useHomebrewStore.setState({ saveItems: real.saveItems, deleteItems: real.deleteItems } as never);
    }
  });

  // Found 2026-12-26: a pack with every monster and feat, installed after a feats pack, listed the monsters only, so removing the
  // feats pack took the feats out of both.
  it('lists a record another pack already holds unchanged as this pack\'s too, and leaves one of the person\'s own alone', async () => {
    const pack = { ...buildUnderstudyPack(), packageId: 'pkg_understudy' };
    const [theirs, mine] = flattenPackageContents(pack.homebrew).map(c => ({ type: c.type, id: c.item.id }));
    mockInstalled.current = [{ id: 'pkg_other', name: 'Another Pack', importedAt: 1, itemRefs: [theirs] }];
    const real = useHomebrewStore.getState();
    useHomebrewStore.setState({ saveItems: jest.fn(async () => {}) } as never);
    (recordInstalledPack as jest.Mock).mockClear();
    try {
      mockPick.mockResolvedValueOnce({
        pack, validation: { blocking: [], blockingIssues: [], issues: [] }, conflicts: [], identical: [theirs, mine],
        generic: sortGenericImport([], []), suggestedName: 'Pack',
      });
      let r!: TestRenderer.ReactTestRenderer;
      await act(async () => { r = TestRenderer.create(<ImportPackageScreen />); await Promise.resolve(); });
      await pressText(r, 'Choose Package File…');
      await pressText(r, 'Import All');
      expect((recordInstalledPack as jest.Mock).mock.calls[0][2]).toEqual([{ ...theirs, shared: 'theirs' }]);
    } finally {
      useHomebrewStore.setState({ saveItems: real.saveItems } as never);
    }
  });

  // Security review of 2026-12-27: listing what two packs share made an update of the one replace the other's records unasked.
  it('an update leaves alone what the pack only shares with another author\'s, and says so in the choice', async () => {
    const pack = { ...buildUnderstudyPack(), packageId: 'pkg_understudy', author: 'Bob' };
    const [theirs, ours] = flattenPackageContents(pack.homebrew);
    const ref = (c: typeof theirs) => ({ type: c.type, id: c.item.id });
    mockInstalled.current = [
      { id: 'pkg_other', name: 'Another Pack', author: 'Alice', importedAt: 1, itemRefs: [ref(theirs)] },
      { id: 'pkg_understudy', name: 'Understudy Test Pack', author: 'Bob', importedAt: 2, itemRefs: [{ ...ref(theirs), shared: 'theirs' }, ref(ours)] },
    ];
    const real = useHomebrewStore.getState();
    const saveItems = jest.fn(async () => {});
    useHomebrewStore.setState({ saveItems, deleteItems: jest.fn(async () => {}) } as never);
    try {
      const conflict = (c: typeof theirs) => ({ ...ref(c), localName: 'Here', incomingName: 'New' });
      mockPick.mockResolvedValueOnce({
        pack, validation: { blocking: [], blockingIssues: [], issues: [] }, conflicts: [conflict(theirs), conflict(ours)], identical: [],
        generic: sortGenericImport([], []), suggestedName: 'Pack',
      });
      let r!: TestRenderer.ReactTestRenderer;
      await act(async () => { r = TestRenderer.create(<ImportPackageScreen />); await Promise.resolve(); });
      await pressText(r, 'Choose Package File…');
      await pressText(r, 'Update Pack');
      await pressText(r, 'Update');
      const saved = (saveItems.mock.calls as unknown as [{ type: string; item: { id: string } }[]][])[0][0].map(e => e.item.id);
      expect(saved).toContain(ours.item.id);
      expect(saved).not.toContain(theirs.item.id);
    } finally {
      useHomebrewStore.setState({ saveItems: real.saveItems, deleteItems: real.deleteItems } as never);
    }
  });

  it('after choosing Install As Separate Copy: an import, not an update', async () => {
    mockInstalled.current = [{ id: 'pkg_understudy', name: 'Understudy Test Pack', importedAt: 1, itemRefs: [] }];
    const r = await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_understudy' });
    await pressText(r, 'Install As Separate Copy');
    expect(joined(r)).not.toContain('Updating installed pack');
    expect(texts(r)).toContain('Import All');
  });
});

describe('records of the person\'s own categories in the preview', () => {
  const occupation: GenericDefinition = { type: 'schema', id: 'coc.occupation', name: 'coc.occupation', record: { id: 'coc.occupation', label: 'Occupation' } };
  const dilettante: GenericDefinition = { type: 'coc.occupation', id: 'dilettante', name: 'Dilettante', record: { id: 'dilettante', name: 'Dilettante' } };

  it('lists them under their category, and offers Keep Local, Replace or Import As Copy for one that differs', async () => {
    const mine = { ...dilettante, name: 'My Dilettante', record: { id: 'dilettante', name: 'My Dilettante' } };
    const r = await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_own' }, sortGenericImport([occupation, dilettante], [mine]));
    expect(texts(r).join('')).toContain('Your own categories (2)');
    expect(texts(r)).toEqual(expect.arrayContaining(['Categories', 'Occupation']));
    expect(texts(r).join('')).toMatch(/Local: "My Dilettante" +→ +Incoming: "Dilettante"/);
    expect(texts(r)).toEqual(expect.arrayContaining(['Keep Local', 'Replace']));
    expect(texts(r)).toContain('Import As Copy'); // a copy under a new id, as the desktop does
  });

  it('passes the device\'s own records to the validator, so it can tell new from changed', async () => {
    await openPreview({ ...buildUnderstudyPack(), packageId: 'pkg_own' });
    expect(Array.isArray(mockPick.mock.calls[0][3])).toBe(true);
  });
});
