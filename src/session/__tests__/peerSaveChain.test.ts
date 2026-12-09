// One failed write of a peer's restart state must not stop the later ones (audit 2026-12-08, finding 11): the writes are chained,
// and a chain that has failed once ran nothing after it, so a restart replayed requests the person had already answered.
import { newRig, addPlayer } from '../testing/harness';
import { InMemoryKv } from '../kv';

class FlakyKv extends InMemoryKv {
  failNext = 0;
  set<T>(key: string, value: T): Promise<void> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      return Promise.reject(new Error('disk full'));
    }
    return super.set(key, value);
  }
}

it('a write after a failed one is still made', async () => {
  const rig = await newRig({ hostCapabilities: ['dm'] });
  const kv = new FlakyKv();
  const p = await addPlayer(rig, 'p1', 'p1', undefined, kv);
  p.peer.disconnect();
  await rig.settle();
  await p.peer.flush();

  kv.failNext = 1;
  p.peer.sendRaw({ kind: 'host.end_session' }); // this write fails
  await p.peer.flush().catch(() => undefined);
  p.peer.sendRaw({ kind: 'host.end_session' }); // this one must still reach the store
  await p.peer.flush();

  const saved = await kv.get<{ unacked: unknown[] }>('session.peer.p1');
  expect(saved!.unacked).toHaveLength(2);
});
