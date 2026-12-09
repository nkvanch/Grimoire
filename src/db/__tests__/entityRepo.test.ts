import { makeEmptyEntity } from '../../engine/defaults';

describe('entityRepo quarantine boundary', () => {
  let repo: typeof import('../entityRepo');
  let getAllAsync: jest.Mock;
  const valid = (id: string) => ({ ...makeEmptyEntity(id), identity: { ...makeEmptyEntity(id).identity, name: id } });
  const good = valid('healthy-a');

  beforeEach(() => {
    jest.resetModules();
    getAllAsync = jest.fn().mockResolvedValue([]);
    jest.doMock('../db', () => ({ getDb: jest.fn(() => ({ getAllAsync, runAsync: jest.fn() })) }));
    jest.doMock('../../engine/multiclass', () => ({ migrateEntity: (e: any) => e?.legacyFixture ? good : e }));
    repo = require('../entityRepo');
  });

  it.each([
    ['missing conditionMonitor', (e: any) => { delete e.conditionMonitor; }],
    ['malformed conditionMonitor flags', (e: any) => { e.conditionMonitor.flags = []; }],
    ['malformed active condition entry', (e: any) => { e.conditionMonitor.active = [{ id: '', sourceId: 42, duration: { unit: 'turns', remaining: -1 }, suppressedBy: [null] }]; }],
    ['malformed derived block', (e: any) => { e.derived = null; }],
    ['malformed hit dice', (e: any) => { e.resources.hitDice.remaining = Infinity; }],
  ])('loads healthy A and C around quarantined B with %s', async (_label, corrupt) => {
    const bad = valid('bad'); corrupt(bad);
    const healthyC = valid('healthy-c');
    getAllAsync.mockResolvedValue([
      { id: good.id, kind: good.kind, data: JSON.stringify(good), updatedAt: 3 },
      { id: bad.id, kind: bad.kind, data: JSON.stringify(bad), updatedAt: 2 },
      { id: healthyC.id, kind: healthyC.kind, data: JSON.stringify(healthyC), updatedAt: 1 },
    ]);
    await expect(repo.loadAllEntities()).resolves.toEqual([good, healthyC]);
  });

  it('skips invalid JSON without hiding healthy rows', async () => {
    getAllAsync.mockResolvedValue([
      { id: good.id, kind: good.kind, data: JSON.stringify(good), updatedAt: 2 },
      { id: 'bad', kind: 'character', data: 'not json{', updatedAt: 1 },
    ]);
    await expect(repo.loadAllEntities()).resolves.toEqual([good]);
  });

  it('tells the caller which rows it left out, so the screen can say so', async () => {
    getAllAsync.mockResolvedValue([
      { id: good.id, kind: good.kind, data: JSON.stringify(good), updatedAt: 2 },
      { id: 'bad', kind: 'character', data: 'not json{', updatedAt: 1 },
    ]);
    const skipped: { id: string; kind: string }[] = [];
    await repo.loadAllEntities(row => skipped.push({ id: row.id, kind: row.kind }));
    expect(skipped).toEqual([{ id: 'bad', kind: 'character' }]);
  });

  it('migrates supported legacy data before validation', async () => {
    getAllAsync.mockResolvedValue([{ id: 'legacy', kind: 'character', data: JSON.stringify({ legacyFixture: true }), updatedAt: 1 }]);
    await expect(repo.loadAllEntities()).resolves.toEqual([good]);
  });
});

describe('entityRepo — Extra Attack sequence closure (two-issue final closure, Part B): attackSequence never survives a load', () => {
  let repo: typeof import('../entityRepo');
  let getAllAsync: jest.Mock;
  let getFirstAsync: jest.Mock;
  const valid = (id: string) => ({ ...makeEmptyEntity(id), identity: { ...makeEmptyEntity(id).identity, name: id } });

  beforeEach(() => {
    jest.resetModules();
    getAllAsync = jest.fn().mockResolvedValue([]);
    getFirstAsync = jest.fn().mockResolvedValue(null);
    jest.doMock('../db', () => ({ getDb: jest.fn(() => ({ getAllAsync, getFirstAsync, runAsync: jest.fn() })) }));
    jest.doMock('../../engine/multiclass', () => ({ migrateEntity: (e: any) => e }));
    repo = require('../entityRepo');
  });

  it('loadAllEntities (F8) strips a persisted, in-progress attackSequence', async () => {
    const withSeq = { ...valid('e1'), attackSequence: { sequenceId: 's', actorId: 'e1', maxAttacks: 2, usedAttacks: 1 } };
    getAllAsync.mockResolvedValue([{ id: withSeq.id, kind: withSeq.kind, data: JSON.stringify(withSeq), updatedAt: 1 }]);
    const [loaded] = await repo.loadAllEntities();
    expect(loaded.attackSequence).toBeNull();
  });

  it('loadEntity strips a persisted, in-progress attackSequence (single-row load path)', async () => {
    const withSeq = { ...valid('e1'), attackSequence: { sequenceId: 's', actorId: 'e1', maxAttacks: 2, usedAttacks: 1 } };
    getFirstAsync.mockResolvedValue({ id: withSeq.id, kind: withSeq.kind, data: JSON.stringify(withSeq), updatedAt: 1 });
    const loaded = await repo.loadEntity(withSeq.id);
    expect(loaded?.attackSequence).toBeNull();
  });

  it('F15: an ordinary entity with no attackSequence loads completely unchanged', async () => {
    const plain = valid('e1');
    getAllAsync.mockResolvedValue([{ id: plain.id, kind: plain.kind, data: JSON.stringify(plain), updatedAt: 1 }]);
    const [loaded] = await repo.loadAllEntities();
    expect(loaded).toEqual(plain);
  });
});
