#version 300 es
precision highp float;
precision highp int;
uniform vec2 R;
uniform vec2 J;
layout(location = 0) out vec4 outC;
const float PI = 3.14159265;
#define sat(x) clamp(x, 0., 1.)

/* ---------- Rauschen ---------- */
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float noise2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float fbm2(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * noise2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= .5; } return s; }

/* ---------- Formen ---------- */
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sm(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float sx(float a, float b, float k) { return -sm(-a, -b, k); }
float ell(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.) / k1; }
float cap(vec3 p, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / dot(ba, ba)); return length(pa - ba * h) - r; }
/** Kapsel mit zwei Radien */
float con(vec3 p, vec3 a, vec3 b, float r1, float r2) { vec3 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / dot(ba, ba)); return length(pa - ba * h) - mix(r1, r2, h); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float tor(vec3 p, float R0, float r) { return length(vec2(length(p.xz) - R0, p.y)) - r; }
float cyl(vec3 p, float h, float r) { vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h); return min(max(d.x, d.y), 0.) + length(max(d, 0.)); }
/** gebogene Kapsel: Bezier-Kurve a-b-c, näherungsweise in acht Stücken */
float bez(vec3 p, vec3 a, vec3 b, vec3 c, float r1, float r2) {
  float d = 1e9; vec3 q = a;
  for (int i = 1; i <= 9; i++) { float t = float(i) / 9.; vec3 w = mix(mix(a, b, t), mix(b, c, t), t); d = sm(d, con(p, q, w, mix(r1, r2, t - .111), mix(r1, r2, t)), .25 * min(r1, .12)); q = w; }
  return d;
}
vec2 un(vec2 a, vec2 b) { return a.x < b.x ? a : b; }

/* ---------- Kopf: Höhe 1, Gesicht nach +z ---------- */
/** x: Abstand Haut, y: Abstand Augapfel; lidOpen 0 … 1, smile -1 … 1, age 0 … 1 */
vec2 head(vec3 p, float lidOpen, float smile, float age, float fem) {
  p.x *= 1. + .05 * fem;
  vec3 q = vec3(abs(p.x), p.yz);
  float d = ell(p - vec3(0, .13, -.06), vec3(.355, .39, .43));
  d = sm(d, ell(p - vec3(0, -.16, .08), vec3(.262 - .028 * fem, .36, .30)), .16);
  d = sm(d, length(q - vec3(.185, -.10, .245)) - .085, .13);
  d = sm(d, ell(p - vec3(0, -.425, .265), vec3(.105 - .03 * fem, .075, .09 - .01 * fem)), .11);
  /* Augenhöhlen */
  d = sx(d, -(ell(q - vec3(.145, -.012, .42), vec3(.10, .066, .125))), .075);
  /* Brauenbogen */
  d = sm(d, con(q, vec3(.045, .052, .372), vec3(.235, .052, .262), .036 - .016 * fem, .024 - .008 * fem), .05);
  /* Nase */
  float n = con(p, vec3(0, .035, .366), vec3(0, -.165 + .012 * fem, .475 - .045 * fem), .026 - .004 * fem, .046 - .015 * fem);
  n = sm(n, length(q - vec3(.046, -.178, .415)) - .034, .035);
  n = sx(n, -(ell(q - vec3(.024, -.208, .435), vec3(.014, .012, .022))), .012);
  d = sm(d, n, .045);
  /* Falten */
  d = sx(d, -(cap(q, vec3(.082, -.175, .395), vec3(.135, -.30, .315), .006)), .03 + .025 * age);
  /* Mund */
  float mx = q.x * q.x * smile * 3.2;
  vec3 m = vec3(q.x, p.y - mx, p.z);
  float up = con(m, vec3(0, -.281, .372), vec3(.088, -.292, .318), .020 + .006 * fem, .006);
  float lo = con(m, vec3(0, -.326, .366), vec3(.078, -.312, .320), .026 + .007 * fem, .008);
  d = sm(d, up, .022);
  d = sm(d, lo, .024);
  d = sx(d, -(con(m, vec3(0, -.303, .402), vec3(.10, -.300, .335), .0045, .003)), .012);
  /* Ohren */
  float e = ell(q - vec3(.352, -.04, -.03), vec3(.035, .115, .070));
  e = sx(e, -(ell(q - vec3(.392, -.03, -.015), vec3(.03, .075, .042))), .02);
  d = sm(d, e, .03);
  /* Lider */
  vec3 ec = q - vec3(.145, -.022, .292);
  float eye = length(ec) - .070;
  float lid = length(ec) - .0785;
  float ang = atan(ec.y, ec.z);
  float openU = mix(-.05, .40 + .10 * fem, lidOpen), openL = mix(-.06, -.30, lidOpen);
  float shape = ec.x * ec.x * 14.;
  float cut = max(ang - (openU - shape), (openL + shape * .6) - ang) * .075;
  lid = max(lid, -(-cut > 0. ? -cut : -cut));
  lid = max(length(ec) - .0785, cut > 0. ? -1. : .006);
  d = sm(d, max(length(ec) - .0785, -cut), .012);
  return vec2(d, eye);
}

/* ---------- Werkstoff ---------- */
struct M { vec3 a; float sp, gl, sss; vec3 em; };
float strands(vec3 p, float f) { return (noise(vec3(p.x * f, p.y * f * .16, p.z * f)) - .5) + .5 * (noise(vec3(p.x * f * 2.3, p.y * f * .3, p.z * f * 2.3)) - .5); }
/** Haar: Strähnen nur in der Nähe der Oberfläche berechnen */
float hair(float d, vec3 p, float f, float a) { return d > .2 ? d - .06 : d + strands(p, f) * a; }
/** Falten: Grat-Rauschen */
float ridge(float x) { return .5 - abs(x - .5); }
M skin(vec3 q, vec3 tone, float red) {
  vec3 a = tone; a = mix(a, tone * vec3(1.05, .62, .55), smoothstep(.17, .04, length(q - vec3(0, -.17, .46))) * red);
  a = mix(a, tone * vec3(1.02, .70, .62), smoothstep(.15, .03, length(vec3(abs(q.x), q.yz) - vec3(.19, -.13, .30))) * red * .8);
  a = mix(a, tone * vec3(.80, .42, .40), smoothstep(.030, .010, abs(q.y + .303)) * smoothstep(.115, .07, abs(q.x)) * step(.28, q.z) * .8);
  a *= .88 + .24 * noise(q * 13.);
  return M(a, .13, 16., 1., vec3(0));
}
M eyeball(vec3 q, vec2 look, vec3 iris) {
  vec3 e = normalize(vec3(abs(q.x), q.yz) - vec3(.145, -.022, .292)); e.x *= sign(q.x); float r = length(e.xy - look);
  vec3 a = r < .47 ? iris : vec3(.66, .61, .54); if (r < .24) a = vec3(.01);
  return M(a, .8, 80., 0., vec3(0));
}

/* ---------- Hände ---------- */
/** Faust um einen senkrechten Stab durch c; s = 1: Handrücken links, -1: rechts */
float fist(vec3 p, vec3 c, float s) {
  p -= c; p.x *= s;
  float h = ell(p - vec3(-.04, 0, -.06), vec3(.12, .18, .10));
  for (int i = 0; i < 4; i++) { float y = .14 - float(i) * .088; h = sm(h, bez(p, vec3(-.12, y, -.05), vec3(-.04, y + .01, .18), vec3(.11, y - .01, .04), .046, .036), .016); }
  return sm(h, bez(p, vec3(.05, .09, -.08), vec3(.13, .18, .06), vec3(.02, .24, .12), .048, .036), .03);
}
/** offene Hand, Finger nach +y, Handfläche nach +z, Daumen links */
float palm(vec3 k) {
  float h = ell(k, vec3(.125, .15, .065));
  for (int i = 0; i < 4; i++) { float a = -.40 + float(i) * .25; vec3 o = vec3(sin(a), cos(a), 0.); h = sm(h, bez(k, o * .10, o * .25 + vec3(0, 0, .015), o * (.37 - .03 * abs(float(i) - 1.4)) + vec3(0, 0, .085), .040, .027), .02); }
  h = sm(h, bez(k, vec3(-.07, -.05, .02), vec3(-.19, .02, .05), vec3(-.22, .13, .09), .045, .030), .03);
  return sm(h, con(k, vec3(0, -.05, 0), vec3(.02, -.35, -.05), .075, .085), .05);
}
/** Fels/Bruchstück */
float stone(vec3 t, float z, float a) { t.xy = rot(a) * t.xy; t.yz = rot(a * 1.4) * t.yz; return (box(t, vec3(z, z * .70, z * .8), z * .2) + .5 * z * (noise(t * 2.2 / z) - .5)) * .8; }
