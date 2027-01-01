import { readSettings } from '../domain/settings';
import { DB_NAME, DB_VERSION, DEFAULT_SETTINGS, type DataSnapshot, type Game, type GameSession, type Player, type Settings } from '../domain/types';

type StoreName = 'players' | 'sessions' | 'games' | 'meta';

export interface Persistence {
  kind: 'indexeddb' | 'memory' | 'cloud';
  loadAll(): Promise<DataSnapshot>;
  put(store: 'players', v: Player): Promise<void>;
  put(store: 'sessions', v: GameSession): Promise<void>;
  put(store: 'games', v: Game): Promise<void>;
  putSettings(s: Settings): Promise<void>;
  remove(store: Exclude<StoreName, 'meta'>, id: string): Promise<void>;
  replaceAll(s: DataSnapshot): Promise<void>;
  bulk(ops: { store: Exclude<StoreName, 'meta'>; put?: Player | GameSession | Game; del?: string }[]): Promise<void>;
}

const req = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

const done = (tx: IDBTransaction) =>
  new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onabort = () => rej(tx.error ?? new Error('Transaktion abgebrochen'));
    tx.onerror = () => rej(tx.error);
  });

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = (ev) => {
      const db = r.result;
      // Schema-Migrationen pro Version (v0 → v1: initiale Stores)
      if (ev.oldVersion < 1) {
        db.createObjectStore('players', { keyPath: 'id' });
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('games', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('IndexedDB blockiert'));
  });
}

class IdbPersistence implements Persistence {
  kind = 'indexeddb' as const;
  constructor(private db: IDBDatabase) {}
  async loadAll(): Promise<DataSnapshot> {
    const tx = this.db.transaction(['players', 'sessions', 'games', 'meta'], 'readonly');
    const [players, sessions, games, meta] = await Promise.all([
      req(tx.objectStore('players').getAll() as IDBRequest<Player[]>),
      req(tx.objectStore('sessions').getAll() as IDBRequest<GameSession[]>),
      req(tx.objectStore('games').getAll() as IDBRequest<Game[]>),
      req(tx.objectStore('meta').get('settings') as IDBRequest<{ key: string; value: Settings } | undefined>),
    ]);
    return { players, sessions, games, settings: readSettings(meta?.value) };
  }
  async put(store: Exclude<StoreName, 'meta'>, v: Player | GameSession | Game): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).put(v);
    await done(tx);
  }
  async putSettings(s: Settings): Promise<void> {
    const tx = this.db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key: 'settings', value: s });
    await done(tx);
  }
  async remove(store: Exclude<StoreName, 'meta'>, id: string): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await done(tx);
  }
  async bulk(ops: { store: Exclude<StoreName, 'meta'>; put?: Player | GameSession | Game; del?: string }[]): Promise<void> {
    if (!ops.length) return;
    const tx = this.db.transaction(['players', 'sessions', 'games'], 'readwrite');
    for (const op of ops) {
      if (op.put) tx.objectStore(op.store).put(op.put);
      if (op.del) tx.objectStore(op.store).delete(op.del);
    }
    await done(tx);
  }
  async replaceAll(s: DataSnapshot): Promise<void> {
    const tx = this.db.transaction(['players', 'sessions', 'games', 'meta'], 'readwrite');
    for (const n of ['players', 'sessions', 'games'] as const) tx.objectStore(n).clear();
    for (const p of s.players) tx.objectStore('players').put(p);
    for (const x of s.sessions) tx.objectStore('sessions').put(x);
    for (const g of s.games) tx.objectStore('games').put(g);
    tx.objectStore('meta').put({ key: 'settings', value: s.settings });
    await done(tx);
  }
}

/** Fallback (z. B. privater Modus): Daten leben nur im Speicher – UI warnt sichtbar. */
class MemoryPersistence implements Persistence {
  kind = 'memory' as const;
  async loadAll(): Promise<DataSnapshot> {
    return { players: [], sessions: [], games: [], settings: { ...DEFAULT_SETTINGS } };
  }
  async put(): Promise<void> {}
  async putSettings(): Promise<void> {}
  async remove(): Promise<void> {}
  async bulk(): Promise<void> {}
  async replaceAll(): Promise<void> {}
}

export async function openPersistence(): Promise<Persistence> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('kein IndexedDB');
    const db = await Promise.race([
      openDb(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('IndexedDB Timeout')), 4000)),
    ]);
    return new IdbPersistence(db);
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar – Speicher-Fallback', e);
    return new MemoryPersistence();
  }
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}
