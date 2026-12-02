// ============================================================================
// FILE: src/session/socketConnection.ts
// Adapts any newline-framed byte stream socket (react-native-tcp-socket on the
// phone, node:net in the Android E2E peers) to the session Connection interface.
// ============================================================================
import { Connection, splitFrames } from './transport';

export interface SocketLike {
  write(data: string, encoding?: 'utf8', written?: () => void): unknown;
  destroy(): unknown;
  on(event: 'data', cb: (chunk: { toString(): string } | string) => void): unknown;
  on(event: 'close', cb: () => void): unknown;
  on(event: 'error', cb: (err: Error) => void): unknown;
}

let connSeq = 0;

/** The desktop's frame limit (SessionHost.h kMaxFrameBytes): a frame, or a part of one still arriving, past it ends the connection. */
export const MAX_FRAME_CHARS = 4 * 1024 * 1024;
/** How long a closing connection waits for what it already sent to be written before it closes anyway. */
const DRAIN_MS = 2000;

export class SocketConnection implements Connection {
  readonly id = `sock${++connSeq}`;
  private buffer = '';
  private frameCb: ((f: string) => void) | null = null;
  private closeCb: (() => void) | null = null;
  private closedHook: (() => void) | null = null;
  private closed = false;
  private writing = 0;
  private drainTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly socket: SocketLike) {
    socket.on('data', (chunk) => {
      if (this.closed) return;   // closed for its owner, still writing out what it sent: what comes in is not read
      this.buffer +=typeof chunk === 'string' ? chunk : chunk.toString();
      const { frames, remainder } = splitFrames(this.buffer);
      this.buffer = remainder;
      if (remainder.length > MAX_FRAME_CHARS || frames.some(f => f.length > MAX_FRAME_CHARS)) {
        this.buffer = '';
        this.close();
        return;
      }
      for (const f of frames) this.frameCb?.(f);
    });
    socket.on('close', () => this.fireClose());
    socket.on('error', () => { /* 'close' always follows */ });
  }

  send(frame: string): void {
    if (this.closed) return;
    this.writing += 1;
    try { this.socket.write(frame + '\n', 'utf8', () => this.written()); } catch { this.written(); /* connection is going away */ }
  }
  onFrame(cb: (frame: string) => void): void { this.frameCb = cb; }
  onClose(cb: () => void): void { this.closeCb = cb; }
  /** For the server that let it in (lanTransport.ts), beside the owner's onClose. */
  onClosed(cb: () => void): void { this.closedHook = cb; }
  /** Closed at once for its owner; the socket itself closes once what was sent is written (a room's "session ended" is its last
   *  word, and the phone's socket library closes on another thread than it writes on), or after DRAIN_MS. */
  close(): void {
    if (this.closed) return;
    this.fireClose();
    if (this.writing === 0) this.destroy();
    else this.drainTimer = setTimeout(() => this.destroy(), DRAIN_MS);
  }
  private written(): void {
    this.writing = Math.max(0, this.writing - 1);
    if (this.writing === 0 && this.drainTimer) this.destroy();
  }
  private destroy(): void {
    if (this.drainTimer) { clearTimeout(this.drainTimer); this.drainTimer = null; }
    try { this.socket.destroy(); } catch { /* already gone */ }
  }
  private fireClose(): void {
    if (this.closed) return;
    this.closed = true;
    this.closedHook?.();
    this.closeCb?.();
  }
}
