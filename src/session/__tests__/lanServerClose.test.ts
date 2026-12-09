// The phone's room server, closed, lets go of the devices it let in, as the test network's server does (2026-12-02, found on a
// phone: after "End session for everyone" the guest stayed connected to a room that had stopped).
import TcpSocket from 'react-native-tcp-socket';
import { LanServerTransport, MAX_OPEN_CONNECTIONS } from '../lanTransport';

jest.mock('../../platform/tcp', () => ({ tcpAvailable: () => true }));

it('closes every connection it accepted, and only those still open', async () => {
  let accept: (socket: unknown) => void = () => undefined;
  jest.spyOn(TcpSocket, 'createServer').mockImplementation(((handler: (socket: unknown) => void) => {
    accept = handler;
    return { listen: (_opts: unknown, cb: () => void) => cb(), on: () => undefined, close: () => undefined };
  }) as unknown as typeof TcpSocket.createServer);
  const socket = () => {
    const handlers: Record<string, () => void> = {};
    return {
      destroyed: false,
      write: () => true,
      destroy() {
        this.destroyed = true;
      },
      on: (event: string, cb: () => void) => {
        handlers[event] = cb;
      },
      hangUp: () => handlers.close?.(),
    };
  };
  const server = new LanServerTransport(7743);
  const seen: unknown[] = [];
  await server.listen(c => seen.push(c));
  const [a, b] = [socket(), socket()];
  accept(a);
  accept(b);
  b.hangUp(); // the guest left on its own
  b.destroyed = false;
  server.close();
  expect(seen).toHaveLength(2);
  expect(a.destroyed).toBe(true);
  expect(b.destroyed).toBe(false);
});

it("turns the phone's failed listen (a plain string from the socket library) into an error that carries its message", async () => {
  let fail: (e: string) => void = () => undefined;
  jest.spyOn(TcpSocket, 'createServer').mockImplementation((() => ({
    listen: () => fail('bind failed: EADDRINUSE (Address already in use)'),
    on: (event: string, cb: (e: string) => void) => {
      if (event === 'error') fail = cb;
    },
    close: () => undefined,
  })) as unknown as typeof TcpSocket.createServer);
  const listening = new LanServerTransport(7743).listen(() => undefined);
  await expect(listening).rejects.toBeInstanceOf(Error);
  await expect(listening).rejects.toThrow('EADDRINUSE (Address already in use)');
});

it(`holds at most ${MAX_OPEN_CONNECTIONS} connections: one more is closed at once and never reaches the room`, async () => {
  let accept: (socket: unknown) => void = () => undefined;
  jest.spyOn(TcpSocket, 'createServer').mockImplementation(((handler: (socket: unknown) => void) => {
    accept = handler;
    return { listen: (_opts: unknown, cb: () => void) => cb(), on: () => undefined, close: () => undefined };
  }) as unknown as typeof TcpSocket.createServer);
  const socket = () => {
    const handlers: Record<string, () => void> = {};
    return {
      destroyed: false,
      write: () => true,
      destroy() {
        this.destroyed = true;
      },
      on: (event: string, cb: () => void) => {
        handlers[event] = cb;
      },
      hangUp: () => handlers.close?.(),
    };
  };
  const server = new LanServerTransport(7743);
  const seen: unknown[] = [];
  await server.listen(c => seen.push(c));
  const held = Array.from({ length: MAX_OPEN_CONNECTIONS }, socket);
  held.forEach(accept);
  const extra = socket();
  accept(extra);
  expect(seen).toHaveLength(MAX_OPEN_CONNECTIONS);
  expect(extra.destroyed).toBe(true);
  expect(held.some(s => s.destroyed)).toBe(false);

  held[0].hangUp(); // one leaves: there is room again
  const next = socket();
  accept(next);
  expect(seen).toHaveLength(MAX_OPEN_CONNECTIONS + 1);
  expect(next.destroyed).toBe(false);
});
