// A multi-entry package import is all-or-nothing: if the batch write fails, no entry
// reaches the library (saveItems wraps the whole set in one transaction and only
// updates in-memory state after it succeeds).
import * as repo from '../../db/contentCacheRepo';
import { setMeta } from '../../db/appMetaRepo';
import { useHomebrewStore } from '../homebrewStore';

jest.mock('../../db/contentCacheRepo', () => {
  const actual = jest.requireActual('../../db/contentCacheRepo');
  return { ...actual, saveHomebrewContentBatch: jest.fn(), deleteHomebrewContent: jest.fn() };
});

jest.mock('../../db/appMetaRepo', () => ({ getMeta: jest.fn(async () => null), setMeta: jest.fn(async () => {}) }));
jest.mock('../../content/builtinHomebrew', () => ({ ...jest.requireActual('../../content/builtinHomebrew'), BUILTIN_HOMEBREW_IDS: new Set(['a_builtin']) }));

const spell = (id: string) => ({ id, name: id, level: 1, school: 'Evocation', castingTime: '1 action', range: '30 feet', duration: 'Instant', description: '', ritual: false, concentration: false, classes: [] }) as never;
const race = () => ({ id: 'r', name: 'R', features: [] }) as never;

beforeEach(() => {
  useHomebrewStore.setState({ races: [], spells: [], monsters: [], conditions: [], items: [], feats: [], generic: [] } as never);
  (repo.saveHomebrewContentBatch as jest.Mock).mockReset();
});

describe('package import atomicity', () => {
  it('a failing batch write leaves the library exactly as it was', async () => {
    (repo.saveHomebrewContentBatch as jest.Mock).mockRejectedValue(new Error('disk full'));
    await expect(useHomebrewStore.getState().saveItems([
      { type: 'spell', item: spell('a') },
      { type: 'spell', item: spell('b') },
      { type: 'race', item: race() },
    ])).rejects.toThrow('disk full');
    expect(useHomebrewStore.getState().spells).toEqual([]);
    expect(useHomebrewStore.getState().races).toEqual([]);
  });

  it('a successful batch makes every entry available together', async () => {
    (repo.saveHomebrewContentBatch as jest.Mock).mockResolvedValue(undefined);
    await useHomebrewStore.getState().saveItems([
      { type: 'spell', item: spell('a') },
      { type: 'spell', item: spell('b') },
      { type: 'race', item: race() },
    ]);
    expect(useHomebrewStore.getState().spells.map(s => s.id)).toEqual(['a', 'b']);
    expect(useHomebrewStore.getState().races.map(r => r.id)).toEqual(['r']);
    expect(repo.saveHomebrewContentBatch).toHaveBeenCalledTimes(1); // one transaction, not one per entry
  });
});

describe('records of the person\'s own categories in the same batch', () => {
  const occupation = { type: 'schema', id: 'coc.occupation', name: 'Occupation', record: { id: 'coc.occupation', label: 'Occupation' } };
  const dilettante = { type: 'coc.occupation', id: 'dilettante', name: 'Dilettante', record: { id: 'dilettante', name: 'Dilettante' } };

  it('are written in the one transaction, as "generic:<category>" rows, and replace a record with the same key', async () => {
    (repo.saveHomebrewContentBatch as jest.Mock).mockResolvedValue(undefined);
    useHomebrewStore.setState({ generic: [{ ...dilettante, name: 'Old' }] } as never);
    await useHomebrewStore.getState().saveItems([{ type: 'race', item: race() }], [occupation, dilettante]);
    expect(repo.saveHomebrewContentBatch).toHaveBeenCalledTimes(1);
    expect((repo.saveHomebrewContentBatch as jest.Mock).mock.calls[0][0].map((r: { type: string }) => r.type))
      .toEqual(['race', 'generic:schema', 'generic:coc.occupation']);
    expect(useHomebrewStore.getState().generic).toEqual([occupation, dilettante]);
  });

  it('a failing batch keeps none of them', async () => {
    (repo.saveHomebrewContentBatch as jest.Mock).mockRejectedValue(new Error('disk full'));
    await expect(useHomebrewStore.getState().saveItems([], [occupation])).rejects.toThrow('disk full');
    expect(useHomebrewStore.getState().generic).toEqual([]);
  });

  it('one is deleted by its "generic:<category>" type, never as a built-in', async () => {
    useHomebrewStore.setState({ generic: [occupation, dilettante] } as never);
    await useHomebrewStore.getState().deleteItem('generic:coc.occupation', 'dilettante');
    expect(repo.deleteHomebrewContent).toHaveBeenCalledWith([{ type: 'generic:coc.occupation', id: 'dilettante' }]);
    expect(useHomebrewStore.getState().generic).toEqual([occupation]);
  });
});

describe('deleting many records at once (removing a pack)', () => {
  const refs = [{ type: 'spell' as const, id: 'a' }, { type: 'spell' as const, id: 'c' }, { type: 'race' as const, id: 'r' }];
  beforeEach(() => {
    (repo.deleteHomebrewContent as jest.Mock).mockReset().mockResolvedValue(undefined);
    useHomebrewStore.setState({ spells: [spell('a'), spell('b'), spell('c')], races: [race()] } as never);
  });

  it('is one write and one change of the library, however many there are', async () => {
    let changes = 0;
    const stop = useHomebrewStore.subscribe(() => { changes++; });
    await useHomebrewStore.getState().deleteItems(refs);
    stop();
    expect(repo.deleteHomebrewContent).toHaveBeenCalledTimes(1);
    expect(repo.deleteHomebrewContent).toHaveBeenCalledWith(refs);
    expect(changes).toBe(1);
    expect(useHomebrewStore.getState().spells.map(s => s.id)).toEqual(['b']);
    expect(useHomebrewStore.getState().races).toEqual([]);
  });

  it('a failing write leaves the library exactly as it was', async () => {
    (repo.deleteHomebrewContent as jest.Mock).mockRejectedValue(new Error('disk full'));
    await expect(useHomebrewStore.getState().deleteItems(refs)).rejects.toThrow('disk full');
    expect(useHomebrewStore.getState().spells).toHaveLength(3);
    expect(useHomebrewStore.getState().races).toHaveLength(1);
  });

  it('a built-in is noted as deleted, and the copy the person edited goes too, so neither is back after a restart', async () => {
    await useHomebrewStore.getState().deleteItems([{ type: 'class', id: 'a_builtin' }]);
    expect(setMeta).toHaveBeenCalledWith('deleted_builtin_ids', '["a_builtin"]');
    expect(repo.deleteHomebrewContent).toHaveBeenCalledWith([{ type: 'class', id: 'a_builtin' }]);
  });
});
