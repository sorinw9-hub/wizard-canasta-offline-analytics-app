/* Blau: Ritter mit Schwert vor Bergen */
const vec3 GLOW_POS = vec3(0), GLOW_COL = vec3(0); const float GLOW_R = .1, GLOW_FALL = 1.;
const vec3 KEY_DIR = normalize(vec3(-.62, .55, .62)), KEY_COL = vec3(1.75, 1.72, 1.70);
const vec3 AMB_UP = vec3(.30, .46, .70), AMB_DN = vec3(.07, .11, .19);
const vec3 RIM_DIR = normalize(vec3(.8, .4, -.2)), RIM_COL = vec3(.60, 1.05, 1.7);
vec3 hp(vec3 p) { p.xz = rot(.42) * p.xz; p.yz = rot(.03) * p.yz; return p; }
vec2 map(vec3 p) {
  vec3 q = hp(p), s = vec3(abs(q.x), q.yz);
  /* Helm mit Visier */
  float h = ell(q - vec3(0, .11, -.05), vec3(.395, .46, .46));
  h = sm(h, con(q, vec3(0, -.30, -.04), vec3(0, -.52, -.03), .34, .37), .10);
  h = sm(h, ell(vec3(s.x, q.y * .5, q.z) - vec3(0, .03, 0), vec3(.030, .32, .53)), .03);
  float v = ell(q - vec3(0, -.06, .05), vec3(.385, .36, .46));
  v = sm(v, con(q, vec3(0, -.10, .32), vec3(0, -.14, .60), .20, .045), .20);
  v = max(v, -(q.z - .02)); v = max(v, q.y - .24 + .25 * s.x * s.x);
  v -= .018;
  float y = q.y - .055 - .10 * s.x * s.x;
  v = max(v, -max(abs(y) - .020, .03 - q.z)); h = max(h, -max(abs(y) - .020, .03 - q.z));
  for (int i = 0; i < 6; i++) { vec2 c = vec2(.10 + .075 * float(i % 3), -.16 - .085 * float(i / 3)); v = max(v, -(length(vec2(s.x, q.y) - c) - .016 - (q.z < .1 ? -1. : 0.))); }
  float hd = min(h, v);
  hd = sm(hd, abs(length(vec2(q.y - .055, q.z + .02) * vec2(1., 1.)) - .0) < 0. ? 1. : con(s, vec3(.37, .05, -.02), vec3(.42, .05, -.02), .055, .05), .01);
  vec2 r = vec2(hd, 6.);
  r = un(r, vec2(max(ell(q - vec3(0, .0, .0), vec3(.36, .42, .42)), -1.), 12.));
  /* Federbusch */
  float f = bez(q, vec3(0, .50, -.10), vec3(.02, 1.06, -.25), vec3(.34, .92, -.85), .085, .11);
  f = sm(f, bez(q, vec3(0, .52, -.12), vec3(.10, .96, -.55), vec3(.50, .36, -1.10), .07, .13), .10);
  r = un(r, vec2(hair(f, q.yxz + q.zyx * .5, 22., .034), 3.));
  /* Halsberge, Brustpanzer */
  float g = con(p, vec3(0, -.58, -.04), vec3(0, -.80, -.05), .38, .47) + .012 * sin(p.y * 62.);
  float b = ell(p - vec3(0, -1.48, .02), vec3(.66, .78, .52)); b = sm(b, ell(p - vec3(0, -1.42, .30), vec3(.05, .55, .30)), .18);
  b = min(b, con(p, vec3(0, -2.15, .0), vec3(0, -3.2, 0), .60, .86) + .020 * sin(p.y * 26.));
  float arm = min(g, b);
  vec3 a = vec3(abs(p.x), p.yz);
  for (int i = 0; i < 4; i++) { float t = float(i); arm = min(arm, max(ell(a - vec3(.74 + .065 * t, -.99 - .135 * t, -.02), vec3(.36 - .02 * t, .27, .37 - .02 * t)), -(a.y + 1.06 + .135 * t + .35 * (a.x - .75)))); }
  float ar = con(p, vec3(-.92, -1.35, -.02), vec3(-1.12, -1.92, .16), .17, .16);
  ar = min(ar, con(p, vec3(-1.12, -1.92, .16), vec3(-.90, -1.70, .58), .155, .125));
  ar = min(ar, length(p - vec3(-1.13, -1.93, .17)) - .19);
  ar = min(ar, con(p, vec3(-.96, -1.76, .48), vec3(-.91, -1.70, .58), .17, .15));
  float al = con(p, vec3(.94, -1.35, -.02), vec3(1.10, -2.10, .10), .17, .15);
  al = min(al, length(p - vec3(1.11, -2.10, .12)) - .18); al = min(al, con(p, vec3(1.10, -2.10, .10), vec3(.94, -2.75, .40), .15, .13));
  arm = min(arm, min(ar, al));
  r = un(r, vec2(arm, 6.));
  r = un(r, vec2(fist(p, vec3(-.86, -1.66, .66), 1.), 6.));
  /* Schwert */
  vec3 w = p - vec3(-.86, 0, .66); w.xy = rot(.03) * w.xy; w.xz = rot(.35) * w.xz;
  float bl = max(abs(w.x) * .96 + abs(w.z) * 1.9 - .088 * smoothstep(.60, .20, w.y), max(-1.36 - w.y, w.y - .60)) * .7;
  r = un(r, vec2(bl, 7.));
  float gr = con(vec3(abs(w.x), w.yz), vec3(0, -1.38, 0), vec3(.34, -1.33, 0), .050, .038);
  gr = min(gr, length(w - vec3(0, -2.06, 0)) - .085);
  r = un(r, vec2(gr, 8.));
  r = un(r, vec2(cap(w, vec3(0, -1.4, 0), vec3(0, -2.0, 0), .040), 9.));
  /* Umhang */
  float an = atan(p.x, p.z + .5);
  float um = con(p, vec3(0, -1.04, -.42), vec3(0, -3.7, -.52), .82, 1.30) + ridge(noise2(vec2(an * 6., p.y * .35))) * .34 - .08;
  um = max(um, p.z - .12 - .10 * sin(p.y * 2.));
  um = sm(um, bez(a, vec3(.50, -.80, .10), vec3(.78, -.78, .02), vec3(1.04, -1.04, -.26), .105, .17) + .05 * ridge(noise(p * 7.)), .12);
  r = un(r, vec2(um, 5.));
  /* Mantelschließen mit Kette */
  float ke = bez(a, vec3(0, -1.055, .56), vec3(.24, -1.045, .54), vec3(.47, -.86, .30), .026, .026) + .010 * sin(a.x * 95.);
  ke = min(ke, length((a - vec3(.49, -.845, .29)) * vec3(1., 1., 1.5)) - .092); ke = sx(ke, -(abs(length((a - vec3(.49, -.845, .29)).xy) - .055) - .010), .01);
  r = un(r, vec2(ke, 8.));
  return r;
}
void camera(vec2 uv, out vec3 ro, out vec3 rd) { ro = vec3(.06, -.34, 11.); rd = normalize(vec3(uv * .372, -1.)); }
float peaks(float x, float s) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * (1. - abs(noise2(vec2(x, s)) * 2. - 1.)); x = x * 2.1 + 1.7; a *= .48; } return v; }
vec3 backdrop(vec2 uv) {
  vec2 wv = vec2(fbm2(uv * 4. + 3.), fbm2(uv * 4. + 9.));
  float c1 = fbm2(uv * vec2(3.2, 7.5) + 1.5 * wv + vec2(1., 6.)), c2 = fbm2(uv * vec2(9., 17.) + 2. * wv);
  vec3 c = mix(vec3(.55, .74, .84), vec3(.030, .13, .34), smoothstep(-.10, .50, uv.y));
  c = mix(c, vec3(.80, .88, .92), smoothstep(.47, .74, c1 * .62 + c2 * .38) * .85);
  c = mix(c, vec3(.055, .14, .27), smoothstep(.52, .28, c1) * .6);
  float h1 = .030 + .50 * (peaks(uv.x * 2.1 + .35, 3.) - .55) + .10 * uv.x * uv.x, h2 = -.17 + .30 * (peaks(uv.x * 3.1 + 5., 8.) - .55);
  float sn = fbm2(vec2(uv.x * 30., uv.y * 12.) + 4. * (uv.y - h1));
  vec3 m1 = mix(vec3(.13, .26, .42), vec3(.74, .84, .90), smoothstep(.42, .60, sn + .9 * (uv.y - h1 + .13)));
  c = mix(c, mix(m1, vec3(.42, .60, .72), .30), smoothstep(.003, -.003, uv.y - h1));
  c = mix(c, mix(vec3(.030, .085, .14), vec3(.10, .22, .30), fbm2(uv * 24.)), smoothstep(.003, -.003, uv.y - h2));
  float la = smoothstep(-.298, -.302, uv.y); c = mix(c, mix(vec3(.10, .27, .38), vec3(.38, .58, .68), smoothstep(.45, .8, noise2(vec2(uv.x * 9., uv.y * 130.)))), la);
  return c;
}
vec3 env(vec3 d) { vec3 c = mix(vec3(.030, .055, .075), vec3(.30, .48, .66), smoothstep(-.25, .55, d.y)); c *= .55 + .9 * noise(d * 3.2 + 2.); return c + vec3(2.6, 2.5, 2.3) * pow(sat(dot(d, KEY_DIR)), 14.); }
M material(vec3 p, vec3 n, vec3 rd, float id) {
  vec3 q = hp(p);
  if (id < 3.5) return M(mix(vec3(.018, .060, .22), vec3(.11, .24, .52), sat(.5 + 1.4 * strands(q.yxz + q.zyx * .5, 24.))), .05, 9., .2, vec3(0));
  if (id < 5.5) return M(mix(vec3(.014, .040, .155), vec3(.040, .095, .29), fbm(p * 4.)), .04, 8., .1, vec3(0));
  if (id < 6.5) { float d = fbm(p * 7.); return M(vec3(.09, .10, .12) * (.5 + d), .25, 20., 0., env(reflect(rd, n)) * (.45 + .65 * d)); }
  if (id < 7.5) return M(vec3(.16), .5, 40., 0., env(reflect(rd, n)) * 1.15);
  if (id < 8.5) return M(vec3(.46, .27, .06), .6, 22., 0., vec3(.10, .07, .02));
  if (id < 9.5) return M(vec3(.07, .035, .02), .1, 9., 0., vec3(0));
  return M(vec3(.004), 0., 1., 0., vec3(0));
}
vec3 finish(vec3 c, vec2 uv) {
  c *= 1. - .55 * smoothstep(.34, .64, length(uv * vec2(1.15, .92)));
  c = c / (1. + c * .36) * 1.22; float g = dot(c, vec3(.3, .59, .11)); c = max(mix(vec3(g) * vec3(.92, 1., 1.08), c, 1.12), 0.); return c * mix(.74, 1.08, smoothstep(.0, .35, g));
}
