/**
 * Lebendiger Hintergrund: Jedes Tischdesign ist ein bewegtes Material (Seidenbahnen aus Licht, Samtvorhang, Filz unter einer Lampe,
 * Sternennebel, Polarlicht, Marmor mit Goldadern), gezeichnet von der Grafikkarte auf einer einzigen Leinwand hinter dem Inhalt.
 * Ein Lichtschein folgt dem Finger, Tippen wirft kleine Wellen, Ereignisse im Spiel schicken eine Farbwelle durch das Material.
 *
 * Sparsam: Gerechnet wird in verringerter Auflösung und mit 30 Bildern je Sekunde. Fasst niemand die App an, kommt das Bild nach
 * kurzer Zeit zur Ruhe und kostet nichts mehr. Ohne schnelle Grafikkarte (oder wenn sie ausfällt) bleibt das Licht aus `ambient.tsx`.
 */
import type { ThemeId } from '../domain/types';
import type { Light } from './ambient';

type RGB = [number, number, number];

const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

/** gemeinsame Bausteine: Rauschen, Lichtkegel, Sterne (`spark`: Funkeln, das heller sein darf). Längen zählen in Einheiten von 800 CSS-Pixeln. */
const HEAD = `precision highp float;
uniform vec2 uR,uC;uniform float uT;
uniform vec3 uBg,uA,uB,uCa,uCb;uniform vec4 uLa,uLb,uP;
uniform vec4 uW[4];uniform vec3 uWc[4];
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y);}
const mat2 M=mat2(1.6,1.2,-1.2,1.6);
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=M*p;a*=.5;}return s;}
float fb3(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*n2(p);p=M*p;a*=.5;}return s*1.14;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec3 spark=vec3(0.);
float glow(vec4 l,vec2 uv,vec2 c){float e=max(c.x,c.y);vec2 d=(uv-l.xy)*c/(e*l.z*.5);float r=min(1.,length(d));return l.w*mix((1.-r)*(1.-r),exp(-r*r*5.),.5);}
float stars(vec2 p,float cell,float t){vec2 g=p/cell;vec2 i=floor(g);vec2 f=fract(g)-.5;float h=h1(i+3.7);if(h<.72)return 0.;vec2 o=(vec2(h1(i+11.1),h1(i+27.3))-.5)*.7;float r=length(f-o)*cell;float m=(h-.72)/.28;float tw=.65+.35*sin(t*(1.+3.*h1(i+5.))+h*40.);return smoothstep(.0021+.0016*m,0.,r)*tw*(.35+.65*m*m);}
`;

/** Material, dazu wie stark es die Lichtfarben der Seite annimmt (Stoff und Stein behalten ihre eigene Farbe) */
const MATERIALS: Record<ThemeId, { take: number; src: string }> = {
  mitternacht: {
    take: 0.55,
    src: `vec3 mat(vec2 p, vec2 uv, float t, vec3 L, float la, float lb){
  vec3 c=uBg*.86+L*.34;
  float cx=uC.x/1600.;
  for(int i=0;i<6;i++){
    float k=float(i);
    float x=p.x-cx;
    float y=-.10+k*.215-x*(.52-.05*k)
      +.085*sin(x*(2.3+.31*k)+t*(.11+.012*k)+k*2.4)
      +.040*sin(x*(5.1-.4*k)-t*.13+k*4.1)
      +.05*(n2(vec2(x*1.7+k*5.,t*.05+k))-.5);
    float d=p.y-y;
    float w=.55+.45*sin(x*3.3+k*1.7-t*.08);
    float sheet=exp(-max(d,0.)*(4.6+2.2*w))*smoothstep(-.0035,.0045,d);
    float line=exp(-abs(d)*170.)*w*w+exp(-abs(d)*38.)*.30*w;
    vec3 col=mix(uA,uB,.5+.5*sin(k*1.9+x*1.8+.4));
    float far=mix(1.,.42,smoothstep(.05,1.,uv.y));
    c+=col*(sheet*(.15+.15*w)+line*.30)*far;
  }
  return c;
}`,
  },
  samt: {
    take: 0.0,
    src: `vec3 mat(vec2 p, vec2 uv, float t, vec3 L, float la, float lb){
  float bend=(fb3(vec2(p.x*1.6,p.y*.42+t*.012))-.5)*1.5+sin(p.y*1.3+t*.16+p.x*2.1)*.09;
  float x=p.x*9.5+bend*1.7+.35*sin(p.x*7.3+1.);
  float ph=x*6.2831;
  float f=.5+.5*sin(ph);
  float nx=cos(ph);
  float f2=.5+.5*sin(ph*2.+1.1+p.y*1.1);
  float amp=.55+.45*n2(vec2(floor(x+.25)*3.7,1.3));
  float h=(f*.84+f2*.16)*mix(.7,1.,amp);
  float side=.5+.5*nx;
  float sheen=pow(side,2.2);
  float pile=.88+.24*n2(vec2(p.x*260.,p.y*46.))*n2(vec2(p.x*90.,p.y*12.));
  float top=mix(1.05,.44,smoothstep(0.,.95,uv.y));
  vec3 c=uBg*.75+uA*(.05+.34*h*h+.34*sheen*h)*top;
  c+=mix(uA,uB,.60)*sheen*h*(1.-f*.55)*.20*top;
  c+=L*(.04+.20*sheen*h);
  c*=pile*(.50+.50*smoothstep(.02,.50,h));
  return c*.92;
}`,
  },
  filz: {
    take: 0.0,
    src: `vec3 mat(vec2 p, vec2 uv, float t, vec3 L, float la, float lb){
  vec2 c0=vec2(uC.x/1600.+sin(t*.23)*.12,-.02+sin(t*.31+1.)*.03);
  vec2 d=(p-c0)*vec2(1.25,.95);
  float pool=exp(-dot(d,d)*3.0);
  vec2 g0=p+(vec2(n2(p*31.),n2(p*31.+9.))-.5)*.014;
  float a=n2(rot(.7)*g0*vec2(620.,150.)), b=n2(rot(-.9)*g0*vec2(150.,620.)), e=n2(g0*430.);
  float fib=a*.34+b*.34+e*.32;
  float nap=fb3(p*2.6+2.);
  vec3 g=mix(uBg*.62,uA*.46,pool*.92+.08);
  g+=uB*pool*pool*.13+L*.07;
  g*=(.78+.44*fib)*(.78+.44*nap);
  return g;
}`,
  },
  nebula: {
    take: 0.3,
    src: `vec3 mat(vec2 p, vec2 uv, float t, vec3 L, float la, float lb){
  vec2 q=p*1.7+vec2(t*.008,-t*.006)+1.3;
  vec2 w=vec2(fbm(q+vec2(1.7,9.2)+t*.012),fbm(q+vec2(8.3,2.8)-t*.010));
  float f=fbm(q+2.6*w);
  float g=fbm(q*2.4+w*2.1+3.);
  float cloud=smoothstep(.30,.72,f);
  float dust=smoothstep(.42,.74,g);
  vec3 c=uBg*.62+uA*cloud*(.34+.42*la+.2*lb)*(.30+1.05*g)+uB*smoothstep(.30,.66,w.x)*(.24+.42*lb)*(.35+.95*f);
  float core=clamp((cloud*g-.30)*2.6,0.,1.);
  c+=mix(uA,vec3(1.,.70,.62),.6)*core*core*.42;
  c*=1.-.62*dust*(1.-cloud);
  float st=stars(p+vec2(t*.0006,0.),.034,t)+.8*stars(p+vec2(7.1-t*.0011,3.3),.071,t*.7);
  spark=vec3(.92,.9,1.)*st*(.85-.55*cloud);
  return c;
}`,
  },
  polar: {
    take: 0.25,
    src: `vec3 mat(vec2 p, vec2 uv, float t, vec3 L, float la, float lb){
  vec3 c=mix(uBg*.75,uBg*1.05+uA*.10,smoothstep(.1,1.,uv.y));
  spark=vec3(.86,.95,1.)*(stars(p,.031,t)+.8*stars(p+5.3,.067,t*.8))*.62*(1.-uv.y*.55);
  vec3 au=vec3(0.);
  for(int i=0;i<3;i++){
    float k=float(i);
    float x=p.x*(1.5+k*.45)+k*3.71+t*.012*(k+1.);
    float low=.30+.19*k+.10*sin(x*2.3+t*.07+k)+.16*(n2(vec2(x*2.1,t*.035+k*4.))-.5);
    float y=low-uv.y;
    float ray=.30+.70*n2(vec2(x*19.+n2(vec2(x*3.,t*.06))*3.,t*.10+k*7.));
    float fold=.35+.65*n2(vec2(x*2.6+t*.05,k*9.));
    float v=smoothstep(-.012,.035,y)*exp(-max(y,0.)*(4.6-1.6*ray))*ray*fold;
    vec3 tint=mix(vec3(.16,.95,.66),mix(uA,uB,.3)*1.5,smoothstep(0.,.30,y));
    tint=mix(tint,vec3(.55,.35,.95),smoothstep(.22,.55,y)*.55);
    au+=tint*v*(1.-.24*k);
  }
  c+=au*(.50+.30*la)+L*.13;
  return c;
}`,
  },
  onyx: {
    take: 0.0,
    src: `vec3 mat(vec2 p, vec2 uv, float t, vec3 L, float la, float lb){
  vec2 q=p*1.25+3.;
  vec2 w=vec2(fbm(q*1.15),fbm(q*1.15+7.7));
  q+=(w-.5)*2.3;
  float n=fbm(q*1.9);
  float v1=pow(1.-abs(sin((q.x*.9+q.y*1.7+n*2.2)*1.75)),22.);
  float v2=pow(1.-abs(sin((q.x*2.1-q.y*1.2+n*3.1)*2.3+1.)),42.);
  float br=smoothstep(.25,.7,w.y);
  vec3 stone=uBg*.72+vec3(.050,.052,.060)*n*1.5+vec3(.03)*smoothstep(.45,.8,w.x);
  float sw=p.x*.8+p.y*.55-(mod(t*.055,2.9)-.75);
  float shine=exp(-sw*sw*5.5);
  vec3 gold=vec3(.90,.69,.36);
  vec3 c=stone*(1.+.55*shine)+L*.35;
  c+=gold*v1*br*(.26+.95*shine)+mix(gold,vec3(.85,.87,.95),.55)*v2*(.10+.34*shine);
  c+=vec3(.9,.92,1.)*shine*.018;
  return c;
}`,
  },
};

/** Große helle Flächen werden sanft gedeckelt, damit Schrift direkt auf dem Material überall lesbar bleibt. */
const MAIN = `
void main(){
  vec2 uv=gl_FragCoord.xy/uR;uv.y=1.-uv.y;
  vec2 px=uv*uC;vec2 p=px/800.;
  vec3 hit=vec3(0.);
  for(int i=0;i<4;i++){vec4 w=uW[i];if(w.w>0.){vec2 d=p-w.xy/800.;float r=length(d)+1e-4;float k=(r-w.z*.62)/(.05+.07*w.z);float am=w.w*exp(-w.z*1.7)*exp(-k*k);p+=d/r*am*.05*cos(k*2.2);hit+=uWc[i]*am*.55;}}
  float la=glow(uLa,uv,uC),lb=glow(uLb,uv,uC);
  vec3 c=mat(p,uv,uT,uCa*la+uCb*lb,la,lb);
  vec2 f=(px-uP.xy)/800.;c+=mix(uCa,uCb,.35)*exp(-dot(f,f)*26.)*uP.z*.34;
  float y=dot(c*c,vec3(.2126,.7152,.0722));
  if(y>.034)c*=sqrt((.034+.034*(1.-exp((.034-y)/.034)))/y);
  c+=hit+spark;
  c*=1.-.30*smoothstep(.55,1.,uv.y);
  c+=(h1(gl_FragCoord.xy+fract(uT)*61.)-.5)/150.;
  gl_FragColor=vec4(c,1.);
}`;

/* ------------------------------------------------------------- Farben */

const rgbCache = new Map<string, RGB>();
let ink: CanvasRenderingContext2D | null | undefined;
/** CSS-Farbe (auch Variablen) in den Tönen eines Tischdesigns als RGB von 0 bis 1 */
function rgbOf(color: string, design: ThemeId): RGB {
  const key = `${design}|${color}`;
  let v = rgbCache.get(key);
  if (v) return v;
  const probe = document.createElement('i');
  probe.className = 'theme-scope';
  probe.dataset.design = design;
  probe.style.cssText = `position:fixed;visibility:hidden;color:${color}`;
  document.body.appendChild(probe);
  const css = getComputedStyle(probe).color;
  probe.remove();
  if (ink === undefined) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    ink = c.getContext('2d', { willReadFrequently: true });
  }
  if (!ink) return [0.2, 0.2, 0.3];
  ink.clearRect(0, 0, 1, 1);
  ink.fillStyle = css;
  ink.fillRect(0, 0, 1, 1);
  const d = ink.getImageData(0, 0, 1, 1).data;
  v = [d[0]! / 255, d[1]! / 255, d[2]! / 255];
  rgbCache.set(key, v);
  return v;
}

/* ------------------------------------------------------------- Zeichnen */

interface Glow {
  c: RGB;
  x: number;
  y: number;
  s: number;
  o: number;
}
interface Wave {
  x: number;
  y: number;
  t: number;
  power: number;
  c: RGB;
}
interface Program {
  p: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
}

function build(gl: WebGLRenderingContext, id: ThemeId): Program | null {
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram();
  const v = shader(gl.VERTEX_SHADER, VERT);
  const f = shader(gl.FRAGMENT_SHADER, HEAD + MATERIALS[id].src + MAIN);
  if (!p || !v || !f) return null;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const locs = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    at: (name) => {
      if (!locs.has(name)) locs.set(name, gl.getUniformLocation(p, name));
      return locs.get(name) ?? null;
    },
  };
}

function context(canvas: HTMLCanvasElement, keep = false): WebGLRenderingContext | null {
  if (typeof WebGLRenderingContext === 'undefined') return null;
  // Rechnet nur der Hauptprozessor, lohnt es sich nicht (Prüfungen dürfen es erzwingen)
  const force = !!(globalThis as { __stichwerkGl?: boolean }).__stichwerkGl;
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !force, preserveDrawingBuffer: keep });
  if (!gl || gl.isContextLost()) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return gl;
}

interface Shot {
  design: ThemeId;
  /** Größe in CSS-Pixeln */
  w: number;
  h: number;
  time: number;
  a: Glow;
  b: Glow;
  finger: { x: number; y: number; z: number };
  waves: readonly { x: number; y: number; age: number; power: number; c: RGB }[];
}

function paint(gl: WebGLRenderingContext, pr: Program, s: Shot): void {
  const { at } = pr;
  const m = MATERIALS[s.design].take;
  const mix = (x: RGB, y: RGB): RGB => [x[0] + (y[0] - x[0]) * m, x[1] + (y[1] - x[1]) * m, x[2] + (y[2] - x[2]) * m];
  gl.useProgram(pr.p);
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.uniform2f(at('uR'), gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.uniform2f(at('uC'), s.w, s.h);
  gl.uniform1f(at('uT'), s.time);
  gl.uniform3fv(at('uBg'), rgbOf('var(--color-bg)', s.design));
  gl.uniform3fv(at('uA'), mix(rgbOf('var(--amb-a)', s.design), s.a.c));
  gl.uniform3fv(at('uB'), mix(rgbOf('var(--amb-b)', s.design), s.b.c));
  gl.uniform3fv(at('uCa'), s.a.c);
  gl.uniform3fv(at('uCb'), s.b.c);
  gl.uniform4f(at('uLa'), s.a.x / 100, s.a.y / 100, s.a.s / 100, s.a.o);
  gl.uniform4f(at('uLb'), s.b.x / 100, s.b.y / 100, s.b.s / 100, s.b.o);
  gl.uniform4f(at('uP'), s.finger.x, s.finger.y, s.finger.z, 0);
  const w = new Float32Array(16);
  const c = new Float32Array(12);
  s.waves.slice(0, 4).forEach((v, i) => {
    w.set([v.x, v.y, v.age, v.power], i * 4);
    c.set(v.c, i * 3);
  });
  gl.uniform4fv(at('uW[0]'), w);
  gl.uniform3fv(at('uWc[0]'), c);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/* ---------------------------------------------------------- Laufende Bühne */

export interface Backdrop {
  design: (id: ThemeId) => void;
  lights: (l: readonly Light[]) => void;
  wave: (x: number, y: number, color: string, power?: number) => void;
  /** Etwas Undurchsichtiges liegt darüber: nicht rechnen */
  covered: (on: boolean) => void;
  destroy: () => void;
}

/** Rechenpunkte je Bild; hält ein Gerät nicht mit, geht es stufenweise herunter, nach der letzten Stufe steht das Bild */
const BUDGET = [420_000, 220_000, 110_000, 60_000];
/** Nächste Stufe, wenn ein Bild im Schnitt `gap` ms braucht: gleich die, die rechnerisch wieder flüssig läuft */
export const coarser = (level: number, gap: number): number => {
  const fits = (BUDGET[Math.min(level, BUDGET.length - 1)]! * 33) / gap;
  const i = BUDGET.findIndex((b) => b <= fits);
  return Math.max(level + 1, i < 0 ? BUDGET.length : i);
};
/** So viel Zeit (ms) darf in 60 Bildern verloren gehen, bevor das Bild gröber wird */
const PATIENCE = 900;
/** So lange (ms) läuft das Material ohne Berührung weiter */
const REST = 45_000;
const WAVE_LIFE = 2.6;

/** Startet den Hintergrund auf `canvas`; `null`, wenn das Gerät ihn nicht flüssig zeichnen kann. */
export function startBackdrop(canvas: HTMLCanvasElement, first: { design: ThemeId; lights: readonly Light[] }, quiet: () => boolean, onLost: () => void): Backdrop | null {
  const gl = context(canvas);
  if (!gl) return null;
  const programs = new Map<ThemeId, Program | null>();
  const program = (id: ThemeId) => {
    if (!programs.has(id)) programs.set(id, build(gl, id));
    return programs.get(id) ?? null;
  };
  if (!program(first.design)) return null;

  let design = first.design;
  const glowOf = (l: Light | undefined): Glow => (l ? { c: rgbOf(l.c, design), x: l.x, y: l.y, s: l.s, o: l.o } : { c: rgbOf('var(--amb-b)', design), x: 50, y: 0, s: 100, o: 0 });
  let wanted = first.lights;
  let toA = glowOf(wanted[0]);
  let toB = glowOf(wanted[1]);
  let a: Glow = { ...toA };
  let b: Glow = { ...toB };
  let waves: Wave[] = [];
  const finger = { x: 0, y: 0, z: 0, tx: 0, ty: 0, on: false, seen: 0 };
  let w = 1;
  let h = 1;
  let level = 0;
  let time = 21;
  let speed = 1;
  let raf = 0;
  let last = 0;
  let saved = 0;
  let touched = performance.now();
  let covered = false;
  let dead = false;
  let began = 0;
  let seen = 0;
  let sum = 0;
  let behind = 0;

  const size = () => {
    w = Math.max(1, canvas.clientWidth);
    h = Math.max(1, canvas.clientHeight);
    const k = Math.min(window.devicePixelRatio || 1, 1.25, Math.sqrt(BUDGET[Math.min(level, BUDGET.length - 1)]! / (w * h)));
    const cw = Math.max(1, Math.round(w * k));
    const ch = Math.max(1, Math.round(h * k));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
  };
  const draw = (now: number) => {
    const pr = program(design);
    if (!pr || dead) return;
    paint(gl, pr, { design, w, h, time, a, b, finger, waves: waves.map((v) => ({ ...v, age: (now - v.t) / 1000 })) });
  };
  const near = (g: Glow, t: Glow, k: number): boolean => {
    let far = 0;
    const go = (from: number, to: number, unit: number) => {
      far = Math.max(far, Math.abs(to - from) / unit);
      return from + (to - from) * k;
    };
    g.c = [go(g.c[0], t.c[0], 0.6), go(g.c[1], t.c[1], 0.6), go(g.c[2], t.c[2], 0.6)];
    g.x = go(g.x, t.x, 100);
    g.y = go(g.y, t.y, 100);
    g.s = go(g.s, t.s, 100);
    g.o = go(g.o, t.o, 1);
    return far > 0.004;
  };
  const frame = (now: number) => {
    raf = 0;
    if (dead || covered || document.hidden) return;
    const gap = last ? now - last : 16;
    last = now;
    const dt = Math.min(0.08, gap / 1000);
    // Kommt das Gerät nicht hinterher, wird das Bild gröber. Die erste Sekunde zählt nicht: Da baut sich die Seite noch auf.
    began ||= now;
    if (now - began > 1200 && gap < 400) {
      seen++;
      sum += gap;
      if (gap > 42) behind += gap - 33;
      const late = behind > PATIENCE && level < BUDGET.length;
      if (late) {
        level = coarser(level, sum / seen);
        size();
      }
      if (late || seen >= 60) seen = sum = behind = 0;
    }
    const rest = now - touched > REST || level >= BUDGET.length;
    speed += ((rest ? 0 : 1) - speed) * (1 - Math.exp(-dt * (rest ? 0.9 : 3)));
    time += dt * speed;
    const k = 1 - Math.exp(-dt * 2.8);
    const movingA = near(a, toA, k);
    const movingB = near(b, toB, k);
    waves = waves.filter((v) => now - v.t < WAVE_LIFE * 1000);
    const lit = finger.on || now - finger.seen < 1400;
    const kf = 1 - Math.exp(-dt * 9);
    finger.x += (finger.tx - finger.x) * kf;
    finger.y += (finger.ty - finger.y) * kf;
    finger.z += ((lit ? 1 : 0) - finger.z) * (1 - Math.exp(-dt * (lit ? 7 : 2.4)));
    const busy = movingA || movingB || waves.length > 0 || finger.z > 0.012;
    saved += gap;
    if (busy || saved >= 31) {
      saved = 0;
      draw(now);
    }
    if (busy || speed > 0.012) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const wake = () => {
    touched = performance.now();
    if (raf || dead || covered || document.hidden) return;
    if (quiet()) {
      a = { ...toA };
      b = { ...toB };
      waves = [];
      finger.z = 0;
      draw(touched);
      return;
    }
    last = began = 0;
    raf = requestAnimationFrame(frame);
  };
  const wave = (x: number, y: number, color: string | RGB, power = 1) => {
    if (quiet() || dead || covered) return;
    waves = [...waves.slice(-3), { x, y, t: performance.now(), power, c: typeof color === 'string' ? rgbOf(color, design) : color }];
    wake();
  };

  const down = (e: PointerEvent) => {
    finger.tx = e.clientX;
    finger.ty = e.clientY;
    if (finger.z < 0.05) {
      finger.x = e.clientX;
      finger.y = e.clientY;
    }
    finger.on = e.pointerType !== 'mouse';
    finger.seen = performance.now();
    wave(e.clientX, e.clientY, a.c, 0.42);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && !finger.on) return;
    if (quiet()) return;
    finger.tx = e.clientX;
    finger.ty = e.clientY;
    finger.seen = performance.now();
    wake();
  };
  const up = () => {
    finger.on = false;
    finger.seen = performance.now() - 1200;
  };
  const visible = () => {
    if (!document.hidden) wake();
  };
  const lost = (e: Event) => {
    e.preventDefault();
    dead = true;
    onLost();
  };
  const opt = { passive: true, capture: true } as const;
  window.addEventListener('pointerdown', down, opt);
  window.addEventListener('pointermove', move, opt);
  window.addEventListener('pointerup', up, opt);
  window.addEventListener('pointercancel', up, opt);
  window.addEventListener('wheel', wake, opt);
  window.addEventListener('keydown', wake, opt);
  document.addEventListener('visibilitychange', visible);
  canvas.addEventListener('webglcontextlost', lost);
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    size();
    draw(performance.now());
  });
  ro?.observe(canvas);
  size();
  draw(touched);
  wake();

  return {
    design: (id) => {
      if (!program(id)) return;
      design = id;
      toA = glowOf(wanted[0]);
      toB = glowOf(wanted[1]);
      // Das neue Material steht sofort im richtigen Licht (der Wechsel breitet sich als Kreis aus)
      a = { ...toA };
      b = { ...toB };
      draw(performance.now());
      wake();
    },
    lights: (l) => {
      wanted = l;
      toA = glowOf(l[0]);
      toB = glowOf(l[1]);
      wake();
    },
    wave,
    covered: (on) => {
      covered = on;
      if (!on) wake();
    },
    destroy: () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('pointerdown', down, opt);
      window.removeEventListener('pointermove', move, opt);
      window.removeEventListener('pointerup', up, opt);
      window.removeEventListener('pointercancel', up, opt);
      window.removeEventListener('wheel', wake, opt);
      window.removeEventListener('keydown', wake, opt);
      document.removeEventListener('visibilitychange', visible);
      canvas.removeEventListener('webglcontextlost', lost);
    },
  };
}

/* --------------------------------------------------------- Materialproben */

const samples = new Map<ThemeId, string>();
/**
 * Standbilder der Materialien für die Auswahl des Tischdesigns, eins nach dem anderen, damit die Seite flüssig bleibt.
 * `each` bekommt jedes fertige Bild; ohne Grafikkarte kommt nichts. Rückgabe bricht ab.
 */
export function materialSamples(ids: readonly ThemeId[], each: (id: ThemeId, url: string) => void, w = 240, h = 300): () => void {
  const todo = ids.filter((id) => {
    const hit = samples.get(id);
    if (hit) each(id, hit);
    return !hit;
  });
  let gl: WebGLRenderingContext | null = null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  let timer = 0;
  const free = () => gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const next = () => {
    const id = todo.shift();
    if (!id) return free();
    gl ??= context(canvas, true);
    const pr = gl && build(gl, id);
    if (!gl || !pr) return;
    paint(gl, pr, {
      design: id,
      w: w * 1.7,
      h: h * 1.7,
      time: 21,
      a: { c: rgbOf('var(--amb-a)', id), x: 12, y: -4, s: 130, o: 0.7 },
      b: { c: rgbOf('var(--amb-b)', id), x: 96, y: 30, s: 120, o: 0.5 },
      finger: { x: 0, y: 0, z: 0 },
      waves: [],
    });
    const url = canvas.toDataURL('image/jpeg', 0.86);
    gl.deleteProgram(pr.p);
    samples.set(id, url);
    each(id, url);
    timer = window.setTimeout(next, 16);
  };
  if (todo.length) timer = window.setTimeout(next, 120);
  return () => {
    clearTimeout(timer);
    free();
  };
}
