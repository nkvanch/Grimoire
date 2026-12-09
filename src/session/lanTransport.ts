// ============================================================================
// FILE: src/session/lanTransport.ts
// Production LAN transport for the session layer, on react-native-tcp-socket.
// ============================================================================
import TcpSocket from 'react-native-tcp-socket';
import { tcpAvailable } from '../platform/tcp';
import type Socket from 'react-native-tcp-socket/lib/types/Socket';
import type Server from 'react-native-tcp-socket/lib/types/Server';
import { ClientTransport, Connection, ServerTransport } from './transport';
import { SocketConnection } from './socketConnection';

/** 7742 was the removed campaign sync's port; an older app version on the same network may still listen there. */
export const SESSION_PORT = 7743;
/** A connect to a host that does not answer gives up after this, not the phone's ~2 minutes: a stuck connect holds one of the
 *  socket library's 2 threads, and a co-host's takeover waits for it (found on a phone, 2026-12-03). */
export const CONNECT_TIMEOUT_MS = 5000;

function nativeReady(): boolean {
  return tcpAvailable();
}

/** The phone's socket library passes a native failure as a plain string (its types say Error); the desktop bridge passes an Error. */
const asError = (err: Error | string): Error => (typeof err === 'string' ? new Error(err) : err);

/** How many connections the room's server holds at once (the desktop's limit). One more is closed at once: a table is a handful of
 *  devices, and a connection that never joins is closed after ten seconds (host.ts, sealed.ts), so this fills only under a flood. */
export const MAX_OPEN_CONNECTIONS = 64;

/** Plain words for the ways a join fails most; the code stays on the error. Android's connect timeout reads "... after 5000ms",
 *  its refusal "... after 5000ms: isConnected failed: ECONNREFUSED (Connection refused)"; the desktop's read "connect ECONNREFUSED ip:port". */
function plainConnectError(e: Error & { code?: unknown }, at: string): Error {
  const what = `${typeof e.code === 'string' ? e.code : ''} ${e.message}`;
  const plain =
    /ETIMEDOUT| after \d+ms$/.test(what) ? `No answer from ${at}. Check the address and that you are on the same network.` :
    /ECONNREFUSED/.test(what) ? `${at} answered, but no room is open there. Check the address and that the host has started the room.` :
    /EHOSTUNREACH|ENETUNREACH/.test(what) ? `Cannot reach ${at}. Check that this device is on the same network as the host.` :
    null;
  if (!plain) return e;
  const code = /E[A-Z]+/.exec(what)?.[0];
  return Object.assign(new Error(plain), code ? { code } : {});
}

const NO_NATIVE ='The networking module isn’t available in this build.';

/** Whether this build can listen for others (host a room, or take one over). */
export const canListen = (): boolean => nativeReady();

export class LanServerTransport implements ServerTransport {
  private server: Server | null = null;
  /** The devices let in and still connected: closing the room lets them go, or they would wait on a room that is gone. */
  private open = new Set<SocketConnection>();
  constructor(private readonly port: number = SESSION_PORT) {}

  listen(onConnection: (conn: Connection) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!nativeReady()) { reject(new Error(NO_NATIVE)); return; }
      const server = TcpSocket.createServer((socket: Socket) => {
        if (this.open.size >= MAX_OPEN_CONNECTIONS) { socket.destroy(); return; }
        const conn = new SocketConnection(socket);
        this.open.add(conn);
        conn.onClosed(() => this.open.delete(conn));
        onConnection(conn);
      });
      if (!server) { reject(new Error('Could not start the session server (network module not ready).')); return; }
      this.server = server;
      server.on('error', (err: Error | string) => reject(asError(err)));
      server.listen({ port: this.port, host: '0.0.0.0' }, () => resolve());
    });
  }

  close(): void {
    try { this.server?.close(); } catch { /* ignore */ }
    this.server = null;
    const open = [...this.open];
    this.open.clear();
    for (const conn of open) conn.close();
  }
}

export class LanClientTransport implements ClientTransport {
  constructor(private readonly host: string, private readonly port: number = SESSION_PORT) {}

  connect(): Promise<Connection> {
    return new Promise((resolve, reject) => {
      if (!nativeReady()) { reject(new Error(NO_NATIVE)); return; }
      let settled = false;
      const socket = TcpSocket.createConnection({ host: this.host, port: this.port, connectTimeout: CONNECT_TIMEOUT_MS }, () => {
        settled = true;
        resolve(new SocketConnection(socket));
      });
      if (!socket) { reject(new Error('Network module not ready yet.')); return; }
      socket.on('error', (err: Error | string) => {
        if (settled) return;
        settled = true;
        reject(plainConnectError(asError(err), `${this.host}:${this.port}`));
      });
    });
  }
}

/** Accepts "192.168.1.20" or "192.168.1.20:7743". */
export function parseAddress(text: string, defaultPort: number = SESSION_PORT): { host: string; port: number } | null {
  const m = /^\s*([0-9]{1,3}(?:\.[0-9]{1,3}){3})(?::([0-9]{2,5}))?\s*$/.exec(text);
  if (!m) return null;
  const port = m[2] ? Number(m[2]) : defaultPort;
  if (port < 1 || port > 65535) return null;
  return { host: m[1], port };
}
