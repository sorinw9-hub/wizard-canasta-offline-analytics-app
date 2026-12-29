/**
 * Persistenz im Claude-Artefakt-Viewer: privater Bereich `data/users/<id>/` der db-Capability
 * (für niemanden sonst lesbar, auch nicht für den Owner).
 * Layout: Dokument `players` {items}, `sessions` {items}, `settings` {value}, je Partie `g_<id>` {game}.
 * Regeln der Plattform: höchstens ein Schreibvorgang gleichzeitig je Dokument, nur bei Änderung,
 * Bursts werden zusammengefasst (der jüngste Stand gewinnt).
 *
 * Live-Abgleich: Ein einziges Abo auf den Bereich lädt den Bestand und meldet danach Änderungen anderer
 * Geräte und Tabs. Der Speicher selbst kennt keine Transaktionen (der letzte Schreiber gewinnt), deshalb gilt:
 * – Aus dem Abo heraus wird nie geschrieben, eigene laufende Schreibvorgänge haben Vorrang.
 * – War die App im Hintergrund, wird vor dem ersten Schreiben je Partie nachgesehen, ob es inzwischen eine
 *   neuere Fassung gibt. Ein alter offener Tab überschreibt so keine weitergespielte Partie.
 * – Spieler- und Spielabend-Listen werden vor jedem Schreiben mit dem gespeicherten Stand zusammengeführt.
 * – Fällt die Verbindung aus, bleiben Eingaben in der Warteschlange und werden automatisch nachgespeichert.
 */
import { DEFAULT_SETTINGS, type DataSnapshot, type Game, type GameSession, type Player, type Settings } from '../domain/types';
import type { Persistence } from './db';
import { errorCode, probeCapability, within } from './runtime';

type Body = Record<string, unknown>;
interface SnapMeta {
  fromCache?: boolean;
  hasPendingWrites?: boolean;
}
interface DocSnap {
  id: string;
  exists: boolean;
  data(): Body | undefined;
  metadata?: SnapMeta;
}
interface QuerySnap {
  docs: DocSnap[];
  metadata?: SnapMeta;
}
interface DocRef {
  get?(): Promise<DocSnap>;
  set(data: Body): Promise<void>;
  delete(): Promise<void>;
}
export interface CollRef {
  doc(id: string): DocRef;
  get(): Promise<QuerySnap>;
  onSnapshot?(next: (s: QuerySnap) => void, error?: (e: unknown) => void): () => void;
}
interface DbNs {
  collection(path: string): CollRef;
}
interface UserNs {
  id(): Promise<string | null>;
}

/** Änderungen von einem anderen Gerät oder Tab */
export interface RemoteChange {
  players?: Player[];
  sessions?: GameSession[];
  settings?: Settings;
  games: Game[];
  /** IDs gelöschter Partien */
  removed: string[];
}

export interface CloudEvents {
  remote(c: RemoteChange): void;
  /** Eine eigene Eingabe traf auf eine neuere Fassung der Partie: Die neuere gilt. */
  conflict(newer: Game): void;
  /** live = Änderungen anderer Geräte kommen automatisch an */
  sync(live: boolean): void;
  /** Speichern hakt gerade; Eingaben bleiben erhalten und werden erneut versucht */
  trouble(message: string): void;
  /** Laden dauert ungewöhnlich lange (es wird weiter gewartet) */
  slow(): void;
}

type Op = (() => Body) | null; // null = löschen
interface Waiter {
  res: () => void;
  rej: (e: unknown) => void;
}
interface Job {
  op: Op;
  waiters: Waiter[];
  /** bewusstes Ersetzen (Import, Alles löschen): ohne Abgleich mit dem gespeicherten Stand */
  force: boolean;
}

const LOAD_TIMEOUT = 10_000;
const MAX_PARALLEL = 4;
/** So lange nach einem eigenen Schreibvorgang gelten ältere bekannte Fassungen als verspätete Zustellung. */
const LATE_MS = 10_000;
const PAST_LIMIT = 12;
const OFFLINE_TEXT = 'Keine Verbindung zum Claude-Speicher. Deine Eingaben bleiben hier und werden automatisch nachgespeichert – App bitte offen lassen.';
const PERMANENT = new Set(['invalid_argument', 'quota_exceeded', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error']);
const gameKey = (id: string) => `g_${id.replace(/[^A-Za-z0-9_\-.~:@+]/g, '_')}`;

function asError(e: unknown): Error {
  const code = errorCode(e);
  if (code === 'quota_exceeded') return new Error('Claude-Speicher voll – bitte Backup exportieren und alte Partien löschen');
  if (code === 'invalid_argument') return new Error('Keine Schreibberechtigung für diese Ansicht (nur lesen)');
  if (code === 'revoked' || code === 'not_granted') return new Error('Verbindung zum Claude-Speicher verloren – bitte Backup exportieren');
  if (code) return new Error(`Claude-Speicher: ${code}`);
  return e instanceof Error ? e : new Error(String(e));
}

/** Kanonisches JSON (Schlüssel sortiert, undefined entfernt): gleiche Daten ergeben immer denselben Text. */
export function canon(x: unknown): string {
  return (
    JSON.stringify(x, (_k, v: unknown) => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
      const o = v as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(o).sort()) if (o[k] !== undefined) out[k] = o[k];
      return out;
    }) ?? 'null'
  );
}

/** Drei-Wege-Zusammenführung einer Liste nach ID: eigene Änderungen (base → local) auf den fremden Stand übertragen. */
export function mergeById<T extends { id: string }>(base: readonly T[], local: readonly T[], remote: readonly T[]): T[] {
  const was = new Map(base.map((x) => [x.id, canon(x)]));
  const mine = new Set(local.map((x) => x.id));
  const out = new Map(remote.map((x) => [x.id, x]));
  for (const x of local) if (was.get(x.id) !== canon(x)) out.set(x.id, x);
  for (const x of base) if (!mine.has(x.id)) out.delete(x.id);
  return [...out.values()];
}

/** Spielfortschritt: beendet schlägt laufend, sonst zählt die Zahl der Runden bzw. Hände. */
export const gameProgressOf = (g: Game): number => (g.status === 'finished' ? 1e6 : 0) + (g.type === 'wizard' ? g.rounds.length : g.hands.length);

const NO_EVENTS: CloudEvents = { remote: () => {}, conflict: () => {}, sync: () => {}, trouble: () => {}, slow: () => {} };

export class CloudPersistence implements Persistence {
  kind = 'cloud' as const;
  private players = new Map<string, Player>();
  private sessions = new Map<string, GameSession>();
  /** Dokument-Schlüssel → Partie-ID */
  private gameIds = new Map<string, string>();
  private queue = new Map<string, Job>();
  private busy = new Set<string>();
  private active = 0;
  private slots: (() => void)[] = [];
  private wakers = new Set<() => void>();

  /** Zuletzt bekannter gespeicherter Stand je Dokument (kanonisches JSON) und seine Vorgänger */
  private base = new Map<string, string>();
  private past = new Map<string, string[]>();
  private wroteAt = new Map<string, number>();
  private seen = new Map<string, DocSnap>();
  /** Inhalt, der gerade geschrieben wird */
  private flight = new Map<string, string>();
  /** Fremde Fassung während eines eigenen Schreibvorgangs gesehen → danach nachlesen */
  private recheck = new Set<string>();
  /** Abo läuft */
  private live = false;
  private unsubscribe: (() => void) | null = null;
  /** letzter vom Speicher bestätigter Gesamtstand, letzte Einzelprüfung je Dokument, letzte Rückkehr in den Vordergrund */
  private confirmedAt = 0;
  private checkedAt = new Map<string, number>();
  private frontAt = 0;

  constructor(
    private col: CollRef,
    private events: CloudEvents = NO_EVENTS,
  ) {
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.resumed();
      });
    if (typeof window !== 'undefined') window.addEventListener?.('online', () => this.resumed());
  }

  /** App ist zurück (Vordergrund, Netz): Partien vor dem nächsten Schreiben prüfen, Wartendes sofort versuchen. */
  resumed() {
    this.frontAt = Date.now();
    for (const w of [...this.wakers]) w();
  }

  close() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.live = false;
  }

  /* ------------------------------------------------------------- Laden */

  /** Bestand aus Dokumenten aufbauen (und merken, was gespeichert ist). */
  private ingest(docs: readonly DocSnap[]): DataSnapshot {
    const games: Game[] = [];
    let settings: Settings = { ...DEFAULT_SETTINGS };
    for (const d of docs) {
      if (!d.exists) continue;
      const body = d.data() ?? {};
      this.seen.set(d.id, d);
      this.base.set(d.id, canon(body));
      if (d.id === 'players' && Array.isArray(body.items)) for (const p of body.items as Player[]) this.players.set(p.id, p);
      else if (d.id === 'sessions' && Array.isArray(body.items)) for (const s of body.items as GameSession[]) this.sessions.set(s.id, s);
      else if (d.id === 'settings' && body.value && typeof body.value === 'object') settings = { ...DEFAULT_SETTINGS, ...(body.value as Partial<Settings>) };
      else if (d.id.startsWith('g_') && body.game && typeof body.game === 'object') {
        games.push(body.game as Game);
        this.gameIds.set(d.id, (body.game as Game).id);
      }
    }
    this.confirmedAt = Date.now();
    return { players: [...this.players.values()], sessions: [...this.sessions.values()], games, settings };
  }

  private async readOnce(): Promise<DataSnapshot> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const snap = await Promise.race([
      this.col.get(),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error('Claude-Speicher antwortet nicht')), LOAD_TIMEOUT);
      }),
    ]).finally(() => clearTimeout(timer));
    return this.ingest(snap.docs);
  }

  /** Lädt den Bestand und abonniert ihn (einmal je Seitenaufruf). */
  loadAll(): Promise<DataSnapshot> {
    const subscribe = this.col.onSnapshot;
    if (typeof subscribe !== 'function') return this.readOnce();
    return new Promise<DataSnapshot>((resolve, reject) => {
      let loaded = false;
      let cached: QuerySnap | null = null;
      const finish = (s: DataSnapshot) => {
        loaded = true;
        clearTimeout(timer);
        resolve(s);
      };
      const timer = setTimeout(() => {
        if (loaded) return;
        this.events.slow();
        // Nur eine unbestätigte Kopie da: direkt lesen, notfalls mit der Kopie arbeiten (Schreiben prüft dann nach)
        if (cached) {
          const copy = cached;
          this.readOnce().then(
            (s) => !loaded && finish(s),
            () => !loaded && finish(this.ingest(copy.docs)),
          );
        }
      }, LOAD_TIMEOUT);
      this.unsubscribe = subscribe.call(
        this.col,
        (snap) => {
          if (loaded) {
            this.live = true;
            this.onSnap(snap);
          } else if (snap.metadata?.fromCache) cached = snap;
          else {
            this.live = true;
            finish(this.ingest(snap.docs));
            this.events.sync(true);
          }
        },
        (e) => {
          this.live = false;
          this.events.sync(false);
          if (loaded) return;
          clearTimeout(timer);
          if (PERMANENT.has(errorCode(e) ?? '')) reject(asError(e));
          else this.readOnce().then(finish, reject);
        },
      );
    });
  }

  /* ----------------------------------------------- Änderungen von außen */

  private pending = (key: string) => this.queue.has(key) || this.busy.has(key);

  private remember(key: string, json: string | null) {
    const old = this.base.get(key);
    if (old !== undefined && old !== json) this.past.set(key, [...(this.past.get(key) ?? []), old].slice(-PAST_LIMIT));
    if (json === null) this.base.delete(key);
    else this.base.set(key, json);
  }

  /** Kurz nach eigenem Schreiben kann noch eine ältere Fassung eintreffen – die ist keine fremde Änderung. */
  private isLate(key: string, json: string): boolean {
    return Date.now() - (this.wroteAt.get(key) ?? 0) < LATE_MS && !!this.past.get(key)?.includes(json);
  }

  private onSnap(snap: QuerySnap) {
    if (snap.metadata?.fromCache) return;
    // Alles auf einmal verschwunden: Zugriff verloren, nicht gelöscht („Alles löschen“ lässt drei Dokumente stehen)
    if (!snap.docs.length && this.base.size > 0) {
      this.events.sync(false);
      return;
    }
    this.confirmedAt = Date.now();
    this.events.sync(true);
    const change: RemoteChange = { games: [], removed: [] };
    const present = new Set<string>();
    for (const d of snap.docs) {
      if (!d.exists) continue;
      present.add(d.id);
      if (this.seen.get(d.id) === d) continue;
      this.seen.set(d.id, d);
      if (d.metadata?.hasPendingWrites) continue;
      if (!this.pending(d.id)) this.take(d.id, d.data() ?? {}, change);
      else if (canon(d.data() ?? {}) !== this.flight.get(d.id)) this.recheck.add(d.id);
    }
    for (const key of [...this.base.keys()]) {
      if (present.has(key) || this.pending(key)) continue;
      this.remember(key, null);
      this.seen.delete(key);
      const id = this.gameIds.get(key);
      if (id !== undefined) {
        this.gameIds.delete(key);
        change.removed.push(id);
      }
    }
    this.emit(change);
  }

  private take(key: string, body: Body, change: RemoteChange) {
    const json = canon(body);
    if (json === this.base.get(key) || this.isLate(key, json)) return;
    this.remember(key, json);
    if (key === 'players' && Array.isArray(body.items)) {
      this.players = new Map((body.items as Player[]).map((x) => [x.id, x]));
      change.players = [...this.players.values()];
    } else if (key === 'sessions' && Array.isArray(body.items)) {
      this.sessions = new Map((body.items as GameSession[]).map((x) => [x.id, x]));
      change.sessions = [...this.sessions.values()];
    } else if (key === 'settings' && body.value && typeof body.value === 'object') change.settings = { ...DEFAULT_SETTINGS, ...(body.value as Partial<Settings>) };
    else if (key.startsWith('g_') && body.game && typeof body.game === 'object') {
      const g = body.game as Game;
      this.gameIds.set(key, g.id);
      change.games.push(g);
    }
  }

  private emit(c: RemoteChange) {
    if (c.games.length || c.removed.length || c.players || c.sessions || c.settings) this.events.remote(c);
  }

  /** Nach einem eigenen Schreibvorgang, der sich mit einer fremden Änderung überschnitt: wahren Stand nachlesen. */
  private async verify(key: string) {
    try {
      const cur = await this.col.doc(key).get?.();
      if (!cur?.exists || cur.metadata?.fromCache || this.pending(key)) return;
      const change: RemoteChange = { games: [], removed: [] };
      this.take(key, cur.data() ?? {}, change);
      this.emit(change);
    } catch {
      /* der nächste Stand kommt über das Abo */
    }
  }

  /* -------------------------------------------------- Schreib-Warteschlange */

  private async slot(): Promise<void> {
    if (this.active < MAX_PARALLEL) {
      this.active++;
      return;
    }
    await new Promise<void>((r) => this.slots.push(r));
    this.active++;
  }
  private release() {
    this.active--;
    this.slots.shift()?.();
  }

  private pause(ms: number): Promise<void> {
    return new Promise((res) => {
      const done = () => {
        clearTimeout(t);
        this.wakers.delete(done);
        res();
      };
      const t = setTimeout(done, ms);
      this.wakers.add(done);
    });
  }

  private schedule(key: string, op: Op, force = false): Promise<void> {
    return new Promise<void>((res, rej) => {
      const cur = this.queue.get(key);
      if (cur) {
        cur.op = op;
        cur.force ||= force;
        cur.waiters.push({ res, rej });
      } else this.queue.set(key, { op, waiters: [{ res, rej }], force });
      void this.pump(key);
    });
  }

  private nextJob(key: string): Job | undefined {
    const j = this.queue.get(key);
    this.queue.delete(key);
    return j;
  }

  private async pump(key: string) {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    let tries = 0;
    try {
      for (let job = this.nextJob(key); job; job = this.nextJob(key)) {
        try {
          await this.exec(key, job);
          tries = 0;
          for (const w of job.waiters) w.res();
        } catch (e) {
          const code = errorCode(e);
          tries++;
          if (!PERMANENT.has(code ?? '') && (code !== null || tries <= 5)) {
            // Vorübergehend: zurück in die Warteschlange (eine neuere Eingabe geht vor) und später erneut versuchen
            const newer = this.queue.get(key);
            if (newer) {
              newer.waiters.unshift(...job.waiters);
              newer.force ||= job.force;
            } else this.queue.set(key, job);
            if (tries >= 2) this.events.trouble(OFFLINE_TEXT);
            await this.pause(tries === 1 ? 400 + Math.random() * 900 : Math.min(30_000, 1500 * 2 ** (tries - 2)));
            continue;
          }
          const err = asError(e);
          for (const w of job.waiters) w.rej(err);
        }
      }
    } finally {
      this.busy.delete(key);
      if (this.recheck.delete(key)) void this.verify(key);
    }
  }

  /** Muss vor dem Schreiben nachgesehen werden, ob es eine neuere Fassung gibt? */
  private mustCheck(key: string): boolean {
    if (!this.base.has(key)) return false; // neues Dokument
    return !this.live || Math.max(this.confirmedAt, this.checkedAt.get(key) ?? 0) < this.frontAt;
  }

  private async exec(key: string, job: Job) {
    await this.slot();
    try {
      const ref = this.col.doc(key);
      const { op } = job;
      if (op === null) {
        await ref.delete();
        this.remember(key, null);
        this.seen.delete(key);
        this.wroteAt.set(key, Date.now());
        return;
      }
      if (!job.force && ref.get) {
        if (key === 'players' || key === 'sessions') await this.mergeList(key, ref);
        else if (key.startsWith('g_') && this.mustCheck(key) && (await this.superseded(key, ref, op().game as Game))) return;
      }
      const body = op();
      const json = canon(body);
      this.flight.set(key, json);
      await ref.set(body);
      this.remember(key, json);
      this.wroteAt.set(key, Date.now());
    } finally {
      this.flight.delete(key);
      this.release();
    }
  }

  /** Fremde Zugänge und Änderungen in die eigene Liste übernehmen, bevor sie als Ganzes geschrieben wird. */
  private async mergeList(key: 'players' | 'sessions', ref: DocRef) {
    const cur = await ref.get!();
    const known = this.base.get(key);
    const items = cur.data()?.items;
    if (!cur.exists || cur.metadata?.fromCache || known === undefined || !Array.isArray(items) || canon(cur.data()) === known) return;
    const was = (JSON.parse(known) as { items?: unknown[] }).items ?? [];
    this.remember(key, canon(cur.data()));
    if (key === 'players') {
      this.players = new Map(mergeById(was as Player[], [...this.players.values()], items as Player[]).map((x) => [x.id, x]));
      this.events.remote({ games: [], removed: [], players: [...this.players.values()] });
    } else {
      this.sessions = new Map(mergeById(was as GameSession[], [...this.sessions.values()], items as GameSession[]).map((x) => [x.id, x]));
      this.events.remote({ games: [], removed: [], sessions: [...this.sessions.values()] });
    }
  }

  /**
   * Gibt es eine fremde Fassung, die mindestens so weit gespielt ist wie die eigene? Dann gilt sie: Die eigene
   * Eingabe beruhte auf einem alten Stand. Ist die eigene Fassung weiter (z. B. offline gespielt), wird sie geschrieben.
   */
  private async superseded(key: string, ref: DocRef, mine: Game): Promise<boolean> {
    const cur = await ref.get!();
    if (cur.metadata?.fromCache) return false;
    this.checkedAt.set(key, Date.now());
    const theirs = cur.data()?.game as Game | undefined;
    if (!cur.exists || !theirs || typeof theirs !== 'object') return false;
    const json = canon(cur.data());
    if (json === this.base.get(key) || this.isLate(key, json)) return false;
    if (gameProgressOf(mine) > gameProgressOf(theirs)) return false;
    this.remember(key, json);
    const queued = this.nextJob(key);
    this.events.conflict(theirs);
    for (const w of queued?.waiters ?? []) w.res();
    return true;
  }

  private writePlayers = (force = false) => this.schedule('players', () => ({ items: [...this.players.values()] }), force);
  private writeSessions = (force = false) => this.schedule('sessions', () => ({ items: [...this.sessions.values()] }), force);
  private writeGame(g: Game, force = false) {
    const k = gameKey(g.id);
    this.gameIds.set(k, g.id);
    return this.schedule(k, () => ({ game: g }), force);
  }
  private deleteGame(id: string) {
    const k = gameKey(id);
    this.gameIds.delete(k);
    return this.schedule(k, null);
  }

  /* ---------------------------------------------------- Persistence-API */

  put(store: 'players', v: Player): Promise<void>;
  put(store: 'sessions', v: GameSession): Promise<void>;
  put(store: 'games', v: Game): Promise<void>;
  put(store: 'players' | 'sessions' | 'games', v: Player | GameSession | Game): Promise<void> {
    if (store === 'players') {
      this.players.set(v.id, v as Player);
      return this.writePlayers();
    }
    if (store === 'sessions') {
      this.sessions.set(v.id, v as GameSession);
      return this.writeSessions();
    }
    return this.writeGame(v as Game);
  }
  putSettings(s: Settings): Promise<void> {
    return this.schedule('settings', () => ({ value: s }));
  }
  remove(store: 'players' | 'sessions' | 'games', id: string): Promise<void> {
    if (store === 'players') {
      this.players.delete(id);
      return this.writePlayers();
    }
    if (store === 'sessions') {
      this.sessions.delete(id);
      return this.writeSessions();
    }
    return this.deleteGame(id);
  }
  async bulk(ops: { store: 'players' | 'sessions' | 'games'; put?: Player | GameSession | Game; del?: string }[]): Promise<void> {
    const jobs: Promise<void>[] = [];
    let p = false;
    let s = false;
    for (const op of ops) {
      if (op.store === 'players') {
        if (op.put) this.players.set(op.put.id, op.put as Player);
        if (op.del) this.players.delete(op.del);
        p = true;
      } else if (op.store === 'sessions') {
        if (op.put) this.sessions.set(op.put.id, op.put as GameSession);
        if (op.del) this.sessions.delete(op.del);
        s = true;
      } else {
        if (op.put) jobs.push(this.writeGame(op.put as Game));
        if (op.del) jobs.push(this.deleteGame(op.del));
      }
    }
    if (p) jobs.push(this.writePlayers());
    if (s) jobs.push(this.writeSessions());
    await Promise.all(jobs);
  }
  async replaceAll(snap: DataSnapshot): Promise<void> {
    const keep = new Set(snap.games.map((g) => gameKey(g.id)));
    const stale = [...this.gameIds.keys()].filter((k) => !keep.has(k));
    this.players = new Map(snap.players.map((x) => [x.id, x]));
    this.sessions = new Map(snap.sessions.map((x) => [x.id, x]));
    const jobs: Promise<void>[] = [this.writePlayers(true), this.writeSessions(true), this.putSettings(snap.settings)];
    for (const k of stale) {
      this.gameIds.delete(k);
      jobs.push(this.schedule(k, null));
    }
    for (const g of snap.games) jobs.push(this.writeGame(g, true));
    await Promise.all(jobs);
  }
}

/**
 * Öffnet den privaten Claude-Speicher.
 * – null: Diese Ansicht bietet ihn nicht (abgemeldet, keine Identität) → IndexedDB übernimmt.
 * – 'failed': Es gibt ihn, aber er ließ sich nicht lesen → nicht stillschweigend leer starten, sondern nachfragen.
 */
export async function openCloudPersistence(events: CloudEvents): Promise<{ p: Persistence; snap: DataSnapshot } | null | 'failed'> {
  const [db, user] = await Promise.all([probeCapability<DbNs>('db'), probeCapability<UserNs>('user')]);
  if (db === null || user === null) return null;
  if (!db || !user) return 'failed';
  let id: string | null | undefined;
  try {
    id = await within(user.id(), LOAD_TIMEOUT);
  } catch {
    return 'failed';
  }
  if (id === undefined) return 'failed';
  if (!id) return null;
  const p = new CloudPersistence(db.collection(`data/users/${id}`), events);
  try {
    return { p, snap: await p.loadAll() };
  } catch (e) {
    console.warn('Claude-Speicher nicht lesbar', e);
    p.close();
    return 'failed';
  }
}
