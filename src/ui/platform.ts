import { useEffect, useRef, useState, type RefObject } from 'react';
import { inArtifact, saveViaCapability } from '../store/runtime';
import { getState } from '../store/store';

/** Screen Wake Lock mit automatischem Re-Acquire bei Rückkehr in den Vordergrund (iPadOS ≥ 16.4). */
export function useWakeLock(active: boolean): 'active' | 'unsupported' | 'released' | 'off' {
  const [status, setStatus] = useState<'active' | 'unsupported' | 'released' | 'off'>('off');
  useEffect(() => {
    if (!active) {
      setStatus('off');
      return;
    }
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinel> } }).wakeLock;
    if (!wl) {
      setStatus('unsupported');
      return;
    }
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        sentinel = await wl.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        setStatus('active');
        sentinel.addEventListener('release', () => !cancelled && setStatus('released'));
      } catch {
        setStatus('unsupported');
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
  return status;
}

/** Haptik-Feedback (Vibration API, wo verfügbar) – visuelles Press-Feedback ist immer aktiv. */
export function haptic(kind: 'tap' | 'success' | 'error' = 'tap') {
  if (!getState().settings.haptics) return;
  try {
    const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
    if (typeof nav.vibrate !== 'function') return;
    nav.vibrate(kind === 'tap' ? 8 : kind === 'success' ? [12, 40, 18] : [30, 40, 30]);
  } catch {
    /* ignore */
  }
}

/** Teilen über Web Share API (iOS: Dateien-App, iCloud Drive, AirDrop) mit Blob-Download-Fallback. */
export async function shareFiles(files: File[], title: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  // Im Claude-Artefakt-Viewer sind Web Share und direkte Downloads gesperrt → Download-Capability (Viewer bestätigt)
  if (inArtifact()) {
    let saved = 0;
    for (const f of files) {
      const r = await saveViaCapability(f);
      if (r === 'saved') saved++;
      else if (r === 'declined') return saved ? 'downloaded' : 'cancelled';
      else return 'failed';
    }
    return 'downloaded';
  }
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  try {
    if (nav.share && nav.canShare?.({ files })) {
      await nav.share({ files, title });
      return 'shared';
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
  }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  return 'downloaded';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export function readFileText(file: File): Promise<string> {
  return file.text();
}

/** Media-Query-Hook (z. B. Landscape-Split ab 1024 px). */
export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => (typeof matchMedia !== 'undefined' ? matchMedia(query).matches : false));
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

export const useWide = () => useMedia('(min-width: 1024px)');

/**
 * Hält die Zeile mit `data-here` im Scrollbereich sichtbar. Ein neuer Schritt (Runde, Phase) beginnt oben.
 * Es scrollt nur dieser Bereich, nie die Seite, in die die App eingebettet ist.
 */
export function useKeepVisible(ref: RefObject<HTMLElement | null>, step: unknown, here: unknown) {
  const last = useRef(step);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    if (last.current !== step) {
      last.current = step;
      box.scrollTop = 0;
    }
    const el = box.querySelector<HTMLElement>('[data-here]');
    if (!el) return;
    const b = box.getBoundingClientRect();
    const e = el.getBoundingClientRect();
    const above = e.top - b.top - 12;
    const below = e.bottom - b.bottom + 12;
    // Passt die Zeile samt Panel nicht ganz hinein, zählt ihr Anfang
    const dy = above < 0 ? above : below > 0 ? Math.min(below, above) : 0;
    if (Math.abs(dy) > 1) box.scrollBy({ top: dy, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [ref, step, here]);
}

export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
