// A connect to a host that does not answer gives up after CONNECT_TIMEOUT_MS instead of the phone's own ~2 minutes (2026-12-03,
// found on a phone: a co-host waited that long to take a stopped room over, and the socket library's 2 threads were held meanwhile).
// On the phone the socket library passes a failed connect's native message as a plain string; the desktop bridge passes an Error.
import TcpSocket from 'react-native-tcp-socket';
import { CONNECT_TIMEOUT_MS, LanClientTransport } from '../lanTransport';

jest.mock('../../platform/tcp', () => ({ tcpAvailable: () => true }));

function connectFailing(err: Error | string) {
  let options: Record<string, unknown> = {};
  let fail: (e: Error | string) => void = () => undefined;
  jest.spyOn(TcpSocket, 'createConnection').mockImplementation(((opts: Record<string, unknown>) => {
    options = opts;
    return {
      on: (event: string, cb: (e: Error | string) => void) => {
        if (event === 'error') fail = cb;
      },
    };
  }) as unknown as typeof TcpSocket.createConnection);
  const connecting = new LanClientTransport('192.168.1.20', 7743).connect();
  fail(err);
  return { options, connecting };
}

it('asks the socket library to give up connecting after a few seconds, and says so plainly when it does', async () => {
  // the phone's own message for it (Android's SocketTimeoutException)
  const { options, connecting } = connectFailing(
    'failed to connect to /192.168.1.20 (port 7743) from /192.168.1.31 (port 41487) after 5000ms',
  );
  expect(options).toStrictEqual({ host: '192.168.1.20', port: 7743, connectTimeout: CONNECT_TIMEOUT_MS });
  expect(CONNECT_TIMEOUT_MS).toBeLessThanOrEqual(5000);
  await expect(connecting).rejects.toThrow('No answer from 192.168.1.20:7743. Check the address and that you are on the same network.');
});

it("turns the phone's other connect failures into errors that carry their message", async () => {
  const failed = connectFailing('failed to connect to /192.168.1.20 (port 7743): connect failed: EPERM (Operation not permitted)');
  await expect(failed.connecting).rejects.toBeInstanceOf(Error);
  await expect(failed.connecting).rejects.toThrow('EPERM (Operation not permitted)');
});

it("passes the desktop bridge's other errors on as they are", async () => {
  const denied = Object.assign(new Error('connect EACCES 192.168.1.20:7743'), { code: 'EACCES' });
  await expect(connectFailing(denied).connecting).rejects.toBe(denied);
});

// 2026-12-04: a join to a device with no room open showed the raw "isConnected failed: ECONNREFUSED (Connection refused)".
describe('says plainly why a join failed', () => {
  const refused = /^192\.168\.1\.20:7743 answered, but no room is open there\. Check the address and that the host has started the room\.$/;
  const unreachable = /^Cannot reach 192\.168\.1\.20:7743\. Check that this device is on the same network as the host\.$/;

  it('a device with no room open, on the phone', async () => {
    const { connecting } = connectFailing(
      'failed to connect to /192.168.1.20 (port 7743) from /192.168.1.31 (port 41487) after 5000ms: isConnected failed: ECONNREFUSED (Connection refused)',
    );
    await expect(connecting).rejects.toThrow(refused);
    await expect(connecting).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  });

  it('a device with no room open, on the desktop', async () => {
    const { connecting } = connectFailing(Object.assign(new Error('connect ECONNREFUSED 192.168.1.20:7743'), { code: 'ECONNREFUSED' }));
    await expect(connecting).rejects.toThrow(refused);
    await expect(connecting).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  });

  it('a network this device cannot reach', async () => {
    await expect(
      connectFailing(
        'failed to connect to /192.168.1.20 (port 7743) from /:: (port 0): connect failed: ENETUNREACH (Network is unreachable)',
      ).connecting,
    ).rejects.toThrow(unreachable);
    await expect(
      connectFailing(Object.assign(new Error('connect EHOSTUNREACH 192.168.1.20:7743'), { code: 'EHOSTUNREACH' })).connecting,
    ).rejects.toThrow(unreachable);
  });

  it('a desktop connect that timed out', async () => {
    await expect(
      connectFailing(Object.assign(new Error('connect ETIMEDOUT 192.168.1.20:7743'), { code: 'ETIMEDOUT' })).connecting,
    ).rejects.toThrow('No answer from 192.168.1.20:7743. Check the address and that you are on the same network.');
  });
});
