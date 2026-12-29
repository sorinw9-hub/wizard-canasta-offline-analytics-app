/**
 * Mini-TeX → MathML (Core).
 *
 * Bewusst kleine, vollständig getestete Teilmenge – genug für alle Formeln der Formel-Lupe.
 * Ausgabe ist ein statischer MathML-String (nur aus Autoren-Konstanten erzeugt, Text wird escaped).
 * Unbekannte Makros werfen einen Fehler, damit Tippfehler in Formeln im Test auffallen.
 *
 * Unterstützt:
 *   Gruppen {…}, Hoch-/Tiefstellung ^ _, \frac{a}{b}, \sqrt{x}, \bar \hat \tilde \overline,
 *   \left( … \right) (auch [ ] | . \{ \} \lfloor \rfloor \lceil \rceil \langle \rangle),
 *   \cases{a & b \\ c & d}, \text{…} \mathrm{…} \operatorname{…},
 *   griechische Buchstaben, Relationen/Operatoren, \sum \prod \int (mit Grenzen),
 *   \max \min \log \ln \exp \lim \Pr \med, Abstände \, \; \quad \qquad.
 */

const GREEK: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ϵ',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  phi: 'ϕ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
};

const OPS: Record<string, string> = {
  cdot: '·',
  times: '×',
  div: '÷',
  pm: '±',
  mp: '∓',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  approx: '≈',
  sim: '∼',
  propto: '∝',
  equiv: '≡',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  cup: '∪',
  cap: '∩',
  setminus: '∖',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
  Leftrightarrow: '⇔',
  iff: '⇔',
  mapsto: '↦',
  mid: '∣',
  land: '∧',
  wedge: '∧',
  lor: '∨',
  vee: '∨',
  neg: '¬',
  forall: '∀',
  exists: '∃',
  cdots: '⋯',
  ldots: '…',
  dots: '…',
  circ: '∘',
  ast: '∗',
  gg: '≫',
  ll: '≪',
  lfloor: '⌊',
  rfloor: '⌋',
  lceil: '⌈',
  rceil: '⌉',
  langle: '⟨',
  rangle: '⟩',
  vert: '|',
  Vert: '‖',
  '{': '{',
  '}': '}',
  '|': '‖',
  '%': '%',
  '#': '#',
};

const SYMBOLS: Record<string, string> = {
  infty: '∞',
  emptyset: '∅',
  partial: '∂',
  ell: 'ℓ',
  nabla: '∇',
};

const BIG: Record<string, string> = { sum: '∑', prod: '∏', int: '∫' };
const FUNCS = new Set(['max', 'min', 'log', 'ln', 'exp', 'lim', 'Pr', 'med', 'sup', 'inf', 'arg', 'sgn']);
const LIMIT_FUNCS = new Set(['max', 'min', 'lim', 'sup', 'inf']);
const SPACES: Record<string, string> = { ',': '0.1667em', ':': '0.2222em', ';': '0.2778em', ' ': '0.25em', quad: '1em', qquad: '2em', '!': '0em' };
const TEXT_CMDS = new Set(['text', 'mathrm', 'operatorname', 'textbf']);
const DELIMS: Record<string, string> = { '(': '(', ')': ')', '[': '[', ']': ']', '|': '|', '.': '' };

type Tok =
  | { k: 'cmd'; v: string }
  | { k: 'open' }
  | { k: 'close' }
  | { k: 'sup' }
  | { k: 'sub' }
  | { k: 'amp' }
  | { k: 'nl' }
  | { k: 'num'; v: string }
  | { k: 'id'; v: string }
  | { k: 'op'; v: string }
  | { k: 'text'; style: string; v: string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Rand-Leerzeichen in \text{…} bleiben sichtbar (MathML-Renderer kürzen sie sonst weg). */
const escText = (s: string) => esc(s).replace(/^ +| +$/g, (m) => '\u00A0'.repeat(m.length));

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const readGroupRaw = (): string => {
    while (src[i] === ' ') i++;
    if (src[i] !== '{') throw new Error(`Erwarte { nach Text-Makro in „${src}“`);
    let depth = 0;
    let s = '';
    for (; i < src.length; i++) {
      const c = src[i]!;
      if (c === '{') {
        if (depth++ === 0) continue;
      } else if (c === '}') {
        if (--depth === 0) {
          i++;
          return s;
        }
      }
      s += c;
    }
    throw new Error(`Nicht geschlossene Klammer in „${src}“`);
  };
  while (i < src.length) {
    const c = src[i]!;
    if (c === ' ' || c === '\n' || c === '\t') {
      i++;
      continue;
    }
    if (c === '\\') {
      const n = src[i + 1];
      if (n === undefined) throw new Error(`Backslash am Ende in „${src}“`);
      if (n === '\\') {
        out.push({ k: 'nl' });
        i += 2;
        continue;
      }
      if (/[a-zA-Z]/.test(n)) {
        let j = i + 1;
        while (j < src.length && /[a-zA-Z]/.test(src[j]!)) j++;
        const name = src.slice(i + 1, j);
        i = j;
        if (TEXT_CMDS.has(name)) out.push({ k: 'text', style: name, v: readGroupRaw() });
        else out.push({ k: 'cmd', v: name });
        continue;
      }
      out.push({ k: 'cmd', v: n });
      i += 2;
      continue;
    }
    if (c === '{') out.push({ k: 'open' });
    else if (c === '}') out.push({ k: 'close' });
    else if (c === '^') out.push({ k: 'sup' });
    else if (c === '_') out.push({ k: 'sub' });
    else if (c === '&') out.push({ k: 'amp' });
    else if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && (/[0-9]/.test(src[j]!) || ((src[j] === ',' || src[j] === '.') && /[0-9]/.test(src[j + 1] ?? '')))) j++;
      out.push({ k: 'num', v: src.slice(i, j) });
      i = j;
      continue;
    } else if (/[a-zA-Z]/.test(c)) out.push({ k: 'id', v: c });
    else if (/\p{L}/u.test(c)) out.push({ k: 'id', v: c });
    else out.push({ k: 'op', v: c });
    i++;
  }
  return out;
}

interface Node {
  xml: string;
  /** Grenzen ober-/unterhalb (Σ, Π, max …) statt seitlich */
  limits?: boolean;
}

const mo = (v: string, attrs = '') => `<mo${attrs}>${esc(v)}</mo>`;
const mrow = (xs: string[]) => (xs.length === 1 ? xs[0]! : `<mrow>${xs.join('')}</mrow>`);

class Parser {
  private p = 0;
  constructor(
    private toks: Tok[],
    private src: string,
  ) {}

  private peek(): Tok | undefined {
    return this.toks[this.p];
  }
  private next(): Tok {
    const t = this.toks[this.p++];
    if (!t) throw new Error(`Unerwartetes Ende in „${this.src}“`);
    return t;
  }

  parseAll(): string {
    const xs = this.parseSeq(() => false);
    if (this.p < this.toks.length) throw new Error(`Überzählige Zeichen in „${this.src}“`);
    return mrow(xs);
  }

  /** Liest Knoten bis stop(tok) zutrifft (stop-Token wird nicht konsumiert). */
  private parseSeq(stop: (t: Tok) => boolean): string[] {
    const xs: string[] = [];
    for (let t = this.peek(); t && !stop(t); t = this.peek()) xs.push(this.parseScripted().xml);
    return xs;
  }

  private parseScripted(): Node {
    const base = this.parseAtom();
    let sub: string | null = null;
    let sup: string | null = null;
    for (let t = this.peek(); t && (t.k === 'sub' || t.k === 'sup'); t = this.peek()) {
      this.next();
      const arg = this.parseArg();
      if (t.k === 'sub') {
        if (sub !== null) throw new Error(`Doppelter Index in „${this.src}“`);
        sub = arg;
      } else {
        if (sup !== null) throw new Error(`Doppelter Exponent in „${this.src}“`);
        sup = arg;
      }
    }
    if (sub === null && sup === null) return base;
    if (base.limits) {
      if (sub !== null && sup !== null) return { xml: `<munderover>${base.xml}${sub}${sup}</munderover>` };
      if (sub !== null) return { xml: `<munder>${base.xml}${sub}</munder>` };
      return { xml: `<mover>${base.xml}${sup}</mover>` };
    }
    if (sub !== null && sup !== null) return { xml: `<msubsup>${base.xml}${sub}${sup}</msubsup>` };
    if (sub !== null) return { xml: `<msub>${base.xml}${sub}</msub>` };
    return { xml: `<msup>${base.xml}${sup}</msup>` };
  }

  /** Argument eines Makros: Gruppe {…} oder einzelnes Atom. */
  private parseArg(): string {
    const t = this.peek();
    if (t?.k === 'open') {
      this.next();
      const xs = this.parseSeq((x) => x.k === 'close');
      this.expectClose();
      return xs.length ? mrow(xs) : '<mrow></mrow>';
    }
    return this.parseAtom().xml;
  }

  private expectClose() {
    const t = this.next();
    if (t.k !== 'close') throw new Error(`Erwarte } in „${this.src}“`);
  }

  private readDelim(): string {
    const t = this.next();
    if (t.k === 'op' && t.v in DELIMS) return DELIMS[t.v]!;
    if (t.k === 'cmd' && t.v in OPS) return OPS[t.v]!;
    throw new Error(`Ungültiger Begrenzer in „${this.src}“`);
  }

  private parseAtom(): Node {
    const t = this.next();
    switch (t.k) {
      case 'open': {
        const xs = this.parseSeq((x) => x.k === 'close');
        this.expectClose();
        return { xml: xs.length ? `<mrow>${xs.join('')}</mrow>` : '<mrow></mrow>' };
      }
      case 'num':
        return { xml: `<mn>${esc(t.v)}</mn>` };
      case 'id':
        return { xml: `<mi>${esc(t.v)}</mi>` };
      case 'text': {
        if (t.style === 'text') return { xml: `<mtext>${escText(t.v)}</mtext>` };
        if (t.style === 'textbf') return { xml: `<mtext style="font-weight:700">${escText(t.v)}</mtext>` };
        const v = t.v.trim();
        const single = [...v].length === 1;
        return { xml: `<mi${single ? ' mathvariant="normal"' : ''}>${esc(v)}</mi>`, limits: false };
      }
      case 'op': {
        const v = t.v === '-' ? '−' : t.v === '*' ? '∗' : t.v === "'" ? '′' : t.v;
        if (v === '(' || v === ')' || v === '[' || v === ']' || v === '|') return { xml: mo(v, ' stretchy="false"') };
        return { xml: mo(v) };
      }
      case 'sup':
      case 'sub':
        throw new Error(`Index ohne Basis in „${this.src}“`);
      case 'close':
        throw new Error(`Unerwartete } in „${this.src}“`);
      case 'amp':
      case 'nl':
        throw new Error(`& oder \\\\ nur innerhalb von \\cases in „${this.src}“`);
      case 'cmd':
        return this.parseCmd(t.v);
    }
  }

  private parseCmd(v: string): Node {
    if (v in GREEK) {
      const ch = GREEK[v]!;
      return { xml: v[0] === v[0]!.toUpperCase() ? `<mi mathvariant="normal">${ch}</mi>` : `<mi>${ch}</mi>` };
    }
    if (v in BIG) return { xml: mo(BIG[v]!, v === 'int' ? ' largeop="true"' : ' largeop="true" movablelimits="false"'), limits: v !== 'int' };
    if (FUNCS.has(v)) return { xml: `<mi>${v}</mi>`, limits: LIMIT_FUNCS.has(v) };
    if (v in SYMBOLS) return { xml: `<mi>${SYMBOLS[v]!}</mi>` };
    if (v in SPACES) return { xml: `<mspace width="${SPACES[v]!}"></mspace>` };
    if (v in OPS) {
      const ch = OPS[v]!;
      const fence = v === 'lfloor' || v === 'rfloor' || v === 'lceil' || v === 'rceil' || v === 'langle' || v === 'rangle' || v === '{' || v === '}';
      return { xml: mo(ch, fence ? ' stretchy="false"' : '') };
    }
    switch (v) {
      case 'frac':
      case 'dfrac':
      case 'tfrac': {
        const a = this.parseArg();
        const b = this.parseArg();
        return { xml: `<mfrac>${a}${b}</mfrac>` };
      }
      case 'sqrt':
        return { xml: `<msqrt>${this.parseArg()}</msqrt>` };
      case 'bar':
        return { xml: `<mover accent="true">${this.parseArg()}${mo('¯', ' stretchy="false"')}</mover>` };
      case 'overline':
        return { xml: `<mover accent="true">${this.parseArg()}${mo('‾', ' stretchy="true"')}</mover>` };
      case 'hat':
        return { xml: `<mover accent="true">${this.parseArg()}${mo('^', ' stretchy="false"')}</mover>` };
      case 'tilde':
        return { xml: `<mover accent="true">${this.parseArg()}${mo('~', ' stretchy="false"')}</mover>` };
      case 'left': {
        const l = this.readDelim();
        const inner = this.parseSeq((x) => x.k === 'cmd' && x.v === 'right');
        this.next(); // \right
        const r = this.readDelim();
        const fl = l ? mo(l, ' fence="true" stretchy="true" symmetric="true"') : '';
        const fr = r ? mo(r, ' fence="true" stretchy="true" symmetric="true"') : '';
        return { xml: `<mrow>${fl}${inner.join('')}${fr}</mrow>` };
      }
      case 'right':
        throw new Error(`\\right ohne \\left in „${this.src}“`);
      case 'cases': {
        const open = this.next();
        if (open.k !== 'open') throw new Error(`Erwarte { nach \\cases in „${this.src}“`);
        const rows: string[][] = [[]];
        let cell: string[] = [];
        for (;;) {
          const t = this.peek();
          if (!t) throw new Error(`Nicht geschlossenes \\cases in „${this.src}“`);
          if (t.k === 'close') {
            this.next();
            rows[rows.length - 1]!.push(mrow(cell.length ? cell : ['<mrow></mrow>']));
            break;
          }
          if (t.k === 'amp') {
            this.next();
            rows[rows.length - 1]!.push(mrow(cell.length ? cell : ['<mrow></mrow>']));
            cell = [];
            continue;
          }
          if (t.k === 'nl') {
            this.next();
            rows[rows.length - 1]!.push(mrow(cell.length ? cell : ['<mrow></mrow>']));
            cell = [];
            rows.push([]);
            continue;
          }
          cell.push(this.parseScripted().xml);
        }
        const table = rows
          .filter((r) => r.length)
          .map((r) => `<mtr>${r.map((c) => `<mtd style="text-align:left;padding:0.15em 0.6em 0.15em 0">${c}</mtd>`).join('')}</mtr>`)
          .join('');
        return { xml: `<mrow>${mo('{', ' fence="true" stretchy="true"')}<mtable>${table}</mtable></mrow>` };
      }
      default:
        throw new Error(`Unbekanntes Makro \\${v} in „${this.src}“`);
    }
  }
}

/** Mini-TeX → MathML-Markup (ohne äußeres <math>). Wirft bei Syntaxfehlern. */
export function texToMathMLInner(src: string): string {
  return new Parser(tokenize(src), src).parseAll();
}

/** Mini-TeX → vollständiges <math>-Element. */
export function texToMathML(src: string, display: 'block' | 'inline' = 'block'): string {
  return `<math${display === 'block' ? ' display="block"' : ''}>${texToMathMLInner(src)}</math>`;
}

/** Sicherer Aufruf für die UI: Fallback auf Klartext statt Absturz. */
export function safeMathML(src: string, display: 'block' | 'inline' = 'block'): string {
  try {
    return texToMathML(src, display);
  } catch {
    return `<math${display === 'block' ? ' display="block"' : ''}><mtext>${esc(src)}</mtext></math>`;
  }
}
