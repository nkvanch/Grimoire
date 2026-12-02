// The phone's room server, closed, lets go of the devices it let in, as the test network's server does (2026-12-02, found on a
// phone: after "End session for everyone" the guest stayed connected to a room that had stopped).
import TcpSocket from 'react-native-tcp-socket';
import { LanServerTransport } from '../lanTransport';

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
