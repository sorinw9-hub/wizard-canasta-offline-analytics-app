import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Game, type GameSession, type Player, type WizardGame } from '../src/domain/types';
import { emptyDraft } from '../src/engine/wizard';
import { canon, CloudPersistence, gameProgressOf, mergeById, type CloudEvents, type CollRef, type RemoteChange } from '../src/store/cloudDb';

/* ------------------------------------------------ Nachgebauter Speicher */

type Body = Record<string, unknown>;
interface Snap {
  id: string;
  exists: boolean;
  data(): Body | undefined;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
const freeze = <T>(x: T): T => {
  if (x && typeof x === 'object') {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
};

/** Ein Speicher, mehrere Geräte: letzter Schreiber gewinnt, Änderungen kommen über das Abo an. */
class Server {
  docs = new Map<string, string>();
  devices: Device[] = [];
  writes: string[] = [];
  put(id: string, body: Body) {
    this.docs.set(id, JSON.stringify(body));
  }
  read<T = Body>(id: string): T | undefined {
    const j = this.docs.get(id);
    return j === undefined ? undefined : (JSON.parse(j) as T);
  }
  game(id: string) {
    return this.read<{ game: WizardGame }>(`g_${id}`)?.game;
  }
  broadcast() {
    for (const d of this.devices) d.deliver();
  }
}

class Device implements CollRef {
  streaming = true;
  offline = false;
  reads = 0;
  private next: ((s: { docs: Snap[]; metadata: { fromCache: boolean; hasPendingWrites: boolean } }) => void) | null = null;
  private fail: ((e: unknown) => void) | null = null;
  private objs = new Map<string, { json: string; snap: Snap }>();
  onSnapshot?: CollRef['onSnapshot'];
  constructor(
    private server: Server,
    opts: { legacy?: boolean } = {},
  ) {
    server.devices.push(this);
    if (!opts.legacy)
      this.onSnapshot = (next, error) => {
        this.next = next as typeof this.next;
        this.fail = error ?? null;
        queueMicrotask(() => this.deliver());
        return () => (this.next = null);
      };
  }
  private snaps(): Snap[] {
    const out: Snap[] = [];
    for (const [id, json] of [...this.server.docs].sort(([a], [b]) => a.localeCompare(b))) {
      const old = this.objs.get(id);
      if (old?.json === json) {
        out.push(old.snap);
        continue;
      }
      // Schlüssel absichtlich in anderer Reihenfolge ausliefern: der Abgleich darf daran nicht scheitern
      const src = JSON.parse(json) as Body;
      const body = freeze(Object.fromEntries(Object.entries(src).reverse()));
      const snap: Snap = Object.freeze({ id, exists: true, data: () => body, metadata: { fromCache: false, hasPendingWrites: false } });
      this.objs.set(id, { json, snap });
      out.push(snap);
    }
    return out;
  }
  deliver(meta: Partial<{ fromCache: boolean; docs: Snap[] }> = {}) {
    if (!this.streaming || this.offline || !this.next) return;
    this.next({ docs: meta.docs ?? this.snaps(), metadata: { fromCache: meta.fromCache ?? false, hasPendingWrites: false } });
  }
  kill(code: string) {
    this.fail?.({ code, message: code });
    this.next = null;
  }
  async get() {
    if (this.offline) throw { code: 'unavailable', message: 'offline' };
    return { docs: this.snaps(), metadata: { fromCache: false, hasPendingWrites: false } };
  }
  doc(id: string) {
    const need = () => {
      if (this.offline) throw { code: 'unavailable', message: 'offline' };
    };
    return {
      get: async (): Promise<Snap> => {
        need();
        this.reads++;
        const j = this.server.docs.get(id);
        return { id, exists: j !== undefined, data: () => (j === undefined ? undefined : (JSON.parse(j) as Body)), metadata: { fromCache: false, hasPendingWrites: false } };
      },
      set: async (b: Body) => {
        need();
        this.server.put(id, b);
        this.server.writes.push(id);
        this.server.broadcast();
      },
      delete: async () => {
        need();
        this.server.docs.delete(id);
        this.server.writes.push(`-${id}`);
        this.server.broadcast();
      },
    };
  }
}

/* --------------------------------------------------------------- Daten */

const P = (id: string, name = id): Player => ({ id, name, initials: name.slice(0, 2).toUpperCase(), color: '#338CED', createdAt: 1 });
const S = (id: string, name = id): GameSession => ({ id, name, date: '2026-12-25', createdAt: 1 });
const round = () => ({ bids: [0, 1, 0], tricks: [0, 1, 0], trump: null });
const wiz = (id: string, rounds: number, t: number, status: Game['status'] = 'active'): WizardGame => ({
  id,
  type: 'wizard',
  schema: 1,
  createdAt: 1,
  updatedAt: t,
  finishedAt: status === 'finished' ? t : null,
  status,
  sessionId: null,
  seats: ['a', 'b', 'c'],
  config: { rounds: 20, noEvenBids: true, blindFirstRound: false, trackTrump: false, firstDealer: 0 },
  rounds: Array.from({ length: rounds }, round),
  draft: status === 'finished' ? null : emptyDraft(3),
});

function events() {
  const log = { remote: [] as RemoteChange[], conflict: [] as Game[], sync: [] as boolean[], trouble: [] as string[], slow: 0 };
  const ev: CloudEvents = {
    remote: (c) => void log.remote.push(c),
    conflict: (g) => void log.conflict.push(g),
    sync: (l) => void log.sync.push(l),
    trouble: (m) => void log.trouble.push(m),
    slow: () => void log.slow++,
  };
  return { ev, log };
}

function seeded() {
  const server = new Server();
  server.put('players', { items: [P('a'), P('b'), P('c')] });
  server.put('sessions', { items: [S('s1')] });
  server.put('settings', { value: DEFAULT_SETTINGS });
  server.put('g_g1', { game: wiz('g1', 3, 1000) });
  return server;
}
async function open(server: Server, opts?: { legacy?: boolean }) {
  const dev = new Device(server, opts);
  const { ev, log } = events();
  const p = new CloudPersistence(dev, ev);
  const snap = await p.loadAll();
  return { dev, p, log, snap };
}

beforeEach(() => void vi.useFakeTimers({ now: 1_800_000_000_000 }));
afterEach(() => void vi.useRealTimers());
const tick = (ms = 50) => vi.advanceTimersByTimeAsync(ms);

/* --------------------------------------------------------------- Tests */

describe('Hilfen des Live-Abgleichs', () => {
  it('canon ist unabhängig von Schlüsselreihenfolge und undefined', () => {
    expect(canon({ b: 1, a: { d: [1, { y: 1, x: undefined }], c: 2 } })).toBe(canon({ a: { c: 2, d: [1, { y: 1 }] }, b: 1 }));
    expect(canon([2, 1])).not.toBe(canon([1, 2]));
    expect(canon(undefined)).toBe('null');
  });
  it('mergeById überträgt eigene Zugänge, Änderungen und Löschungen auf den fremden Stand', () => {
    const base = [P('a'), P('b'), P('c')];
    const local = [P('a', 'Anna'), P('b'), P('d')]; // a umbenannt, c gelöscht, d neu
    const remote = [P('a'), P('b', 'Bea'), P('c'), P('e')]; // b umbenannt, e neu
    const m = mergeById(base, local, remote);
    expect(m.map((x) => `${x.id}:${x.name}`).sort()).toEqual(['a:Anna', 'b:Bea', 'd:d', 'e:e']);
  });
  it('gameProgressOf: beendet schlägt laufend, sonst zählen die Runden', () => {
    expect(gameProgressOf(wiz('x', 3, 1, 'finished'))).toBeGreaterThan(gameProgressOf(wiz('x', 19, 1)));
    expect(gameProgressOf(wiz('x', 5, 1))).toBeGreaterThan(gameProgressOf(wiz('x', 4, 9)));
  });
});

describe('Live-Abgleich', () => {
  it('lädt den bestätigten Stand und wartet eine alte Kopie ab', async () => {
    const server = seeded();
    const dev = new Device(server);
    dev.streaming = false;
    const { ev, log } = events();
    const p = new CloudPersistence(dev, ev);
    let snap: Awaited<ReturnType<typeof p.loadAll>> | null = null;
    void p.loadAll().then((s) => (snap = s));
    await tick();
    dev.streaming = true;
    dev.deliver({ fromCache: true, docs: [] });
    await tick();
    expect(snap).toBeNull();
    dev.deliver();
    await tick();
    expect(snap!.games.map((g) => g.id)).toEqual(['g1']);
    expect(snap!.players).toHaveLength(3);
    expect(log.sync).toEqual([true]);
    expect(log.remote).toEqual([]);
  });

  it('meldet langsames Laden, ohne aufzugeben', async () => {
    const server = seeded();
    const dev = new Device(server);
    dev.streaming = false;
    const { ev, log } = events();
    const p = new CloudPersistence(dev, ev);
    let ok = false;
    void p.loadAll().then(() => (ok = true));
    await tick(10_500);
    expect(log.slow).toBe(1);
    expect(ok).toBe(false);
    dev.streaming = true;
    dev.deliver();
    await tick();
    expect(ok).toBe(true);
  });

  it('eigene Schreibvorgänge lösen keine fremde Änderung aus', async () => {
    const server = seeded();
    const { p, log, dev } = await open(server);
    await p.put('games', wiz('g1', 4, 2000));
    await p.put('players', P('d'));
    await p.putSettings({ ...DEFAULT_SETTINGS, eloK: 40 });
    dev.deliver();
    await tick(20_000);
    dev.deliver();
    expect(server.game('g1')!.rounds).toHaveLength(4);
    expect(log.remote).toEqual([]);
    expect(log.conflict).toEqual([]);
  });

  it('übernimmt Änderungen, neue und gelöschte Partien von einem anderen Gerät', async () => {
    const server = seeded();
    const A = await open(server);
    const B = await open(server);
    await B.p.put('games', wiz('g1', 4, 2000));
    await B.p.put('games', wiz('g2', 1, 2100));
    expect(A.log.remote.flatMap((c) => c.games.map((g) => `${g.id}:${(g as WizardGame).rounds.length}`))).toEqual(['g1:4', 'g2:1']);
    await B.p.remove('games', 'g1');
    expect(A.log.remote.flatMap((c) => c.removed)).toEqual(['g1']);
    await B.p.put('players', P('d', 'Dora'));
    expect(A.log.remote.at(-1)!.players!.map((x) => x.id)).toContain('d');
    expect(B.log.remote).toEqual([]);
  });

  it('ein alter Tab überschreibt keine weitergespielte Partie', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.streaming = false; // Tab liegt im Hintergrund, das Abo schläft
    server.put('g_g1', { game: wiz('g1', 12, 9000, 'finished') });
    await tick(60_000);
    A.p.resumed(); // zurück im Vordergrund, bevor das Abo nachgeliefert hat
    await A.p.put('games', { ...wiz('g1', 3, 9500), draft: { ...emptyDraft(3), bids: [1, null, null] } });
    expect(server.game('g1')!.rounds).toHaveLength(12);
    expect(server.game('g1')!.status).toBe('finished');
    expect(A.log.conflict).toHaveLength(1);
    expect((A.log.conflict[0] as WizardGame).rounds).toHaveLength(12);
    expect(server.writes).toEqual([]);
    // Danach ist der Stand bekannt: die nächste Eingabe wird normal gespeichert
    await A.p.put('games', { ...wiz('g1', 12, 9900, 'finished'), endedEarly: true });
    expect(server.game('g1')!.endedEarly).toBe(true);
  });

  it('verwirft auch die inzwischen nachgeschobene Eingabe auf dem alten Stand', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.streaming = false;
    server.put('g_g1', { game: wiz('g1', 7, 9000) });
    await tick(1000);
    A.p.resumed();
    const first = A.p.put('games', wiz('g1', 3, 9500));
    const second = A.p.put('games', wiz('g1', 4, 9600));
    await Promise.all([first, second]);
    expect(server.game('g1')!.rounds).toHaveLength(7);
    expect(A.log.conflict).toHaveLength(1);
  });

  it('eine weiter gespielte eigene Fassung (z. B. offline) wird gespeichert', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.streaming = false;
    server.put('g_g1', { game: wiz('g1', 5, 9000) });
    await tick(1000);
    A.p.resumed();
    await A.p.put('games', wiz('g1', 8, 9500));
    expect(server.game('g1')!.rounds).toHaveLength(8);
    expect(A.log.conflict).toEqual([]);
  });

  it('prüft nur nach der Rückkehr in den Vordergrund, nicht bei jeder Eingabe', async () => {
    const server = seeded();
    const A = await open(server);
    await A.p.put('games', wiz('g1', 4, 2000));
    expect(A.dev.reads).toBe(0);
    await tick(1000);
    A.dev.streaming = false;
    A.p.resumed();
    await A.p.put('games', wiz('g1', 5, 3000));
    await A.p.put('games', wiz('g1', 6, 4000));
    expect(A.dev.reads).toBe(1);
    expect(server.game('g1')!.rounds).toHaveLength(6);
  });

  it('gleichzeitig angelegte Spieler gehen nicht verloren', async () => {
    const server = seeded();
    const A = await open(server);
    const B = await open(server);
    A.dev.streaming = false;
    await B.p.put('players', P('x', 'Xaver'));
    await A.p.put('players', P('y', 'Yvonne'));
    expect(server.read<{ items: Player[] }>('players')!.items.map((p) => p.id).sort()).toEqual(['a', 'b', 'c', 'x', 'y']);
    expect(A.log.remote.at(-1)!.players!.map((p) => p.id)).toContain('x');
    // Löschen bleibt Löschen
    await A.p.remove('players', 'b');
    expect(server.read<{ items: Player[] }>('players')!.items.map((p) => p.id).sort()).toEqual(['a', 'c', 'x', 'y']);
  });

  it('ignoriert eine verspätet zugestellte eigene ältere Fassung', async () => {
    const server = seeded();
    const A = await open(server);
    await A.p.put('games', wiz('g1', 4, 2000));
    A.dev.streaming = false;
    await A.p.put('games', wiz('g1', 5, 3000));
    const late: Snap = { id: 'g_g1', exists: true, data: () => ({ game: wiz('g1', 4, 2000) }), metadata: { fromCache: false, hasPendingWrites: false } };
    const rest = (await A.dev.get()).docs.filter((d) => d.id !== 'g_g1');
    A.dev.streaming = true;
    A.dev.deliver({ docs: [...rest, late] });
    expect(A.log.remote).toEqual([]);
    // Lange danach ist derselbe Inhalt eine echte Änderung (z. B. Backup auf einem anderen Gerät eingespielt)
    await tick(30_000);
    A.dev.deliver({ docs: [...rest, { ...late }] });
    expect(A.log.remote.flatMap((c) => c.games)).toHaveLength(1);
  });

  it('überschneiden sich zwei Schreibvorgänge, zeigen am Ende beide Geräte denselben Stand', async () => {
    const server = seeded();
    const A = await open(server);
    // Während A schreibt, kommt eine fremde Fassung dazwischen und bleibt am Ende stehen
    const doc = A.dev.doc.bind(A.dev);
    A.dev.doc = (id) => {
      const d = doc(id);
      return id === 'g_g1'
        ? {
            ...d,
            set: async (b) => {
              await d.set(b);
              server.put('g_g1', { game: wiz('g1', 8, 7000) });
              server.broadcast();
            },
          }
        : d;
    };
    await A.p.put('games', wiz('g1', 4, 2000));
    await tick();
    expect(A.log.remote.flatMap((c) => c.games.map((g) => (g as WizardGame).rounds.length))).toEqual([8]);
  });

  it('ein plötzlich leerer Speicher gilt als Verbindungsproblem, nicht als Löschung', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.deliver({ docs: [] });
    expect(A.log.remote).toEqual([]);
    expect(A.log.sync.at(-1)).toBe(false);
  });

  it('nach dem Ende des Abos wird vor jedem Schreiben nachgesehen', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.kill('resource_exhausted');
    expect(A.log.sync.at(-1)).toBe(false);
    server.put('g_g1', { game: wiz('g1', 9, 9000) });
    await A.p.put('games', wiz('g1', 4, 9500));
    expect(server.game('g1')!.rounds).toHaveLength(9);
    expect(A.log.conflict).toHaveLength(1);
  });

  it('ohne Netz bleibt die Eingabe erhalten und wird nachgespeichert (nur der jüngste Stand)', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.offline = true;
    const w1 = A.p.put('games', wiz('g1', 4, 2000));
    await tick(5000);
    expect(A.log.trouble.length).toBeGreaterThan(0);
    const w2 = A.p.put('games', wiz('g1', 5, 3000));
    await tick(20_000);
    expect(server.writes).toEqual([]);
    A.dev.offline = false;
    A.p.resumed(); // Netz wieder da
    await tick(100);
    await Promise.all([w1, w2]);
    expect(server.game('g1')!.rounds).toHaveLength(5);
    expect(server.writes).toEqual(['g_g1']);
    expect(A.log.conflict).toEqual([]);
  });

  it('dauerhafte Fehler werden gemeldet statt endlos wiederholt', async () => {
    const server = seeded();
    const A = await open(server);
    A.dev.doc = () => ({ get: async () => ({ id: 'x', exists: false, data: () => undefined, metadata: { fromCache: false, hasPendingWrites: false } }), set: async () => Promise.reject({ code: 'invalid_argument', message: 'x' }), delete: async () => {} });
    await expect(A.p.put('games', wiz('g1', 4, 2000))).rejects.toThrow(/nur lesen/);
  });

  it('Import ersetzt bewusst alles, auch neuere Fassungen', async () => {
    const server = seeded();
    const A = await open(server);
    server.put('g_g1', { game: wiz('g1', 9, 9000) });
    server.put('g_g3', { game: wiz('g3', 2, 9000) });
    A.dev.deliver();
    A.p.resumed();
    await A.p.replaceAll({ players: [P('a')], sessions: [], games: [wiz('g1', 1, 500)], settings: DEFAULT_SETTINGS });
    expect(server.game('g1')!.rounds).toHaveLength(1);
    expect(server.docs.has('g_g3')).toBe(false);
    expect(server.read<{ items: Player[] }>('players')!.items).toHaveLength(1);
  });

  it('funktioniert auch ohne Abo (ältere Laufzeit)', async () => {
    const server = seeded();
    const A = await open(server, { legacy: true });
    expect(A.snap.games).toHaveLength(1);
    await A.p.put('games', wiz('g1', 4, 2000));
    expect(server.game('g1')!.rounds).toHaveLength(4);
    server.put('g_g1', { game: wiz('g1', 10, 9000) });
    await A.p.put('games', wiz('g1', 5, 9500));
    expect(server.game('g1')!.rounds).toHaveLength(10);
  });
});
