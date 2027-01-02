/* Rot: Zwergenschmied vor Lavaglut */
const vec3 GLOW_POS = vec3(-1.9, -2.7, 1.9), GLOW_COL = vec3(1., .27, .055) * 11.; const float GLOW_R = .1, GLOW_FALL = .42;
const vec3 KEY_DIR = normalize(vec3(-.45, .55, .72)), KEY_COL = vec3(1.25, .82, .58);
const vec3 AMB_UP = vec3(.30, .085, .055), AMB_DN = vec3(.14, .030, .022);
const vec3 RIM_DIR = normalize(vec3(.8, .3, -.2)), RIM_COL = vec3(2.2, .55, .11);
vec3 hp(vec3 p) { p.xz = rot(.36) * p.xz; p.yz = rot(.06) * p.yz; return p; }
float beard(vec3 q) {
  vec3 s = vec3(abs(q.x), q.yz);
  float b = ell(q - vec3(0, -.62, .18), vec3(.50, .50, .30));
  b = sm(b, bez(q, vec3(0, -.85, .26), vec3(0, -1.35, .42), vec3(.02, -1.92, .40), .38, .06), .24);
  b = sm(b, con(s, vec3(.33, -.05, .10), vec3(.34, -.50, .16), .10, .19), .14);
  b = sx(b, -(ell(q - vec3(0, -.08, .36), vec3(.245, .165, .30))), .05);
  return sm(b, bez(s, vec3(.02, -.225, .49), vec3(.24, -.20, .50), vec3(.46, -.62, .42), .078, .030), .03);
}
vec2 map(vec3 p) {
  vec3 q = hp(p), s = vec3(abs(q.x), q.yz);
  vec3 h0 = q * vec3(.92, 1., 1.);
  vec2 hd = head(h0, .74, .1, .8, 0.);
  hd.x = sm(hd.x, ell(q - vec3(0, -.145, .47), vec3(.098, .088, .095)), .05);
  hd.x = sm(hd.x, length(vec3(s.x, q.yz) - vec3(.080, -.165, .42)) - .048, .03);
  vec2 r = un(vec2(hd.x, 1.), vec2(hd.y, 2.));
  r = un(r, vec2(bez(s, vec3(.035, .050, .44), vec3(.16, .150, .43), vec3(.33, .030, .30), .055, .022) + strands(q, 30.) * .035, 3.));
  float b = beard(q);
  r = un(r, vec2(hair(b, q + vec3(.10 * sin(q.y * 5.), 0, 0), 20., .070), 3.));
  /* Zöpfe mit Ringen */
  float zo = bez(s, vec3(.30, -.72, .42), vec3(.36, -1.10, .54), vec3(.33, -1.62, .56), .085, .060) + .020 * sin(q.y * 42. + 2. * sin(q.x * 20.));
  r = un(r, vec2(zo + strands(q, 26.) * .02, 3.));
  r = un(r, vec2(min(cyl(s - vec3(.345, -1.02, .525), .055, .098), cyl(s - vec3(.335, -1.56, .56), .045, .080)) - .008, 8.));
  /* Eisenhaube */
  vec3 k = q - vec3(0, .17, -.05);
  float he = max(ell(k, vec3(.455, .47, .50)), -k.y - .005); he = sm(he, con(k, vec3(0, .40, 0), vec3(0, .62, -.02), .09, .018), .10);
  he = sm(he, max(ell(vec3(s.x, k.y, k.z), vec3(.040, .50, .54)), -k.y), .02);
  r = un(r, vec2(he, 6.));
  float bd = max(abs(length(k.xz * vec2(1.08, 1.)) - .490) - .024, abs(k.y - .01) - .068); r = un(r, vec2(bd, 7.));
  r = un(r, vec2(box(q - vec3(0, .03, .475), vec3(.040, .17, .018), .014), 7.));
  float an = atan(k.x * 1.08, k.z), ni = (fract(an / (2. * PI) * 14.) - .5) / 14. * 2. * PI; r = un(r, vec2(length(vec3(sin(ni) * .5, k.y - .01, length(k.xz * vec2(1.08, 1.)) - .512)) - .020, 8.));
  /* Körper: breite Schultern, Lederschürze */
  vec3 a = vec3(abs(p.x), p.yz);
  float t = ell(p - vec3(0, -1.55, -.10), vec3(.80, .86, .56)); t = sm(t, con(p, vec3(0, -1.9, -.06), vec3(0, -3.6, 0), .74, .90), .2);
  t = sm(t, con(a, vec3(.12, -.72, -.12), vec3(.66, -.98, -.10), .26, .30), .22) + .03 * ridge(noise(p * 4.)) - .01;
  r = un(r, vec2(t, 5.));
  float sc = max(max(t - .035, abs(p.x) - .56 - .10 * smoothstep(-1.5, -2.2, p.y)), max(p.y + 1.22, -p.z)); r = un(r, vec2(sc, 9.));
  r = un(r, vec2(max(t - .050, abs(a.x - .47) - .060), 9.5));
  /* Arme: nackt, kräftig, mit Armschienen */
  float ar = con(p, vec3(-.86, -1.02, -.06), vec3(-1.20, -1.72, .16), .30, .20); ar = sm(ar, ell(p - vec3(-1.02, -1.34, .06), vec3(.20, .32, .21)), .10);
  ar = sm(ar, con(p, vec3(-1.20, -1.72, .16), vec3(-.94, -1.34, .66), .20, .125), .10);
  float al = con(p, vec3(.86, -1.02, -.06), vec3(1.16, -1.86, .14), .30, .20); al = sm(al, ell(p - vec3(1.00, -1.38, .06), vec3(.20, .32, .21)), .10);
  al = sm(al, con(p, vec3(1.16, -1.86, .14), vec3(.72, -2.12, .62), .20, .14), .10);
  r = un(r, vec2(min(ar, al), 1.2));
  r = un(r, vec2(con(p, vec3(-1.13, -1.62, .30), vec3(-.99, -1.42, .57), .195, .165) + .010 * sin(dot(p, vec3(40., 50., 30.))), 9.5));
  r = un(r, vec2(con(p, vec3(1.02, -1.95, .28), vec3(.84, -2.06, .50), .200, .180), 9.5));
  r = un(r, vec2(fist(p, vec3(-.90, -1.18, .74), 1.), 1.2));
  /* Hammer */
  vec3 w = p - vec3(-.90, 0, .74); w.xy = rot(-.03) * w.xy;
  r = un(r, vec2(max(length(w.xz) - .056, max(w.y - .46, -2.9 - w.y)), 10.));
  vec3 m = w - vec3(0, .34, 0); m.xz = rot(.55) * m.xz; float hm = box(m, vec3(.36, .175, .175), .035); hm = max(hm, -(abs(abs(m.x) - .215) - .012 + step(0., box(m, vec3(.345, .165, .165), .03)) * -.0 + max(0., .162 - max(abs(m.y), abs(m.z))) * 9.));
  r = un(r, vec2(hm, 6.5));
  return r;
}
void camera(vec2 uv, out vec3 ro, out vec3 rd) { ro = vec3(.02, -.46, 11.); rd = normalize(vec3(uv * .372, -1.)); }
float peaks(float x, float s) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * (1. - abs(noise2(vec2(x, s)) * 2. - 1.)); x = x * 2.1 + 1.7; a *= .48; } return v; }
vec3 backdrop(vec2 uv) {
  vec2 wv = vec2(fbm2(uv * 4. + 3.), fbm2(uv * 4. + 9.));
  float c1 = fbm2(uv * vec2(3.4, 8.) + 1.6 * wv + vec2(2., 3.)), c2 = fbm2(uv * vec2(9., 18.) + 2.2 * wv);
  vec3 c = mix(vec3(.95, .24, .030), vec3(.14, .010, .012), smoothstep(-.16, .46, uv.y));
  c = mix(c, vec3(.040, .006, .009), smoothstep(.56, .32, c1) * .85);
  c = mix(c, vec3(1.0, .32, .055), smoothstep(.54, .78, c1 * .6 + c2 * .4) * smoothstep(.45, -.1, uv.y) * .8);
  /* Vulkan */
  float vx = uv.x - .17, pk = .17 - 1.05 * max(abs(vx) - .035, 0.) * (1. - .5 * abs(vx)) + .03 * (peaks(uv.x * 9., 4.) - .5);
  float h1 = max(pk, -.14 + .16 * (peaks(uv.x * 3. + 2., 6.) - .5));
  float rk = fbm2(uv * vec2(26., 20.) + 3.);
  vec3 m = mix(vec3(.050, .010, .010), vec3(.27, .050, .022), rk * smoothstep(.2, -.25, uv.y));
  float la = abs(vx + .035 * sin(uv.y * 24.) + .03 * (fbm2(uv * 16.) - .5)) - .004 - .018 * sat(.14 - uv.y); m = mix(m, vec3(2.2, .78, .12), smoothstep(.008, -.004, la)); m += vec3(.9, .17, .02) * exp(-max(la, 0.) * 38.) * .55;
  c += vec3(1.6, .42, .06) * exp(-length((uv - vec2(.17, .19)) * vec2(1., 1.3)) * 11.);
  c = mix(c, m, smoothstep(.003, -.003, uv.y - h1));
  float h2 = -.24 + .10 * (peaks(uv.x * 4. + 7., 2.) - .5); c = mix(c, vec3(.028, .006, .008) + vec3(1.2, .24, .03) * pow(fbm2(uv * vec2(16., 34.)), 3.) * 2.2, smoothstep(.003, -.003, uv.y - h2));
  c += vec3(1.3, .30, .03) * smoothstep(-.16, -.52, uv.y) * smoothstep(.10, -.34, uv.x) * .9;
  return c;
}
vec3 env(vec3 d) { vec3 c = mix(vec3(.55, .10, .020), vec3(.16, .050, .045), smoothstep(-.35, .35, d.y)); c *= .5 + .9 * noise(d * 3. + 1.); return c + vec3(2.1, 1.3, .8) * pow(sat(dot(d, KEY_DIR)), 12.) + vec3(2.2, .55, .08) * pow(sat(dot(d, normalize(vec3(-.6, -.6, .6)))), 5.); }
M material(vec3 p, vec3 n, vec3 rd, float id) {
  vec3 q = hp(p);
  if (id < 1.1) return skin(q, vec3(.70, .38, .25), 1.2);
  if (id < 1.5) return M(vec3(.60, .31, .20) * (.8 + .35 * noise(p * 9.)), .12, 14., .8, vec3(0));
  if (id < 2.5) return eyeball(q * vec3(.92, 1., 1.), vec2(-.06, .0), vec3(.16, .08, .03));
  if (id < 3.5) { float s = strands(q + vec3(.10 * sin(q.y * 5.), 0, 0), 24.); return M(mix(vec3(.16, .022, .006), vec3(.74, .22, .045), sat(.50 + s * 1.5)), .12, 13., .3, vec3(0)); }
  if (id < 5.5) return M(vec3(.20, .030, .022) * (.6 + .8 * fbm(p * 7.)), .04, 8., .1, vec3(0));
  if (id < 6.2) { float d = fbm(p * 8.); return M(vec3(.10, .07, .065) * (.5 + d), .3, 20., 0., env(reflect(rd, n)) * (.40 + .6 * d)); }
  if (id < 6.8) { float d = fbm(p * 9.); return M(vec3(.060, .050, .050) * (.5 + d), .35, 22., 0., env(reflect(rd, n)) * (.25 + .5 * d)); }
  if (id < 8.5) return M(vec3(.40, .20, .050), .6, 20., 0., env(reflect(rd, n)) * vec3(.9, .62, .25) * .7);
  if (id < 9.2) return M(vec3(.060, .034, .026) * (.45 + 1.1 * fbm(p * 6.)), .16, 10., 0., vec3(0));
  if (id < 9.8) return M(vec3(.095, .040, .022) * (.6 + .8 * noise(p * 14.)), .15, 11., 0., vec3(0));
  return M(mix(vec3(.10, .045, .020), vec3(.28, .135, .055), noise(p * vec3(26., 4., 26.))), .15, 12., 0., vec3(0));
}
vec3 finish(vec3 c, vec2 uv) {
  /* Funken */
  for (int i = 0; i < 46; i++) { float f = float(i); vec2 o = vec2(h11(f * 1.7) - .5, h11(f * 2.9 + 3.) - .5) * vec2(.66, 1.); float sz = .0011 + .0022 * h11(f * 4.1); float b = smoothstep(.35, -.45, o.y + .45 * o.x); vec2 d = uv - o; d = rot(.6 + .8 * h11(f)) * d; c += vec3(2.4, .95, .20) * b * smoothstep(sz * 1.6, 0., length(d * vec2(1., .42))) ; c += vec3(.9, .22, .03) * b * exp(-length(d) / sz * .55) * .35; }
  c *= 1. - .58 * smoothstep(.34, .64, length(uv * vec2(1.15, .92)));
  c = c / (1. + c * .34) * 1.22; float g = dot(c, vec3(.3, .59, .11)); c = max(mix(vec3(g), c, 1.08), 0.); return c * mix(.74, 1.10, smoothstep(.0, .32, g));
}
