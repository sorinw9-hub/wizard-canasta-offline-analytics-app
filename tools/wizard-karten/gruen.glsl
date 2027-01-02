/* Grün: Jägerin mit Bogen im Wald */
const vec3 GLOW_POS = vec3(0), GLOW_COL = vec3(0); const float GLOW_R = .1, GLOW_FALL = 1.;
const vec3 KEY_DIR = normalize(vec3(-.42, .46, .80)), KEY_COL = vec3(1.80, 1.66, 1.02);
const vec3 AMB_UP = vec3(.34, .48, .28), AMB_DN = vec3(.09, .13, .08);
const vec3 RIM_DIR = normalize(vec3(.7, .5, -.2)), RIM_COL = vec3(.75, 1.7, .70);
vec3 hp(vec3 p) { p.xz = rot(.40) * p.xz; p.yz = rot(.05) * p.yz; return p; }
vec2 map(vec3 p) {
  vec3 q = hp(p), s = vec3(abs(q.x), q.yz);
  vec2 hd = head(q, .74, .7, 0., 1.);
  vec2 r = un(vec2(sm(hd.x, con(p, vec3(0, -.3, -.06), vec3(0, -.9, -.12), .135, .17), .07), 1.), vec2(hd.y, 2.));
  r = un(r, vec2(bez(s, vec3(.050, .080, .385), vec3(.15, .145, .37), vec3(.265, .085, .26), .010, .005), 12.));
  /* Haar: Scheitel, lange Strähnen nach vorn */
  float h = ell(q - vec3(0, .15, -.08), vec3(.385, .41, .45));
  h = max(h, -(ell(q - vec3(0, -.06, .36), vec3(.255, .40, .36))));
  h = sm(h, bez(s, vec3(.29, .26, .18), vec3(.42, -.30, .18), vec3(.34, -1.42, .46), .060, .075), .08);
  h = sm(h, bez(s, vec3(.33, .10, .02), vec3(.47, -.50, .10), vec3(.45, -1.25, .36), .075, .050), .08);
  r = un(r, vec2(hair(h, q + vec3(.05 * sin(q.y * 6.), 0, 0), 28., .030), 3.));
  /* Kapuze */
  float ho = ell(q - vec3(0, .15, -.13), vec3(.52, .58, .56)); ho = sm(ho, con(q, vec3(0, .30, -.30), vec3(0, .36, -.86), .36, .08), .22);
  ho = sm(ho, con(q, vec3(0, -.35, -.20), vec3(0, -.80, -.12), .44, .52), .20);
  float op = ell(q - vec3(0, -.10, .42), vec3(.39, .66, .62)); ho = sx(ho, -op, .05); ho = max(ho, -(ell(q - vec3(0, .10, -.10), vec3(.455, .52, .50))));
  ho += .035 * ridge(noise(q * 5.5));
  r = un(r, vec2(ho, 5.));
  /* Schultertuch und Umhang */
  float an = atan(p.x, p.z + .25);
  float ro = con(p, vec3(0, -.98, -.14), vec3(0, -3.9, -.1), .50, .98);
  ro = sm(ro, con(vec3(abs(p.x), p.yz), vec3(.14, -.80, -.12), vec3(.62, -1.06, -.12), .20, .22), .22);
  ro += ridge(noise2(vec2(an * 4.8 + .3 * sin(p.y * 1.4), p.y * .42 + 5.))) * .26 * smoothstep(-.7, -1.7, p.y) - .04;
  float ar = con(p, vec3(-.66, -1.12, -.08), vec3(-1.06, -1.72, .20), .22, .17);
  ar = sm(ar, con(p, vec3(-1.06, -1.72, .20), vec3(-.96, -1.24, .60), .17, .13), .12) + .05 * ridge(noise(p * 6.)) - .015;
  ro = sm(ro, ar, .06);
  float al = con(p, vec3(.66, -1.10, -.10), vec3(.86, -1.95, .02), .225, .180); al = sm(al, con(p, vec3(.86, -1.95, .02), vec3(.74, -2.9, .30), .180, .16), .14) + .06 * ridge(noise(p * vec3(6., 4., 6.))) - .02; ro = sm(ro, al, .10);
  r = un(r, vec2(ro, 5.5));
  r = un(r, vec2(con(p, vec3(-1.00, -1.48, .42), vec3(-.955, -1.22, .62), .150, .125) + .008 * sin(p.y * 60.), 9.));
  /* Brustgurt, Spange */
  vec3 g = p; float be = abs(dot(g.xy - vec2(0, -1.5), normalize(vec2(.62, .8)))) - .055; r = un(r, vec2(max(abs(ro) - .030, max(be, -.0 - p.z)), 9.));
  vec3 le = p - vec3(-.02, -.94, .52); r = un(r, vec2(max(length(le * vec3(1.5, .9, 1.4) + vec3(.07, 0, 0)) - .15, length(le * vec3(1.5, .9, 1.4) - vec3(.07, 0, 0)) - .15), 8.));
  /* Bogen und Sehne */
  vec3 w = p - vec3(-.93, -1.02, .70); w.xy = rot(-.05) * w.xy; vec3 v = vec3(w.x, abs(w.y), w.z);
  float bo = bez(v, vec3(0, -.01, 0), vec3(-.06, .95, 0), vec3(.34, 1.50, 0), .050, .020); bo = sm(bo, bez(v, vec3(.34, 1.50, 0), vec3(.40, 1.60, 0), vec3(.34, 1.74, 0), .020, .012), .03);
  r = un(r, vec2(bo, 6.));
  r = un(r, vec2(cap(v, vec3(.36, 0, 0), vec3(.36, 1.62, 0), .007), 13.));
  r = un(r, vec2(fist(p, vec3(-.93, -1.03, .70), 1.), 1.));
  /* Köcher mit Pfeilen hinter der Schulter */
  vec3 ko = p - vec3(.62, -.72, -.46); ko.xy = rot(-.42) * ko.xy;
  r = un(r, vec2(max(cyl(ko - vec3(0, -.4, 0), .55, .16), -cyl(ko - vec3(0, .12, 0), .12, .13)), 9.));
  for (int i = 0; i < 4; i++) { float a = float(i) * 1.57 + .4; vec3 o = ko - vec3(cos(a) * .075, .10 * float(i % 2), sin(a) * .075); r = un(r, vec2(cap(o, vec3(0, -.2, 0), vec3(0, .60, 0), .012), 6.)); vec3 fe = o - vec3(0, .47, 0); fe.xz = rot(float(i) * .9) * fe.xz; r = un(r, vec2(box(fe, vec3(.058 * smoothstep(.16, -.05, fe.y - .03) + .01, .13, .007), .006), i % 2 == 0 ? 14. : 15.)); }
  return r;
}
void camera(vec2 uv, out vec3 ro, out vec3 rd) { ro = vec3(-.08, -.40, 11.); rd = normalize(vec3(uv * .352, -1.)); }
vec3 backdrop(vec2 uv) {
  vec2 wv = vec2(fbm2(uv * 4. + 3.), fbm2(uv * 4. + 9.));
  float l = length((uv - vec2(-.10, .20)) * vec2(1.25, .8));
  vec3 c = mix(vec3(.46, .70, .25), vec3(.012, .052, .026), smoothstep(.0, .40, l + .12 * (fbm2(uv * 7.) - .5)));
  for (int k = 0; k < 4; k++) {
    float d = float(k), n = 5. + d * 1.6, t = 1e9, o = d * 7.3;
    for (int i = 0; i < 9; i++) { float x0 = -.40 + (float(i) + h11(float(i) * 3.1 + o) * .8) / n * .9 * (1.3 - .12 * d); float w = (.006 + .008 * h11(float(i) + o)) * (1. + d * 1.05); t = min(t, abs(uv.x - x0 - .012 * sin(uv.y * 9. + float(i) * 2. + o) - .010 * (noise2(vec2(uv.y * 26., float(i) + o)) - .5)) - w * (1. + .35 * smoothstep(-.15, -.45, uv.y))); }
    vec3 tc = mix(vec3(.085, .18, .070), vec3(.005, .015, .008), d / 3.); tc *= .7 + .6 * noise2(vec2(uv.x * 160., uv.y * 22.));
    c = mix(c, mix(tc, c, .22 - .07 * d), smoothstep(.0025, -.0025, t));
    float lf = fbm2(uv * (10. + 6. * d) + o + 1.4 * wv); c = mix(c, mix(vec3(.13, .30, .075), vec3(.012, .045, .020), d / 3.) * (.5 + fbm2(uv * 60. + o)), smoothstep(.50, .62, lf + 1.05 * (uv.y - .36) + .06 * (d - 1.)) * .85);
  }
  c = mix(c, vec3(.018, .060, .022) + vec3(.10, .20, .05) * fbm2(uv * vec2(70., 25.)) * smoothstep(-.42, -.18, uv.y), smoothstep(-.17, -.24, uv.y + .03 * fbm2(uv * 9.)));
  /* Lichtbahnen */
  float a = uv.x * .86 + uv.y * .50; float ra = smoothstep(.45, .85, noise2(vec2(a * 15., 2.))) + .5 * smoothstep(.5, .9, noise2(vec2(a * 37., 7.)));
  c += vec3(.46, .56, .17) * ra * smoothstep(-.42, .45, uv.y) * smoothstep(.34, -.16, uv.x) * .42;
  return c;
}
M material(vec3 p, vec3 n, vec3 rd, float id) {
  vec3 q = hp(p);
  if (id < 1.5) { M m = skin(q, vec3(.80, .53, .38), .9); m.a = mix(m.a, vec3(.46, .10, .09), smoothstep(.040, .018, abs(q.y + .303)) * smoothstep(.10, .06, abs(q.x)) * step(.30, q.z) * .75); return m; }
  if (id < 2.5) return eyeball(q, vec2(-.05, .02), vec3(.07, .30, .13));
  if (id < 3.5) { float s = strands(q + vec3(.05 * sin(q.y * 6.), 0, 0), 31.); return M(mix(vec3(.17, .085, .022), vec3(.74, .48, .17), sat(.52 + s * 1.5)), .16, 14., .2, vec3(0)); }
  if (id < 5.2) return M(mix(vec3(.018, .060, .026), vec3(.060, .145, .055), fbm(p * 6.)), .035, 8., .1, vec3(0));
  if (id < 5.8) return M(mix(vec3(.022, .068, .034), vec3(.070, .155, .065), fbm(p * 5.)), .035, 8., .1, vec3(0));
  if (id < 6.5) return M(mix(vec3(.11, .050, .020), vec3(.33, .17, .07), noise(p * vec3(24., 4., 24.))), .25, 16., 0., vec3(0));
  if (id < 8.5) return M(vec3(.50, .36, .09), .6, 22., 0., vec3(.05, .06, .01));
  if (id < 9.5) return M(vec3(.16, .075, .030) * (.6 + .8 * noise(p * 12.)), .12, 10., 0., vec3(0));
  if (id < 12.5) return M(vec3(.25, .13, .045), .05, 8., 0., vec3(0));
  if (id < 13.5) return M(vec3(.62, .60, .48), .1, 8., 0., vec3(0));
  return M(id < 14.5 ? vec3(.70, .68, .58) : vec3(.42, .045, .030), .05, 8., .2, vec3(0));
}
vec3 finish(vec3 c, vec2 uv) {
  c *= 1. - .58 * smoothstep(.32, .62, length(uv * vec2(1.15, .92)));
  c = c / (1. + c * .36) * 1.24; float g = dot(c, vec3(.3, .59, .11)); c = max(mix(vec3(g) * vec3(.94, 1.04, .90), c, 1.10), 0.); return c * mix(.72, 1.10, smoothstep(.0, .35, g));
}
