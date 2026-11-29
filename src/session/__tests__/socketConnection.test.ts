// A frame past the desktop's 4 MB limit ends the connection, whole or still arriving (decision 3 of 2026-11-25: preps travel in frames).
import { MAX_FRAME_CHARS, SocketConnection, type SocketLike } from '../socketConnection';

function fakeSocket() {
  const handlers: Record<string, (x?: unknown) => void> = {};
  const socket: SocketLike & { destroyed: boolean; emit: (chunk: string) => void } = {
    destroyed: false,
    write: () => true,
    destroy() {
      this.destroyed = true;
    },
    on: ((event: string, cb: (x?: unknown) => void) => {
      handlers[event] = cb;
    }) as SocketLike['on'],
    emit: chunk => handlers.data?.(chunk),
  };
  return socket;
}

it('passes frames up to the limit and closes on one past it, or on a part of one that grows past it', () => {
  const s = fakeSocket();
  const conn = new SocketConnection(s);
  const got: number[] = [];
  conn.onFrame(f => got.push(f.length));
  s.emit('x'.repeat(10) + '\n');
  expect(got).toEqual([10]);
  s.emit('y'.repeat(MAX_FRAME_CHARS + 1));
  expect(s.destroyed).toBe(true);

  const t = fakeSocket();
  const whole = new SocketConnection(t);
  whole.onFrame(f => got.push(f.length));
  t.emit('z'.repeat(MAX_FRAME_CHARS + 1) + '\n');
  expect(t.destroyed).toBe(true);
  expect(got).toEqual([10]);
});
