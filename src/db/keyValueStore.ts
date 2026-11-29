// The async key/value document store the session layer keeps its state in (DM campaign prep, the DM's secret vault, per-peer
// restart state, the Host's live-state snapshot). Defined here, below both: the SQLite implementation is
// src/db/sessionDocRepo.ts, the test double src/session/kv.ts InMemoryKv.
export interface KeyValueStore {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  /** Keys starting with `prefix`, sorted. */
  keys(prefix: string): Promise<string[]>;
}
