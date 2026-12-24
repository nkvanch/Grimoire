// Campaigns, prepared fights and characters that cannot be read at start are counted, so the screens say so instead of showing an empty
// list (audit of 2026-12-24, 12; characters one by one since the audit of 2026-12-08).
const mockRows: { current: { id: string; data: string }[] | Error } = { current: [] };
jest.mock('../../db/db', () => ({
  getDb: () => ({
    getAllAsync: () => (mockRows.current instanceof Error ? Promise.reject(mockRows.current) : Promise.resolve(mockRows.current)),
  }),
}));

import { useCampaignStore } from '../campaignStore';
import { useCharacterStore } from '../characterStore';
import { useEncounterStore } from '../encounterStore';

const lists = [
  ['campaigns', () => useCampaignStore.getState().loadCampaigns(), () => useCampaignStore.getState()],
  ['prepared fights', () => useEncounterStore.getState().loadEncounters(), () => useEncounterStore.getState()],
] as const;

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

it.each(lists)(
  '%s: one that is damaged is counted and the others open; a database that does not answer is said',
  async (_name, load, state) => {
    mockRows.current = [
      { id: 'a', data: JSON.stringify({ id: 'a', name: 'A' }) },
      { id: 'b', data: '{ cut sho' },
    ];
    await load();
    expect(state().unreadable).toBe(1);

    mockRows.current = new Error('database is locked');
    await load();
    expect(state().unreadable).toBe('all');

    mockRows.current = [];
    await load();
    expect(state().unreadable).toBe(0);
  },
);

it('characters: a database that does not answer is said too', async () => {
  mockRows.current = new Error('database is locked');
  await useCharacterStore.getState().loadCharacters();
  expect(useCharacterStore.getState().unreadableCharacters).toBe('all');
  useCharacterStore.setState({ unreadableCharacters: 0 });
});
