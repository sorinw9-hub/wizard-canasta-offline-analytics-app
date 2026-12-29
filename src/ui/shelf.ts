/** Geometrie der festen Zeilen unter dem Kopf (das „Regal“ aus components/layout.tsx) */
const px = (el: Element, name: string) => parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;

/** Unterkante der festen Zeilen auf dem Schirm, sobald weitergescrollt ist (ohne Regal: Oberkante des Inhalts) */
export const shelfEdge = (box: HTMLElement): number => box.getBoundingClientRect().top + px(box, '--shelf') - px(box, '--fold');

/** Ab hier abwärts ist ein Element zu sehen: in einer Seite unter dem Regal, sonst im ganzen Fenster */
export function viewTop(el: Element): number {
  const box = el.closest<HTMLElement>('.page-body');
  return box ? shelfEdge(box) : 0;
}
