// Revision pinning in the app (contract LIFE-004, the desktop app's CharacterViewModel lock services): a character is pinned when it is kept, an
// automatic step its pinned versions cannot run is refused with nothing changed (a free edit never is), every change names the content taken on
// since, and the person can see what differs and move the character onto what is installed.
import { packContentProvider, InstalledPack } from '../../content/provider/contentProvider';
import { createCharacter } from '../../content/provider/createCharacter';
import { DEFAULT_RULES } from '../../engine/defaults';
import { MemoryRevisionStore } from '../../engine/pinning/revisionStore';
import { pinnedLockOf } from '../../engine/ruleset/dnd5ePinning';
import type { Entity, Item, RulesetId } from '../../engine/types';
import { recomputeDerived } from '../../engine/pipeline';
import { resolveItemDefinition } from '../../engine/itemMechanics';
import { upgradeChanges, upgradeRefusal } from '../../engine/pinUpgrade';
import * as entityRepo from '../../db/entityRepo';
import * as draftRepo from '../../db/draftRepo';

let mockInstalled: InstalledPack[] = [];
jest.mock('../../packs/officialPackService', () => ({
  ...jest.requireActual('../../packs/officialPackService'),
  installedOfficialPacks: () => mockInstalled,
}));
import { useCharacterStore } from '../characterStore';
import { useHomebrewStore } from '../homebrewStore';
import { setRevisionStoreForTest, STEP_OPERATIONS, versionNotes, pinToInstalled } from '../pinningService';
import { shippedSrd51 } from '../../packs/testing/shippedPacks';

const srd = (): InstalledPack => shippedSrd51();
const withEditedFighter = (): InstalledPack[] => {
  const p = srd();
  const classes = p.homebrew!.classes as unknown as Record<string, unknown>[];
  const i = classes.findIndex(c => c.id === 'fighter');
  classes[i] = { ...classes[i], description: 'Edited by a later version of the pack.' };
  return [p];
};
const fighter = (): Entity => createCharacter(packContentProvider([srd()], 'dnd5e-2014' as RulesetId),
  { id: 'f1', name: 'Fighter', classId: 'fighter', raceId: 'human', backgroundId: 'acolyte', stats: { str: 15, dex: 14, con: 14, int: 12, wis: 13, cha: 10 }, level: 1 },
  DEFAULT_RULES);

beforeEach(() => {
  jest.useFakeTimers();
  mockInstalled = [srd()];
  setRevisionStoreForTest(new MemoryRevisionStore());
  jest.spyOn(entityRepo, 'saveEntity').mockResolvedValue(undefined);
  jest.spyOn(draftRepo, 'clearDraftState').mockResolvedValue(undefined);
  useCharacterStore.setState({ characters: [], undoStack: [], redoStack: [], draft: null });
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

async function keep(e: Entity): Promise<Entity> {
  useCharacterStore.setState({ draft: e });
  expect(await useCharacterStore.getState().saveDraft()).toBe(true);
  return useCharacterStore.getState().characters[0];
}

it('a character is pinned to what is mockInstalled when it is kept, and is saved with its lock', async () => {
  const kept = await keep(fighter());
  const lock = pinnedLockOf(kept)!;
  expect(lock.content).toEqual({ 'pack:grimoire.srd.5.1': expect.any(String) });
  expect(lock.definitions['class:fighter']).toMatch(/^sha256:/);
  expect(entityRepo.saveEntity).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1', pins: kept.pins }));
});

it('a step whose pinned content cannot be had is refused and changes nothing; a free edit and a step that reads nothing go on', async () => {
  const kept = await keep(fighter());
  mockInstalled = withEditedFighter();
  setRevisionStoreForTest(new MemoryRevisionStore());                     // the kept revisions are gone
  const store = useCharacterStore.getState();
  const refusal = store.updateCharacter('f1', e => ({ ...e, notes: 'rested' }), 'Long Rest', 'rest', STEP_OPERATIONS.longRest);
  expect(refusal).toMatch(/class:fighter/);
  expect(useCharacterStore.getState().characters[0]).toBe(kept);
  expect(useCharacterStore.getState().undoStack).toHaveLength(0);
  expect(store.updateCharacter('f1', e => ({ ...e, notes: 'healed' }), 'Healed 3', 'combat', STEP_OPERATIONS.heal)).toBeNull();
  expect(store.updateCharacter('f1', e => ({ ...e, notes: 'typed' }), 'Free edit', 'other')).toBeNull();
  expect(useCharacterStore.getState().characters[0].notes).toBe('typed');
});

it('content a pinned character takes on is named in its lock by the same change; what the lock named stays', async () => {
  const kept = await keep(fighter());
  const before = pinnedLockOf(kept)!.definitions;
  mockInstalled = withEditedFighter();
  useCharacterStore.getState().updateCharacter('f1', e => ({
    ...e, inventory: { ...e.inventory, carried: [...e.inventory.carried, { ...e.inventory.carried[0], id: 'inst-x', itemId: 'healers_kit' }] },
  }), 'Added Healer\'s Kit', 'inventory');
  const after = pinnedLockOf(useCharacterStore.getState().characters[0])!.definitions;
  expect(after['item:healers_kit']).toMatch(/^sha256:/);
  expect(after['class:fighter']).toBe(before['class:fighter']);
});

it('the sheet tells what differs, and moving onto the mockInstalled versions is the person\'s own step', async () => {
  const kept = await keep(fighter());
  expect(versionNotes(kept)).toMatchObject({ pinned: true, differences: [] });
  mockInstalled = withEditedFighter();
  expect(versionNotes(kept).differences).toEqual([expect.stringMatching(/class:fighter/)]);
  const moved = pinToInstalled(kept);
  expect(versionNotes(moved).differences).toEqual([]);
  expect(versionNotes({ ...kept, pins: undefined })).toEqual({ pinned: false, lockedAt: null, differences: [] });
});

it('moving onto the installed versions works as a change the store makes on the character as it is then (how the sheet confirms it)', async () => {
  await keep(fighter());
  mockInstalled = withEditedFighter();
  expect(useCharacterStore.getState().updateCharacter('f1', pinToInstalled, 'Versions pinned', 'other')).toBeNull();
  expect(versionNotes(useCharacterStore.getState().characters[0]).differences).toEqual([]);
});

it('a pinned character is worked out from the versions it keeps, until the person moves it onto the installed ones', async () => {
  const katana = (dice: string): Item =>
    ({
      id: 'hb_katana', name: 'Katana', weight: 3, cost: '—', properties: ['finesse', 'martial melee'],
      features: [{
        id: 'hb_katana_f', name: 'Katana', description: '', source: { kind: 'item', refId: 'hb_katana' }, level: null, effects: [], actions: [],
        choices: [], passive: false, activation: { actionType: 'action', resourceCost: null, range: '5 feet', target: 'single', requiresSave: null },
        abilityEffects: [{ type: 'damage', dice, damageType: 'slashing' }],
      }],
    }) as unknown as Item;
  useHomebrewStore.setState({ items: [katana('1d10')] } as never);
  const f = fighter();
  const kept = await keep({ ...f, inventory: { ...f.inventory, equipped: [{ id: 'k1', itemId: 'hb_katana', quantity: 1, attuned: false, features: [] }] } });
  const dice = (e: Entity) =>
    recomputeDerived(e, DEFAULT_RULES, { items: useHomebrewStore.getState().items }).derived.attackBonuses.find(a => a.instanceId === 'k1')?.damageDice;
  expect(dice(kept)).toBe('1d10');

  useHomebrewStore.setState({ items: [katana('1d12')] } as never); // the item edited after the character was kept
  expect(dice(kept)).toBe('1d10');
  expect(versionNotes(kept).differences).toEqual([expect.stringMatching(/item:hb_katana/)]);
  expect(dice(pinToInstalled(kept))).toBe('1d12');
  expect(dice({ ...kept, pins: undefined })).toBe('1d12'); // a character that is not pinned uses what is installed
});

it("a step on a pinned character works with the versions it keeps, as the character's recompute does", async () => {
  const katana = (dice: string): Item =>
    ({ id: 'hb_katana', name: 'Katana', weight: 3, cost: '—', properties: ['martial melee'], features: [{ id: 'f', abilityEffects: [{ type: 'damage', dice }] }] }) as unknown as Item;
  useHomebrewStore.setState({ items: [katana('1d10')] } as never);
  const f = fighter();
  const kept = await keep({ ...f, inventory: { ...f.inventory, equipped: [{ id: 'k1', itemId: 'hb_katana', quantity: 1, attuned: false, features: [] }] } });
  useHomebrewStore.setState({ items: [katana('1d12')] } as never);
  const seen: unknown[] = [];
  useCharacterStore.getState().updateCharacter(kept.id, c => {
    seen.push(resolveItemDefinition('hb_katana', useHomebrewStore.getState().items)?.features[0].abilityEffects?.[0]);
    return c;
  });
  expect(seen).toEqual([expect.objectContaining({ dice: '1d10' })]);
});

it('the move onto the installed versions is previewed: the numbers that change, and a result the checks would newly refuse', async () => {
  const katana = (dice: string): Item =>
    ({
      id: 'hb_katana', name: 'Katana', weight: 3, cost: '—', properties: ['martial melee'],
      features: [{
        id: 'f', name: 'Katana', description: '', source: { kind: 'item', refId: 'hb_katana' }, level: null, effects: [], actions: [], choices: [],
        passive: false, activation: { actionType: 'action', resourceCost: null, range: '5 feet', target: 'single', requiresSave: null },
        abilityEffects: [{ type: 'damage', dice, damageType: 'slashing' }],
      }],
    }) as unknown as Item;
  useHomebrewStore.setState({ items: [katana('1d10')] } as never);
  const f = fighter();
  const kept = await keep({ ...f, inventory: { ...f.inventory, equipped: [{ id: 'k1', itemId: 'hb_katana', quantity: 1, attuned: false, features: [] }] } });
  useHomebrewStore.setState({ items: [katana('1d12')] } as never);
  const content = { items: useHomebrewStore.getState().items };
  const before = recomputeDerived(kept, DEFAULT_RULES, content);
  const after = recomputeDerived(pinToInstalled(kept), DEFAULT_RULES, content);
  expect(upgradeChanges(before, after)).toEqual([expect.stringMatching(/^Katana: \+\d to hit, 1d10\+\d slashing → \+\d to hit, 1d12\+\d slashing$/)]);
  expect(upgradeChanges(before, before)).toEqual([]);

  const gone = { severity: 'error', code: 'missing_item', message: 'Item "x" is not in the library.', affectedId: 'x' } as never;
  const already = { severity: 'error', code: 'missing_race', message: 'old', affectedId: 'r' } as never;
  expect(upgradeRefusal([already], [already])).toBeNull(); // refused before the move too: not the move's doing
  expect(upgradeRefusal([already], [already, gone])).toBe('Item "x" is not in the library.');
});
