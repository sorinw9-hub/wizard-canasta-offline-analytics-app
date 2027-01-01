// Rahmen, Papier und Zeichenhilfen der Wizard-Karten: 344 × 640, vier Bildpunkte je Karteneinheit (86 × 160).
export const W = 344, H = 640;
export const lin = (id, stops, [x1, y1, x2, y2] = [0, 0, 0, 1], units) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${units ? ' gradientUnits="userSpaceOnUse"' : ''}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;
export const rad = (id, stops, [cx, cy, r] = [0.5, 0.5, 0.5], units) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"${units ? ' gradientUnits="userSpaceOnUse"' : ''}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')}</radialGradient>`;
export const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
export const line = (d, stroke, w, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
export const c = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
export const e = (x, y, rx, ry, fill, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`;
/** spiegelt an der Mittelachse */
export const mir = (s) => `${s}<g transform="translate(${W} 0) scale(-1 1)">${s}</g>`;
export const flip = (s) => `<g transform="translate(${W} 0) scale(-1 1)">${s}</g>`;
export const STAR = 'M12 1.5c1.1 6 3.4 8.6 10.5 10.5C15.4 13.9 13.1 16.5 12 22.5 10.9 16.5 8.6 13.9 1.5 12 8.6 10.1 10.9 7.5 12 1.5Z';
export const star = (x, y, s, fill, more = '') => `<path d="${STAR}" fill="${fill}" transform="translate(${x - 12 * s} ${y - 12 * s}) scale(${s})" ${more}/>`;
export const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Fenster mit Bogen: Platz für den Rang in den oberen Ecken */
export const ARCH = 'M40 196 C40 168 62 154 84 138 C112 118 126 58 172 40 C218 58 232 118 260 138 C282 154 304 168 304 196 V444 C304 472 282 486 260 502 C232 522 218 582 172 600 C126 582 112 522 84 502 C62 486 40 472 40 444 Z';
export function card({ id, frame, defs = '', back, figure, dark = 0.3, paper = ['#fffaf0', '#efe3c8'] }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
${lin('paper', [[0, paper[0]], [0.55, '#f8efdb'], [1, paper[1]]], [0, 0, 0.5, 1])}
${lin('frame', frame.map((c, i) => [i / (frame.length - 1), c]), [0, 0, 0.55, 1])}
${lin('gold', [[0, '#fff3c0'], [0.22, '#e9b949'], [0.45, '#9a6413'], [0.62, '#f6d878'], [0.82, '#c58a22'], [1, '#7a4c0c']], [0, 0, 1, 1])}
${rad('vig', [[0.55, '#000', 0], [1, '#000', 0.55]], [172, 290, 300], 1)}
${lin('sheen', [[0, '#fff', 0.38], [0.5, '#fff', 0.04], [1, '#000', 0.22]], [0, 0, 0.4, 1])}
<filter id="marble" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="4" seed="${id.length + id.charCodeAt(0)}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.6 0 0 0 -1.15"/></filter>
<filter id="marble2" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.03 0.016" numOctaves="4" seed="${id.charCodeAt(0) * 3}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 2.8 0 0 -1.3"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.9 -0.28"/></filter>
<filter id="brush" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="8" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="soft3"><feGaussianBlur stdDeviation="3"/></filter><filter id="soft6" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter><filter id="soft14" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="lift" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#000" flood-opacity="0.55"/></filter>
<clipPath id="arch"><path d="${ARCH}"/></clipPath>
<clipPath id="inner"><rect x="14" y="14" width="316" height="612" rx="30"/></clipPath>
${defs}
</defs>
<rect width="${W}" height="${H}" fill="url(#paper)"/>
<g clip-path="url(#inner)">
<rect x="14" y="14" width="316" height="612" fill="url(#frame)"/>
<rect x="14" y="14" width="316" height="612" filter="url(#marble)" opacity="0.34"/>
<rect x="14" y="14" width="316" height="612" filter="url(#marble2)" opacity="${dark}"/>
<rect x="14" y="14" width="316" height="612" fill="url(#sheen)"/>
</g>
<rect x="15.500" y="15.500" width="313" height="609" rx="29" fill="none" stroke="#000" stroke-opacity="0.42" stroke-width="3"/>
<rect x="21" y="21" width="302" height="598" rx="24" fill="none" stroke="url(#gold)" stroke-width="2.400" opacity="0.95"/>
<path d="${ARCH}" fill="#000" opacity="0.5" transform="translate(0 4)" filter="url(#soft6)"/>
<g clip-path="url(#arch)">
<g>${back}</g>
<rect width="${W}" height="${H}" fill="url(#vig)"/>
<g filter="url(#brush)">${figure}</g>
<path d="${ARCH}" fill="none" stroke="#000" stroke-opacity="0.6" stroke-width="16" filter="url(#soft6)"/>
</g>
<path d="${ARCH}" fill="none" stroke="#1a0f05" stroke-opacity="0.75" stroke-width="10"/>
<path d="${ARCH}" fill="none" stroke="url(#gold)" stroke-width="6.500"/>
<path d="${ARCH}" fill="none" stroke="#fff6d0" stroke-opacity="0.7" stroke-width="1.200" transform="translate(-0.600 -1)"/>
<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.16" style="mix-blend-mode:overlay"/>
</svg>`;
}
