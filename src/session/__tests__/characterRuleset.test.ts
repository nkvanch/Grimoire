// A reported character carries its ruleset so the DM is told of one on another rules version than the campaign (the person's decision of
// 2026-11-25: allowed, shown, the DM notified). DM-only, like the vitals: a peer's projection leaves it out.
import { newRig, addDm, addPlayer } from '../testing/harness';

describe('player.report_character with the character ruleset', () => {
  it('reaches the DM and never another player', async () => {
    const rig = await newRig();
    const dm = await addDm(rig);
    const alice = await addPlayer(rig, 'alice');
    const bob = await addPlayer(rig, 'bob');
    Object.assign(alice.character!, { rulesetId: () => 'dnd5e-2024' });
    alice.character!.revision += 1;
    alice.peer.reportCharacter();
    await rig.settle();
    expect(dm.peer.view!.characters.alice.rulesetId).toBe('dnd5e-2024');
    expect(bob.peer.partyView().find(c => c.participantId === 'alice')).not.toHaveProperty('rulesetId');
    expect(rig.net.receivedBy('bob').join('\n')).not.toContain('dnd5e-2024');
  });

  it('a report without one is unchanged, and one that is not a string is refused', async () => {
    const rig = await newRig();
    const dm = await addDm(rig);
    const alice = await addPlayer(rig, 'alice');
    alice.character!.revision += 1;
    alice.peer.reportCharacter();
    await rig.settle();
    expect(dm.peer.view!.characters.alice).not.toHaveProperty('rulesetId');
    const opId = alice.peer.sendRaw({
      kind: 'player.report_character',
      characterId: 'char_alice',
      revision: 99,
      summary: { name: 'Mira', hp: 10, maxHp: 10, ac: 14 },
      rulesetId: 5 as never,
    });
    await rig.settle();
    expect(alice.peer.resultOf(opId)).toMatchObject({ status: 'rejected', reason: 'malformed' });
  });
});
