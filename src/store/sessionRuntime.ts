// ============================================================================
// FILE: src/store/sessionRuntime.ts
// The live-session runtime the app uses: SessionRuntime (src/session/runtime.ts) wired to LAN sockets, SQLite and the character
// store. It lives here, above both, because the session layer does not import the stores (LAYER-4); screens get it from here.
// ============================================================================
import { SessionRuntime } from '../session/runtime';
import { SealedClientTransport, SealedServerTransport, hostRoomSeed } from '../session/sealed';
import { useCharacterStore } from './characterStore';

// ── Singleton wiring for the real app ─────────────────────────────────────────

let singleton: SessionRuntime | null = null;

/** Lazily builds the production runtime (LAN sockets + SQLite). */
export function getSessionRuntime(): SessionRuntime {
  if (!singleton) {
    // Required lazily so importing this module in tests never pulls native modules.
    const lan = require('../session/lanTransport') as typeof import('../session/lanTransport');
    const loop = require('../session/loopbackTransport') as typeof import('../session/loopbackTransport');
    const disc = require('../session/discovery') as typeof import('../session/discovery');
    const repo = require('../db/sessionDocRepo') as typeof import('../db/sessionDocRepo');
    singleton = new SessionRuntime({
      kv: repo.getSessionKv(),
      remoteServer: () => new lan.LanServerTransport(lan.SESSION_PORT),
      localLink: () => {
        const n = new loop.LoopbackNetwork();
        return { server: n.server(), client: n.client() };
      },
      remoteClient: (host, port) => new lan.LanClientTransport(host, port),
      sealServer: async (server, onlyProtected) =>
        new SealedServerTransport(server, {
          mode: onlyProtected ? 'required' : 'optional',
          roomSeed: await hostRoomSeed(repo.getSessionKv(), n =>
            (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(n),
          ),
          randomBytes: n => (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(n),
        }),
      sealedClient: (host, port, expectKey) =>
        new SealedClientTransport(new lan.LanClientTransport(host, port), {
          kv: repo.getSessionKv(),
          address: `${host}:${port}`,
          randomBytes: n => (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(n),
          ...(expectKey ? { expectKey } : {}),
        }),
      // the room's own Ed25519 key, the one its sealed connections prove: it signs the co-host announcement, and a room this device
      // takes over has it (decision 2 of 2026-11-25). Only where this build can listen for others.
      ...(lan.canListen()
        ? {
            roomKey: async () => {
              const { ed25519 } = require('@noble/curves/ed25519') as typeof import('@noble/curves/ed25519');
              const { toBase64 } = require('../session/sealed') as typeof import('../session/sealed');
              const seed = await hostRoomSeed(repo.getSessionKv(), n =>
                (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(n),
              );
              return { publicKey: toBase64(ed25519.getPublicKey(seed)), sign: (m: Uint8Array) => toBase64(ed25519.sign(m, seed)) };
            },
          }
        : {}),
      deviceIdentity: async () => {
        // decision 3 of 2026-11-25: the device id and the public half of its long-lived key, for hello
        const device = require('../db/deviceRepo') as typeof import('../db/deviceRepo');
        const { x25519 } = require('@noble/curves/ed25519') as typeof import('@noble/curves/ed25519');
        const { toBase64, fromBase64 } = require('../session/sealed') as typeof import('../session/sealed');
        const session = await device.getOrCreateSession();
        const secret = await device.getOrCreateDeviceSecret(() =>
          toBase64((require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(32)),
        );
        return { deviceId: session.deviceId, publicKey: toBase64(x25519.getPublicKey(fromBase64(secret))) };
      },
      openDmChallenge: async box => {
        // the campaign's DM device (the desktop's CONTRACTS.md): opened with the same long-lived secret hello's key is the public half of
        const device = require('../db/deviceRepo') as typeof import('../db/deviceRepo');
        const { fromBase64, toBase64 } = require('../session/sealed') as typeof import('../session/sealed');
        const { readDmChallenge } = require('../session/dmChallenge') as typeof import('../session/dmChallenge');
        const secret = await device.getOrCreateDeviceSecret(() =>
          toBase64((require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(32)),
        );
        return readDmChallenge(box, fromBase64(secret));
      },
      receivePrep: (from, sealed) => {
        // decision 3 of 2026-11-25: a prep a DM sealed to this device, opened and kept by the prep store
        const prep = require('./sessionPrepStore') as typeof import('./sessionPrepStore');
        const nickname = singleton?.currentPeer?.view?.participants[from]?.nickname ?? from;
        void prep.usePrepStore
          .getState()
          .receiveSealed(nickname, sealed)
          .catch(() => undefined);
      },
      localAddress: async () => {
        const ip = await disc.getLocalIp();
        return ip ? { host: ip, code: disc.encodeRoomCode(ip), ownNetwork: disc.isOwnHotspotAddress(ip) } : null;
      },
      port: lan.SESSION_PORT,
      newId: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      // 128 random bits: a token's SHA-256 proof goes to the co-host (decision 2), so it must not be guessable offline
      newToken: () => {
        const { bytesToHex } = require('@noble/hashes/utils') as typeof import('@noble/hashes/utils');
        return `tok_${bytesToHex((require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(16))}`;
      },
      watchCharacter: (characterId, cb) => {
        const sig = (e: { resources: { hp: { current: number; maximum: number } }; derived: { ac: number } } | undefined): string =>
          e ? `${e.resources.hp.current}/${e.resources.hp.maximum}/${e.derived.ac}` : '';
        let timer: ReturnType<typeof setTimeout> | null = null;
        const unsub = useCharacterStore.subscribe((state, prev) => {
          const a = state.characters.find(c => c.id === characterId);
          const b = prev.characters.find(c => c.id === characterId);
          if (sig(a) === sig(b)) return;
          if (timer) clearTimeout(timer);
          timer = setTimeout(cb, 600);
        });
        return () => {
          if (timer) clearTimeout(timer);
          unsub();
        };
      },
      effectSink: (characterId, active) => {
        const bridge = require('../session/effectBridge') as typeof import('../session/effectBridge');
        const store = useCharacterStore.getState();
        const entity = store.characters.find(c => c.id === characterId);
        if (!entity) return;
        const desired = bridge.overridesFor(characterId, active);
        const current = entity.dmOverrides.filter(o => o.id.startsWith(bridge.SESSION_OVERRIDE_PREFIX));
        if (bridge.signature(current) === bridge.signature(desired)) return;
        store.updateCharacter(characterId, e => bridge.withSessionOverrides(e, desired, store.rules), 'Session effects', 'other');
      },
    });
    // in the background a phone cannot take a room over; back in front it can again (decision 2 of 2026-11-25)
    const { AppState } = require('react-native') as typeof import('react-native');
    AppState.addEventListener('change', state => {
      if (state === 'active' || state === 'background') singleton?.setForeground(state === 'active');
    });
  }
  return singleton;
}

/** Test hook. */
export function setSessionRuntimeForTests(rt: SessionRuntime | null): void {
  singleton = rt;
}
