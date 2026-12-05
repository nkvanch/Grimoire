// A live player with a character plays from that character's own sheet (2026-12-05 design, goal 2).
import { destinationPath, liveCharacterId } from '../routing';
import { emptyLiveState } from '../types';

describe('destinationPath', () => {
  it('sends a player with a character to their sheet', () => {
    expect(destinationPath('player', 'c1')).toBe('/sheet/c1');
  });
  it('sends a player who only watches to the Table screen', () => {
    expect(destinationPath('player', null)).toBe('/live/player');
    expect(destinationPath('player', undefined)).toBe('/live/player');
  });
  it('leaves DM and Host where they were', () => {
    expect(destinationPath('dm', 'c1')).toBe('/live/dm');
    expect(destinationPath('host', 'c1')).toBe('/live/host');
  });
});

describe('liveCharacterId', () => {
  it('reads the character this device plays from the participant list, then from its report', () => {
    const view = emptyLiveState('s1');
    expect(liveCharacterId(view, 'p1')).toBeNull();
    view.participants.p1 = { id: 'p1', nickname: 'Pat', capabilities: ['player'], connected: true, characterId: 'c1' };
    expect(liveCharacterId(view, 'p1')).toBe('c1');
    view.participants.p1.characterId = null;
    view.characters.p1 = { participantId: 'p1', characterId: 'c2' } as never;
    expect(liveCharacterId(view, 'p1')).toBe('c2');
    expect(liveCharacterId(null, 'p1')).toBeNull();
    expect(liveCharacterId(view, null)).toBeNull();
  });
});
