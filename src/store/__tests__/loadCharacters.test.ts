// loadCharacters at app start: one character that cannot be opened must not hide the others, and the person is told how many
// are missing (audit 2026-12-08, finding 1: the whole list came back empty with only a console line).
import { useCharacterStore } from '../characterStore';
import { makeEmptyEntity } from '../../engine/defaults';
import { Entity } from '../../engine/types';
import * as entityRepo from '../../db/entityRepo';

const named = (id: string): Entity => {
  const e = makeEmptyEntity(id, 'character');
  return { ...e, identity: { ...e.identity, name: id } };
};

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  useCharacterStore.setState({ characters: [], unreadableCharacters: 0 });
});

describe('loadCharacters', () => {
  it('opens the characters around one whose numbers cannot be worked out, and counts it', async () => {
    // A row saved before death saves existed in the record: it passes the stored-row check and fails in the engine.
    const bad = named('bad');
    delete (bad.resources as { deathSaves?: unknown }).deathSaves;
    jest.spyOn(entityRepo, 'loadAllEntities').mockResolvedValue([named('a'), bad, named('c')]);

    await useCharacterStore.getState().loadCharacters();

    const state = useCharacterStore.getState();
    expect(state.characters.map(c => c.id)).toEqual(['a', 'c']);
    expect(state.unreadableCharacters).toBe(1);
    expect(state.isLoading).toBe(false);
  });

  it('counts a character row the stored-row check refused, but not a monster row', async () => {
    jest.spyOn(entityRepo, 'loadAllEntities').mockImplementation(async onSkipped => {
      onSkipped?.({ id: 'broken', kind: 'character' });
      onSkipped?.({ id: 'old-goblin', kind: 'monster' });
      return [named('a')];
    });

    await useCharacterStore.getState().loadCharacters();

    const state = useCharacterStore.getState();
    expect(state.characters.map(c => c.id)).toEqual(['a']);
    expect(state.unreadableCharacters).toBe(1);
  });

  it('a later clean load clears the count', async () => {
    useCharacterStore.setState({ unreadableCharacters: 2 });
    jest.spyOn(entityRepo, 'loadAllEntities').mockResolvedValue([named('a')]);

    await useCharacterStore.getState().loadCharacters();

    expect(useCharacterStore.getState().unreadableCharacters).toBe(0);
  });
});
