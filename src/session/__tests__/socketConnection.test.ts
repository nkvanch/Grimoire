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

// A room that ends tells its devices so, then lets them go (2026-12-02, found on a phone): what was already sent goes out before the
// socket closes, since the phone's socket library closes on another thread than it writes on.
function writingSocket() {
  const done: (() => void)[] = [];
  const socket: SocketLike & { destroyed: boolean } = {
    destroyed: false,
    write: (_data: string, _encoding?: string, cb?: () => void) => {
      if (cb) done.push(cb);
      return true;
    },
    destroy() {
      this.destroyed = true;
    },
    on: () => undefined,
  };
  return { socket, finishWrites: () => done.splice(0).forEach(cb => cb()) };
}

it('closes once what was sent is written, and says it is closed at once', () => {
  const { socket, finishWrites } = writingSocket();
  const conn = new SocketConnection(socket);
  let closed = false;
  conn.onClose(() => (closed = true));
  conn.send('{"type":"event","op":"session_ended"}');
  conn.close();
  expect(closed).toBe(true);
  expect(socket.destroyed).toBe(false);
  finishWrites();
  expect(socket.destroyed).toBe(true);
});

it('closes anyway when a write never finishes', () => {
  jest.useFakeTimers();
  try {
    const { socket } = writingSocket();
    const conn = new SocketConnection(socket);
    conn.send('{}');
    conn.close();
    expect(socket.destroyed).toBe(false);
    jest.advanceTimersByTime(2000);
    expect(socket.destroyed).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

it('passes nothing on once closed, while what it sent is still being written', () => {
  const handlers: Record<string, (x?: unknown) => void> = {};
  const socket: SocketLike = {
    write: () => true, // never says it is written: the socket stays open for the drain
    destroy: () => undefined,
    on: ((event: string, cb: (x?: unknown) => void) => {
      handlers[event] = cb;
    }) as SocketLike['on'],
  };
  const conn = new SocketConnection(socket);
  const got: string[] = [];
  conn.onFrame(f => got.push(f));
  conn.send('{"type":"event"}');
  conn.close();
  handlers.data?.('{"type":"hello"}\n');
  expect(got).toEqual([]);
});
