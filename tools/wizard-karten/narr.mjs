import { c, card, e, flip, H, lin, line, mir, p, rad, rng, star, W } from './lib.mjs';
const r = rng(23);
// Rauten wie auf dem Narrenkleid
const di = []; for (let y = -1; y < 13; y++) for (let x = -1; x < 9; x++) { const X = 172 + (x - 4) * 52 + (y % 2 ? 26 : 0), Y = 20 + y * 48; di.push(p(`M${X} ${Y - 48}L${X + 26} ${Y}L${X} ${Y + 48}L${X - 26} ${Y}Z`, ['#a3195b', '#4b1470', '#0f7f86', '#4b1470'][(x + 8 + ((y + 4) >> 1)) % 4])); }
const back = `<rect width="${W}" height="${H}" fill="#4b1470"/>${di.join('')}<rect width="${W}" height="${H}" fill="url(#nlight)"/>
${Array.from({ length: 34 }, (_, i) => { const x = 48 + r() * 248, y = 60 + r() * 300; return `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="7" height="4.500" fill="${['#ffd44d', '#ff6f8e', '#6df0e0', '#ffffff'][i % 4]}" opacity="0.8" transform="rotate(${(r() * 180).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`; }).join('')}`;
const bell = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" filter="url(#lift)">${c(0, 0, 14, 'url(#nbell)')}${line('M-14 2H14', '#8a5208', 2.200)}${p('M-3 5h6v7a3 3 0 0 1-6 0Z', '#5b3204')}${e(-5, -6, 4, 3, '#fff', 'opacity="0.85"')}</g>`;
const figure = `
<!-- Wams -->
<g filter="url(#lift)">${p('M172 640V396C128 396 84 420 62 470 46 510 40 570 38 640Z', 'url(#nred)')}${p('M172 640V396C216 396 260 420 282 470 298 510 304 570 306 640Z', 'url(#nteal)')}</g>
${p('M172 470L196 520 172 570 148 520Z', 'url(#ngold)')}${c(172, 455, 6, 'url(#nbell)')}${c(172, 590, 6, 'url(#nbell)')}
<!-- Kragen -->
<g filter="url(#lift)">
${[[-96, 74, 'url(#nteal)'], [-64, 100, 'url(#ngold)'], [-32, 116, 'url(#nred)'], [0, 122, 'url(#nteal)'], [32, 116, 'url(#ngold)'], [64, 100, 'url(#nred)'], [96, 74, 'url(#ngold)']].map(([dx, dy, f]) => p(`M${172 + dx * 0.34 - 20} 348L${172 + dx * 1.12} ${348 + dy}L${172 + dx * 0.34 + 20} 348Z`, f, 'stroke="#2a0a3a" stroke-opacity="0.45" stroke-width="2"')).join('')}
</g>
${[[-96, 74], [-32, 116], [32, 116], [96, 74]].map(([dx, dy]) => bell(172 + dx * 1.12, 348 + dy + 8, 0.72)).join('')}
<!-- Gesicht -->
<g filter="url(#lift)">${p('M116 232C112 290 124 332 148 356 160 368 184 368 196 356 220 332 232 290 228 232Z', 'url(#nskin)')}</g>
${e(134, 308, 15, 11, '#ff5470', 'opacity="0.55" filter="url(#soft3)"')}${e(210, 308, 15, 11, '#ff5470', 'opacity="0.55" filter="url(#soft3)"')}
<!-- Rauten über den Augen -->
${p('M146 236L160 272 146 314 132 272Z', 'url(#nred)', 'opacity="0.95"')}${p('M198 236L212 272 198 314 184 272Z', 'url(#nteal)', 'opacity="0.95"')}
${mir(p('M130 278C134 256 158 256 162 278 152 271 140 271 130 278Z', '#fffdf6') + `<clipPath id="neye"><path d="M130 278C134 256 158 256 162 278 152 271 140 271 130 278Z"/></clipPath><g clip-path="url(#neye)">${c(148, 270, 8, '#3a1d08')}${c(148, 270, 4, '#000')}</g>` + c(151, 266, 2.400, '#fff') + line('M130 278C134 256 158 256 162 278', '#2a0d18', 3.600) + line('M130 278C140 271 152 271 162 278', '#a04a34', 2.400))}
${line('M130 246C138 236 152 236 160 244', '#5a2412', 4)}${line('M184 240C194 228 208 232 214 242', '#5a2412', 4)}
<!-- Nase und Grinsen -->
${p('M166 276C163 292 158 302 161 309 165 316 181 316 184 308 186 301 180 292 178 276Z', 'url(#nnose)')}
${p('M136 320C150 332 194 332 210 316 206 340 190 350 172 350 154 350 140 340 136 320Z', '#5a0f22')}${p('M141 324C153 333 193 333 205 321 202 331 192 336 172 337 154 337 144 331 141 324Z', '#fffdf4')}${p('M156 346C162 340 184 340 190 346 180 351 166 351 156 346Z', '#e8566c')}
${line('M131 314C133 318 135 320 138 322M215 310C213 314 210 317 207 319', '#a04a34', 3)}
<!-- Kappe -->
<g filter="url(#lift)">
${p('M128 226C96 168 66 158 50 196 42 222 48 250 62 276 66 246 78 224 96 226 108 228 114 238 118 250Z', 'url(#nred)')}
${p('M216 226C248 168 278 158 294 196 302 222 296 250 282 276 278 246 266 224 248 226 236 228 230 238 226 250Z', 'url(#nteal)')}
${p('M114 246C110 190 124 138 158 110 180 92 210 92 226 118 214 114 204 122 206 138 222 168 232 204 230 246 198 232 146 232 114 246Z', 'url(#ngold2)')}
${p('M226 118C214 114 204 122 206 138 222 168 232 204 230 246 216 240 204 237 192 236 200 196 192 162 180 140 184 118 204 106 226 118Z', '#8a3c00', 'opacity="0.32"')}${line('M150 132C162 130 174 134 182 142', '#a8580a', 4, 'opacity="0.5"')}
</g>
${line('M60 200C72 178 92 184 110 212', '#ff9aa8', 4, 'opacity="0.6" filter="url(#soft3)"')}${line('M284 200C272 178 252 184 234 212', '#9dfff0', 4, 'opacity="0.5" filter="url(#soft3)"')}${line('M126 214C130 176 148 140 176 112', '#fff3b8', 5, 'opacity="0.75" filter="url(#soft3)"')}
${Array.from({ length: 7 }, (_, i) => { const x = 110 + i * 17.700; return p(`M${x} ${(252 - Math.sin(((i + 0.5) / 7) * Math.PI) * 15).toFixed(1)}L${x + 8.850} ${(236 - Math.sin(((i + 0.5) / 7) * Math.PI) * 15).toFixed(1)}L${x + 17.700} ${(252 - Math.sin(((i + 0.5) / 7) * Math.PI) * 15).toFixed(1)}L${x + 8.850} ${(266 - Math.sin(((i + 0.5) / 7) * Math.PI) * 15).toFixed(1)}Z`, i % 2 ? 'url(#nred)' : 'url(#nteal)', 'stroke="#ffd76a" stroke-width="2"'); }).join('')}
${bell(62, 286, 1.050)}${bell(282, 286, 1.050)}${bell(232, 130, 1.050)}`;
const defs = `
${rad('nlight', [[0, '#ffe7a8', 0.75], [0.35, '#ff9ac0', 0.25], [0.7, '#2a0a45', 0.25], [1, '#14041f', 0.8]], [172, 220, 330], 1)}
${lin('nred', [[0, '#ff6f7f'], [0.45, '#d8213f'], [1, '#7a0b27']], [0, 0, 1, 1])}
${lin('nteal', [[0, '#64f2e2'], [0.45, '#109a9c'], [1, '#05474f']], [0, 0, 1, 1])}
${lin('ngold', [[0, '#fff0a8'], [0.5, '#f0b731'], [1, '#a8660f']], [0, 0, 1, 1])}
${lin('ngold2', [[0, '#fff0a0'], [0.4, '#ffc93d'], [0.75, '#f09a1c'], [1, '#b8620c']], [0, 0, 1, 0.8])}
${rad('nbell', [[0, '#fff6c4'], [0.4, '#f5c445'], [0.8, '#b87412'], [1, '#7c4806']], [0.36, 0.32, 0.75])}
${lin('nskin', [[0, '#e7ae86'], [0.35, '#ffdcc0'], [0.75, '#fbcdaa'], [1, '#c98a66']])}
${lin('nnose', [[0, '#ffd9ba'], [0.6, '#ffc49c'], [1, '#d98f6a']])}`;
export default card({ id: 'n', frame: ['#fffdf4', '#f1e6cc', '#dccfae', '#faf3e0', '#c9b88f'], dark: 0.13, defs, back, figure });
