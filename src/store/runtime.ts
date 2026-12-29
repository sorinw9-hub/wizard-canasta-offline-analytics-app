/**
 * Erkennung der Claude-Artefakt-Laufzeit. Offline (Datei/Textastic) existiert `window.claude` nicht –
 * dann bleibt alles bei IndexedDB/Download. Im Artefakt-Viewer liefern Capabilities Speicher & Downloads.
 */
interface ClaudeRuntime {
  use(name: string): Promise<unknown>;
}

export function claudeRuntime(): ClaudeRuntime | null {
  if (typeof window === 'undefined') return null;
  const c = (window as unknown as { claude?: { use?: unknown } }).claude;
  return c && typeof c.use === 'function' ? (c as ClaudeRuntime) : null;
}

export const inArtifact = (): boolean => claudeRuntime() !== null;

/** Im eingebetteten Viewer kann `window.claude` kurz nach dem Start erscheinen – bis zu 1,5 s warten. */
export async function waitForRuntime(maxMs = 1500): Promise<boolean> {
  if (claudeRuntime()) return true;
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  if (!framed) return false;
  for (let t = 0; t < maxMs; t += 100) {
    await new Promise((r) => setTimeout(r, 100));
    if (claudeRuntime()) return true;
  }
  return false;
}

/** Fehlercodes, die „gibt es in dieser Ansicht nicht“ bedeuten (im Unterschied zu „gerade nicht erreichbar“) */
const ABSENT = new Set(['not_granted', 'revoked', 'capability_disabled', 'capability_removed']);

/** Wartet höchstens `ms` auf `p`; danach undefined. */
export function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<undefined>((res) => (timer = setTimeout(() => res(undefined), ms)))]).finally(() => clearTimeout(timer));
}

/**
 * Capability-Namespace – null: in dieser Ansicht nicht vorhanden, undefined: antwortet nicht.
 * Der Unterschied zählt beim Laden: „Gibt es nicht“ darf leer starten, „antwortet nicht“ nie.
 * Die Plattform selbst antwortet nach 10 s ohne Gegenstelle mit null, deshalb endet das Warten hier vorher.
 */
export async function probeCapability<T>(name: string, timeoutMs = 9000): Promise<T | null | undefined> {
  const rt = claudeRuntime();
  if (!rt) return null;
  try {
    return await within(
      rt.use(name).then((v) => (v ?? null) as T | null),
      timeoutMs,
    );
  } catch (e) {
    return ABSENT.has(errorCode(e) ?? '') ? null : undefined;
  }
}

/** Capability-Namespace oder null (nicht verfügbar / Timeout). */
export const capability = async <T>(name: string, timeoutMs = 9000): Promise<T | null> => (await probeCapability<T>(name, timeoutMs)) ?? null;

/** Fehlercode eines Capability-Fehlers ({code, message}) oder null. */
export function errorCode(e: unknown): string | null {
  return e && typeof e === 'object' && 'code' in e && typeof (e as { code: unknown }).code === 'string' ? (e as { code: string }).code : null;
}

/* ------------------------------------------------------------ Downloads */

interface DownloadsNs {
  save(req: { filename: string; data: string | Blob }): Promise<{ status: 'saved' | 'delivered' }>;
}

export type SaveOutcome = 'saved' | 'declined' | 'unavailable';

/** Datei über die Download-Capability anbieten (Viewer bestätigt). */
export async function saveViaCapability(file: File): Promise<SaveOutcome> {
  const dl = await capability<DownloadsNs>('downloads', 4000);
  if (!dl) return 'unavailable';
  try {
    await dl.save({ filename: file.name, data: file });
    return 'saved';
  } catch (e) {
    const code = errorCode(e);
    if (code === 'declined') return 'declined';
    if (code === 'rate_limited') {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        await dl.save({ filename: file.name, data: file });
        return 'saved';
      } catch (e2) {
        return errorCode(e2) === 'declined' ? 'declined' : 'unavailable';
      }
    }
    return 'unavailable';
  }
}
