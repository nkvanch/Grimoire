// A session prep's parts in the shared shape (decision 3 of 2026-11-25; the desktop's CONTRACTS.md point 3a): the phone's own to the
// desktop's members and units (seconds), and back, every member the other side does not know kept as it came.
import {
  campaignFromParts,
  liveFightOut,
  preparedFightIn,
  preparedFightsOut,
  questsIn,
  questsOut,
  sessionLogIn,
  sessionLogOut,
} from '../sessionPrepParts';
import { makeEmptyEntity } from '../defaults';
import type { Campaign, PreparedEncounter, Quest, SessionLogEntry } from '../types';
import type { MonsterTemplate } from '../../content/monsters/types';

const GOBLIN = {
  id: 'goblin',
  name: 'Goblin',
  stats: { dex: 14 },
  hp: { average: 7, dice: '2d6' },
  ac: { value: 15 },
} as unknown as MonsterTemplate;
const monsterOf = (id: string) => (id === 'goblin' ? GOBLIN : undefined);

it('quests go out as {id,title,status,notes,updatedAt} and come back as the phone has them, the unknown kept', () => {
  const quests = [{ id: 'q1', name: 'Find the bell', description: 'In the tower', status: 'failed' }] as Quest[];
  const out = questsOut(quests);
  expect(out).toEqual([{ id: 'q1', title: 'Find the bell', status: 'failed', notes: 'In the tower', updatedAt: 0 }]);
  expect(questsIn([{ ...out[0], status: 'abandoned', updatedAt: 1700000000, owner: 'dm' }])).toEqual([
    { id: 'q1', name: 'Find the bell', description: 'In the tower', status: 'abandoned', updatedAt: 1700000000, owner: 'dm' },
  ]);
});

it('the session log goes out as {id,kind,text,at} in seconds, its own members along, and comes back in milliseconds', () => {
  const log = [{ id: 'l1', summary: 'They met the duke.', date: 1700000000123, attendedCharacterIds: ['aria'] }] as SessionLogEntry[];
  const out = sessionLogOut(log);
  expect(out).toEqual([{ id: 'l1', kind: 'note', text: 'They met the duke.', at: 1700000000, attendedCharacterIds: ['aria'] }]);
  expect(sessionLogIn([{ id: 'm1', kind: 'milestone', text: 'Level 5', at: 1700000001 }])).toEqual([
    { id: 'm1', kind: 'milestone', summary: 'Level 5', date: 1700000001000 },
  ]);
});

const AMBUSH: PreparedEncounter = {
  id: 'e1',
  campaignId: 'c1',
  name: 'Ambush',
  dmNotes: 'From the trees',
  tags: [],
  status: 'ready',
  combatants: [
    { id: 'g', monsterId: 'goblin', quantity: 2, hpMode: 'average', notes: 'Archers', hidden: true },
    { id: 'boss', monsterId: 'goblin', displayName: 'Boss', quantity: 1, hpMode: 'manual', manualHp: 21 },
  ],
  groups: [],
  waves: [],
  environment: [],
  rewards: [],
  createdAt: 1700000000000,
  updatedAt: 1700000005000,
};

it('a prepared encounter goes out as a saved fight, each monster a combatant with its numbers, and comes back whole', () => {
  const [fight] = preparedFightsOut([AMBUSH], monsterOf);
  expect(fight).toMatchObject({
    id: 'e1',
    name: 'Ambush',
    combatants: 3,
    round: 1,
    savedAt: 1700000005,
    prepared: true,
    notes: 'From the trees',
  });
  expect(fight.data.combatants.map(c => [c.name, c.kind, c.refId, c.hp, c.maxHp, c.ac, c.initBonus, c.hideHp, c.note])).toEqual([
    ['Goblin 1', 'monster', 'goblin', 7, 7, 15, 2, true, 'Archers'],
    ['Goblin 2', 'monster', 'goblin', 7, 7, 15, 2, true, 'Archers'],
    ['Boss', 'monster', 'goblin', 21, 21, 15, 2, false, ''],
  ]);
  expect(preparedFightIn(JSON.parse(JSON.stringify(fight)) as Record<string, unknown>, 'c9')).toEqual({ ...AMBUSH, campaignId: 'c9' });
});

it("a desktop's saved fight becomes a prepared encounter of its monsters, one each at their hit points; players are left out", () => {
  const desktop = {
    id: 'f1',
    name: 'Bridge',
    combatants: 2,
    round: 1,
    savedAt: 1700000000,
    prepared: true,
    notes: 'Trolls',
    data: {
      name: 'Bridge',
      round: 1,
      activeId: '',
      nextNumber: 3,
      log: [],
      combatants: [
        {
          id: 't1',
          name: 'Troll',
          kind: 'monster',
          refId: 'troll',
          hp: 84,
          maxHp: 84,
          ac: 15,
          initBonus: 1,
          hideHp: true,
          note: 'Regenerates',
        },
        { id: 'p1', name: 'Aria', kind: 'player', refId: 'aria', hp: 30, maxHp: 30, ac: 17, initBonus: 2, hideHp: false, note: '' },
      ],
    },
  };
  expect(preparedFightIn(desktop, 'c1')).toMatchObject({
    id: 'f1',
    campaignId: 'c1',
    name: 'Bridge',
    dmNotes: 'Trolls',
    status: 'ready',
    createdAt: 1700000000000,
    combatants: [
      {
        id: 't1',
        monsterId: 'troll',
        displayName: 'Troll',
        quantity: 1,
        hpMode: 'manual',
        manualHp: 84,
        notes: 'Regenerates',
        hidden: true,
      },
    ],
  });
});

it('the fight under way goes out in turn order, the active one named', () => {
  const ogre = {
    ...makeEmptyEntity('m1', 'monster'),
    notes: JSON.stringify({ monsterId: 'ogre', dmHidden: true, combatantNotes: 'Angry' }),
  };
  const fight = liveFightOut(
    {
      active: true,
      round: 2,
      turnIndex: 1,
      encounterId: 'x',
      order: [
        { entityId: 'aria', name: 'Aria', initiative: 18, tiebreak: 2, isPlayer: true, hasTakenTurn: true },
        { entityId: 'm1', name: 'Ogre', initiative: 9, tiebreak: -1, isPlayer: false, hasTakenTurn: false },
      ],
    },
    [ogre],
  );
  expect(fight).toMatchObject({ round: 2, activeId: 'm1', nextNumber: 3 });
  expect(fight.combatants.map(c => [c.name, c.kind, c.refId, c.initiative, c.hideHp, c.note])).toEqual([
    ['Aria', 'player', 'aria', 18, false, ''],
    ['Ogre', 'monster', 'ogre', 9, true, 'Angry'],
  ]);
});

it('a campaign takes the parts the prep holds and keeps what it had for the rest', () => {
  const base = { id: 'c1', name: 'Curse', notes: 'old', quests: [], sessionLog: [] } as unknown as Campaign;
  const c = campaignFromParts(base, { notes: 'new', quests: [{ id: 'q', title: 'T', status: 'active', notes: '', updatedAt: 0 }] });
  expect(c).toMatchObject({ id: 'c1', name: 'Curse', notes: 'new', quests: [{ id: 'q', name: 'T' }], sessionLog: [] });
});

it('a phone encounter that rode along is used only when it has the shape of one; otherwise the fight is read as the desktop writes it', () => {
  const [fight] = preparedFightsOut([AMBUSH], monsterOf);
  const tampered = {
    ...JSON.parse(JSON.stringify(fight)),
    phoneEncounter: { ...AMBUSH, combatants: [{ id: 'x', monsterId: 'goblin', quantity: 1e9, hpMode: 'average' }] },
  };
  const read = preparedFightIn(tampered as Record<string, unknown>, 'c1');
  expect(read.combatants.every(c => c.quantity === 1 && c.hpMode === 'manual')).toBe(true);
  expect(read.combatants).toHaveLength(3);
});
