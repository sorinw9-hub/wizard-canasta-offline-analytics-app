/* Zauberer: alter Magier mit Hut, Bart und leuchtendem Stab vor bernsteinfarbenem Himmel */
const vec3 GLOW_POS = vec3(-.90, .70, .62), GLOW_COL = vec3(1., .56, .19) * 15.;
const float GLOW_R = .26, GLOW_FALL = 1.5;
const vec3 KEY_DIR = normalize(vec3(-.12, .22, .95)), KEY_COL = vec3(.78, .56, .42);
const vec3 AMB_UP = vec3(.34, .19, .13), AMB_DN = vec3(.10, .055, .075);
const vec3 RIM_DIR = normalize(vec3(.8, .5, -.2)), RIM_COL = vec3(1.7, .72, .16);
const float FA = -.16;
vec3 hp(vec3 p) { p.xz = rot(-FA) * p.xz; p.yz = rot(.06) * p.yz; return p; }
vec2 map(vec3 p) {
  vec3 q = hp(p), s = vec3(abs(q.x), q.yz);
  vec2 hd = head(q, .58, -.15, 1., 0.);
  hd.x += .010 * ridge(noise(vec3(q.x * 3., q.y * 26., 1.))) * smoothstep(.05, .16, q.y);
  vec2 r = un(vec2(sm(hd.x, con(p, vec3(0, -.3, -.06), vec3(0, -.9, -.1), .18, .24), .08), 1.), vec2(hd.y, 2.));
  float br = hair(bez(s, vec3(.035, .035, .43), vec3(.14, .125, .425), vec3(.31, .035, .29), .042, .018), q, 30., .03);
  r = un(r, vec2(br, 3.));
  /* Bart und Haar */
  float b = ell(q - vec3(0, -.64, .20), vec3(.36, .50, .25));
  b = sm(b, bez(q, vec3(0, -.80, .26), vec3(-.05, -1.30, .36), vec3(.12, -1.98, .40), .29, .03), .22);
  b = sm(b, con(s, vec3(.27, -.10, .15), vec3(.21, -.55, .18), .085, .15), .12);
  b = sx(b, -(ell(q - vec3(0, -.10, .34), vec3(.215, .170, .30))), .05);
  b = sm(b, bez(s, vec3(.02, -.225, .48), vec3(.17, -.21, .47), vec3(.30, -.56, .38), .056, .018), .03);
  float hr = con(s, vec3(.37, .12, -.10), vec3(.46, -.86, .02), .09, .13);
  hr = sm(hr, con(s, vec3(.38, .0, -.14), vec3(.55, -1.14, -.05), .13, .09), .1);
  r = un(r, vec2(hair(min(b, hr), q + vec3(.09 * sin(q.y * 5.5), 0, 0), 19., .066), 3.));
  /* Hut: breite Krempe, geknickte Spitze */
  vec3 h = q - vec3(0, .29, -.03);
  h.yz = rot(-.12) * h.yz; h.xy = rot(-.05) * h.xy;
  float rr = length(h.xz), th = atan(h.x, h.z);
  float wav = (.07 * sin(th * 3. + .9) + .06 * sin(th * 2. - 1.3)) * rr * rr;
  float brim = ell(vec3(h.x, h.y - wav + .10 * rr * rr, h.z), vec3(.90, .048, .86)) * .7;
  float co = con(h, vec3(0, -.05, 0), vec3(.03, .46, -.04), .40, .25);
  co = sm(co, con(h, vec3(.03, .46, -.04), vec3(.13, .84, -.12), .25, .135), .10);
  co = sm(co, con(h, vec3(.13, .84, -.12), vec3(.50, 1.06, -.10), .135, .022), .09);
  co -= .050 * ridge(noise(vec3(h.x * 2.5 + 3., h.y * 6.5 - h.x * 3., h.z * 2.5))) * smoothstep(.12, .35, h.y);
  r = un(r, vec2(sm(brim, co, .10), 4.));
  r = un(r, vec2(max(abs(length(h.xz) - .405) - .020, abs(h.y - .085) - .050), 8.));
  /* Umhang und Robe */
  float an = atan(p.x, p.z + .25);
  float f = ridge(noise2(vec2(an * 4.6 + .25 * sin(p.y * 1.3), p.y * .42 + 2.))) * .30 * smoothstep(-.60, -1.7, p.y);
  float ro = con(p, vec3(0, -.98, -.14), vec3(0, -3.9, -.1), .58, 1.10);
  ro = sm(ro, con(vec3(abs(p.x), p.yz), vec3(.16, -.76, -.12), vec3(.74, -1.04, -.12), .22, .27), .24) + f - .05;
  float ar = con(p, vec3(-.76, -1.10, -.08), vec3(-1.14, -1.90, .22), .29, .26);
  ar = sm(ar, con(p, vec3(-1.14, -1.90, .22), vec3(-.95, -1.34, .58), .28, .24), .20);
  ar = sm(ar, con(p, vec3(-1.16, -1.95, .18), vec3(-1.10, -2.70, .20), .24, .10), .30);
  ar += ridge(noise(vec3(p.x * 4. + p.y, p.y * 2.2, p.z * 4.) + 4.)) * .15 - .05;
  ro = sm(ro, ar, .10);
  float al = con(p, vec3(.80, -1.10, -.08), vec3(1.14, -1.96, .16), .29, .27);
  al = sm(al, con(p, vec3(1.14, -1.96, .16), vec3(.96, -1.52, .76), .28, .23), .20);
  al = sm(al, con(p, vec3(1.12, -2.0, .2), vec3(1.14, -2.80, .24), .24, .10), .30);
  al += ridge(noise(vec3(p.x * 4. - p.y, p.y * 2.2, p.z * 4.) + 9.)) * .15 - .05;
  ro = sm(ro, al, .10);
  r = un(r, vec2(ro, 5.));
  /* Borte am Umhang */
  r = un(r, vec2(max(abs(ro) - .018, abs(abs(p.x - .03 * sin(p.y * 2.)) - .235) - .045 + (p.z < 0. ? 1. : 0.)), 8.));
  r = un(r, vec2(tor((p - vec3(0, -.73, -.05)) * vec3(1., .7, 1.), .38, .12) + .05 * ridge(noise(p * 6.)), 9.));
  /* Stab */
  vec3 w = p - vec3(-.90, 0, .66);
  w.x += .028 * sin(p.y * 2.7) + .012 * sin(p.y * 9.);
  float sf = max(length(w.xz) - .056 - .014 * noise(p * vec3(20., 4., 20.)), p.y - .44);
  for (int i = 0; i < 4; i++) { float a = float(i) * 1.571 + .6; vec3 o = vec3(cos(a), 0, sin(a)), c = vec3(-.90, 0, .64); sf = sm(sf, bez(p, c + vec3(0, .38, 0), c + vec3(0, .55, 0) + o * .29, c + vec3(0, .97, 0) + o * .12, .052, .014), .05); }
  r = un(r, vec2(sf, 6.));
  vec3 cr = (p - GLOW_POS) * vec3(1., .66, 1.); cr.xz = rot(.5) * cr.xz;
  r = un(r, vec2((abs(cr.x) + abs(cr.y) + abs(cr.z) - .150) * .577, 7.));
  /* Hände: eine am Stab, eine erhoben */
  float hn = sm(fist(p, vec3(-.90, -1.03, .66), 1.), con(p, vec3(-.94, -1.15, .58), vec3(-.96, -1.42, .52), .08, .10), .05);
  vec3 k = p - vec3(.93, -1.14, .92); k.xy = rot(.20) * k.xy; k.yz = rot(-.25) * k.yz;
  r = un(r, vec2(min(hn, palm(k)), 1.));
  /* schwebende Steine */
  for (int i = 0; i < 4; i++) {
    vec3 c = i == 0 ? vec3(1.02, .72, -.3) : i == 1 ? vec3(1.20, .20, .1) : i == 2 ? vec3(.86, .22, .4) : vec3(-1.34, .02, .1); float z = i == 0 ? .19 : i == 1 ? .10 : i == 2 ? .06 : .08;
    r = un(r, vec2(stone(p - c, z, float(i) * 1.7 + .5), 10.));
  }
  return r;
}
void camera(vec2 uv, out vec3 ro, out vec3 rd) { ro = vec3(.03, -.25, 11.); rd = normalize(vec3(uv * .372, -1.)); }
const vec2 GU = vec2(-.2408, .246);
vec3 backdrop(vec2 uv) {
  vec2 d = uv - GU; float l = length(d * vec2(1., .92));
  vec2 wv = vec2(fbm2(uv * 5. + 3.), fbm2(uv * 5. + 9.));
  float c1 = fbm2(uv * vec2(4., 7.) + vec2(2.2, 1.) + 1.5 * wv), c2 = fbm2(uv * vec2(9., 15.) + 2.4 * wv);
  vec3 c = mix(vec3(.50, .175, .030), vec3(.085, .028, .014), smoothstep(.10, .72, l + .30 * (c1 - .5)));
  c = mix(c, vec3(.90, .40, .060), smoothstep(.46, .74, c1 * .7 + c2 * .3) * smoothstep(.85, .1, l) * .9);
  c = mix(c, vec3(.045, .016, .014), smoothstep(.52, .30, c1) * .7);
  float a = atan(d.y, d.x), ray = noise2(vec2(a * 6., 1.)) * .6 + noise2(vec2(a * 15., 4.)) * .4;
  c += vec3(1.1, .56, .10) * exp(-l * 4.6) * (.35 + 1.1 * smoothstep(.38, .72, ray));
  c += vec3(1.5, 1., .32) * exp(-l * 15.) * 1.6;
  /* Steinkreis am Horizont */
  float gy = -.235 + .03 * fbm2(vec2(uv.x * 7., 1.)), s = 1.;
  for (int i = 0; i < 8; i++) { float x0 = -.36 + float(i) * .098, wd = .018 + .008 * h11(float(i)), hh = .12 + .035 * h11(float(i) + 4.); vec2 t = uv - vec2(x0, gy); t.x += .010 * (noise2(t.yy * 40. + float(i) * 3.) - .5); s = min(s, max(abs(t.x) - wd, t.y - hh)); if (i % 3 != 1) s = min(s, max(abs(t.x - .049) - .072, abs(t.y - hh - .010) - .014 - .004 * noise2(t * 60.))); }
  s = min(s, uv.y - gy);
  return mix(c, mix(vec3(.035, .013, .012), vec3(.20, .075, .018), sat(1.1 - l * 1.4) * (.6 + .6 * c2)), smoothstep(.004, -.004, s) * .94);
}
M material(vec3 p, vec3 n, vec3 rd, float id) {
  vec3 q = hp(p);
  if (id < 1.5) return skin(q, vec3(.86, .54, .36), .8);
  if (id < 2.5) return eyeball(q, vec2(-.10, .02), vec3(.10, .20, .26));
  if (id < 3.5) { float s = strands(q, 26.); return M(mix(vec3(.34, .30, .29), vec3(.88, .85, .82), sat(.55 + s * 1.5)), .10, 12., .25, vec3(0)); }
  if (id < 4.5) return M(mix(vec3(.020, .024, .078), vec3(.058, .056, .145), noise(q * 8.)), .06, 9., 0., vec3(0));
  if (id < 5.5) return M(mix(vec3(.030, .028, .080), vec3(.080, .065, .150), fbm(p * 4.)), .08, 8., 0., vec3(0));
  if (id < 6.5) return M(mix(vec3(.07, .032, .015), vec3(.24, .12, .05), noise(p * vec3(26., 4., 26.))), .18, 14., 0., vec3(0));
  if (id < 7.5) return M(vec3(0), 0., 1., 0., mix(vec3(4., 3.1, 1.5), vec3(2.6, 1.2, .25), pow(sat(1. + dot(n, rd)), 1.3)));
  if (id < 8.5) return M(vec3(.34, .17, .045) * (.5 + .8 * noise(p * vec3(30., 30., 30.))), .55, 20., 0., vec3(0));
  if (id < 9.5) return M(vec3(.10, .045, .035) * (.6 + .8 * noise(p * 14.)), .08, 8., 0., vec3(0));
  return M(mix(vec3(.10, .065, .05), vec3(.30, .21, .14), noise(p * 12.)), .08, 8., 0., vec3(0));
}
vec3 finish(vec3 c, vec2 uv) {
  float l = length((uv - GU) * vec2(1., .92)); c += vec3(1.25, .60, .14) * exp(-l * 9.5) * .55;
  c *= 1. - .6 * smoothstep(.30, .62, length(uv * vec2(1.15, .92)));
  c = c / (1. + c * .36) * 1.24; float g = dot(c, vec3(.3, .59, .11)); c = max(mix(vec3(g), c, 1.15), 0.); return c * mix(.72, 1.1, smoothstep(.0, .35, g));
}
