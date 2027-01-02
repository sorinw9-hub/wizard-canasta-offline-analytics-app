/* Gelb: Bauer mit Strohhut und Heugabel im Weizenfeld */
const vec3 GLOW_POS = vec3(0), GLOW_COL = vec3(0); const float GLOW_R = .1, GLOW_FALL = 1.;
const vec3 KEY_DIR = normalize(vec3(-.66, .40, .64)), KEY_COL = vec3(2.15, 1.62, .86);
const vec3 AMB_UP = vec3(.40, .33, .22), AMB_DN = vec3(.24, .145, .055);
const vec3 RIM_DIR = normalize(vec3(.8, .4, -.2)), RIM_COL = vec3(1.9, 1.15, .32);
vec3 hp(vec3 p) { p.xz = rot(.34) * p.xz; p.yz = rot(.02) * p.yz; return p; }
vec2 map(vec3 p) {
  vec3 q = hp(p), s = vec3(abs(q.x), q.yz);
  vec2 hd = head(q, .72, .5, .9, 0.);
  hd.x = sm(hd.x, ell(q - vec3(0, -.15, .455), vec3(.066, .062, .070)), .04);
  vec2 r = un(vec2(sm(hd.x, con(p, vec3(0, -.3, -.06), vec3(0, -.9, -.1), .20, .26), .08), 1.), vec2(hd.y, 2.));
  r = un(r, vec2(bez(s, vec3(.045, .055, .43), vec3(.15, .125, .415), vec3(.29, .045, .285), .034, .014) + strands(q, 32.) * .022, 3.));
  /* Schnurrbart, Haar im Nacken */
  float mo = bez(s, vec3(.012, -.235, .465), vec3(.15, -.215, .455), vec3(.235, -.375, .345), .046, .012);
  r = un(r, vec2(mo + strands(q, 30.) * .03, 3.));
  float na = max(ell(q - vec3(0, .02, -.12), vec3(.385, .46, .42)), q.z - .10 + .3 * abs(q.x)); na = sm(na, con(s, vec3(.355, .08, .04), vec3(.345, -.14, .06), .040, .020), .03);
  r = un(r, vec2(na + strands(q, 24.) * .05, 3.));
  /* Strohhut */
  vec3 h = q - vec3(0, .27, -.04); h.yz = rot(-.10) * h.yz; h.xy = rot(.05) * h.xy;
  float rr = length(h.xz), th = atan(h.x, h.z), wav = (.075 * sin(th * 2. + 1.9) + .035 * sin(th * 5. + 1.)) * rr * rr;
  float brim = ell(vec3(h.x, h.y - wav + .05 * rr * rr, h.z), vec3(.98, .046, .94)) * .7;
  float kr = sm(con(h, vec3(0, .02, 0), vec3(0, .30, 0), .40, .30), ell(h - vec3(0, .40, 0), vec3(.31, .17, .33)), .10); kr = sx(kr, -(ell(h - vec3(0, .64, 0), vec3(.12, .14, .32))), .12);
  float st = .010 * sin(rr * 95.) * step(h.y, .10) + .005 * sin(h.y * 80.) * step(.10, h.y) + .010 * (noise(h * vec3(40., 40., 40.)) - .5);
  r = un(r, vec2(sm(brim, kr, .07) + st, 4.));
  r = un(r, vec2(max(abs(rr - .402 + .30 * (h.y - .02)) - .020, abs(h.y - .105) - .062), 7.));
  /* Hemd und Weste */
  vec3 a = vec3(abs(p.x), p.yz);
  float t = con(p, vec3(0, -1.10, -.10), vec3(0, -3.2, -.02), .60, .66);
  t = sm(t, con(a, vec3(.14, -.80, -.12), vec3(.66, -1.04, -.10), .24, .27), .22) + .07 * ridge(noise(vec3(p.x * 4., p.y * 3., p.z * 4.))) - .02;
  float ar = con(p, vec3(-.76, -1.08, -.08), vec3(-1.14, -1.78, .14), .28, .25);
  float al = con(p, vec3(.76, -1.08, -.08), vec3(1.10, -1.86, .10), .28, .25); al = sm(al, con(p, vec3(1.10, -1.86, .10), vec3(.92, -2.5, .44), .24, .20), .12);
  ar = sm(ar, con(p, vec3(-1.14, -1.78, .14), vec3(-1.10, -1.68, .30), .25, .22), .1);
  float hem = sm(t, min(ar, al) + .10 * ridge(noise(vec3(p.x * 5., p.y * 4., p.z * 5.) + 3.)) - .04, .10);
  r = un(r, vec2(hem, 5.));
  r = un(r, vec2(max(t - .036, abs(a.x - .40 + .07 * (p.y + 1.)) - .062), 9.));
  r = un(r, vec2(max(t - .050, p.y + 2.06 + .25 * a.x * a.x), 9.));
  float kg = tor((p - vec3(0, -.76, -.02)) * vec3(1., .8, 1.), .33, .075); r = un(r, vec2(max(kg, -(p.z - .05) * 0. - .1), 5.));
  /* Halstuch */
  float ht = tor((p - vec3(0, -.68, -.01)) * vec3(1., .75, 1.), .30, .088) + .05 * ridge(noise(p * 9.)); ht = sm(ht, con(p, vec3(-.03, -.74, .36), vec3(-.10, -1.04, .46), .075, .035), .06); ht = sm(ht, con(p, vec3(.01, -.74, .36), vec3(.09, -.98, .46), .065, .030), .06);
  r = un(r, vec2(ht, 10.));
  /* Unterarm und Faust an der Heugabel */
  r = un(r, vec2(sm(con(p, vec3(-1.12, -1.74, .22), vec3(-.93, -1.28, .66), .155, .105), fist(p, vec3(-.89, -1.10, .74), 1.), .05), 1.2));
  vec3 w = p - vec3(-.89, 0, .74); w.xy = rot(-.035) * w.xy;
  r = un(r, vec2(max(length(w.xz) - .047 - .008 * noise(p * vec3(18., 4., 18.)), w.y + .14), 6.));
  w.y += .26; float gb = bez(vec3(abs(w.x), w.yz), vec3(0, .08, 0), vec3(.24, .10, .02), vec3(.215, .44, .05), .034, .026); gb = min(gb, con(vec3(abs(w.x), w.yz), vec3(.215, .44, .05), vec3(.19, .86, -.02), .026, .006)); gb = min(gb, con(w, vec3(0, .06, 0), vec3(0, .90, -.02), .030, .006));
  r = un(r, vec2(gb, 8.));
  return r;
}
void camera(vec2 uv, out vec3 ro, out vec3 rd) { ro = vec3(.0, -.44, 11.); rd = normalize(vec3(uv * .372, -1.)); }
vec3 backdrop(vec2 uv) {
  vec2 wv = vec2(fbm2(uv * 4. + 3.), fbm2(uv * 4. + 9.));
  float c1 = fbm2(uv * vec2(3.2, 8.) + 1.4 * wv + vec2(5., 1.)), c2 = fbm2(uv * vec2(9., 19.) + 2. * wv);
  vec2 su = uv - vec2(.15, .045); float l = length(su);
  vec3 c = mix(vec3(1.0, .70, .22), vec3(.52, .27, .045), smoothstep(-.05, .50, uv.y));
  c = mix(c, vec3(1.15, .92, .52), smoothstep(.48, .76, c1 * .62 + c2 * .38) * .85);
  c = mix(c, vec3(.42, .20, .055), smoothstep(.50, .28, c1) * .55);
  c += vec3(1.2, .80, .28) * exp(-l * 7.) * .9 + vec3(1.6, 1.3, .7) * smoothstep(.040, .030, l);
  float h1 = -.055 + .035 * fbm2(vec2(uv.x * 7. + 3., 1.)), h2 = -.105 + .02 * noise2(vec2(uv.x * 9., 4.));
  c = mix(c, vec3(.50, .28, .075) * (.75 + .5 * c2), smoothstep(.003, -.003, uv.y - h1) * .88);
  /* Scheune und Bäume */
  float tr = 1.; for (int i = 0; i < 9; i++) { float f = float(i); tr = min(tr, length((uv - vec2(-.34 + f * .085 + .03 * h11(f), h2 + .012)) * vec2(1., .8)) - .016 - .018 * h11(f + 2.) - .010 * noise2(uv * 120. + f)); }
  c = mix(c, vec3(.19, .105, .022) * (.7 + .8 * fbm2(uv * 50.)), smoothstep(.003, -.003, tr) * .9);
  float fl = smoothstep(.002, -.002, uv.y - h2); float dp = sat((h2 - uv.y) * 3.2); float we = fbm2(vec2(uv.x * (60. - 34. * dp), uv.y * (20. - 9. * dp)) + 3.);
  c = mix(c, mix(vec3(.84, .52, .12), vec3(.40, .20, .030), dp) * (.55 + .95 * we), fl);
  return c;
}
M material(vec3 p, vec3 n, vec3 rd, float id) {
  vec3 q = hp(p);
  if (id < 1.1) { M m = skin(q, vec3(.66, .38, .22), 1.1); float bt = smoothstep(-.10, -.26, q.y) * smoothstep(-.1, .1, q.z); m.a = mix(m.a, vec3(.20, .11, .065), bt * .55); return m; }
  if (id < 1.5) return M(vec3(.60, .33, .19) * (.8 + .35 * noise(p * 9.)), .12, 14., .8, vec3(0));
  if (id < 2.5) return eyeball(q, vec2(-.06, .0), vec3(.13, .09, .04));
  if (id < 3.5) { float s = strands(q, 28.); return M(mix(vec3(.060, .026, .010), vec3(.30, .155, .055), sat(.5 + s * 1.5)), .10, 12., .1, vec3(0)); }
  if (id < 4.5) return M(mix(vec3(.38, .21, .050), vec3(.92, .66, .25), noise(q * vec3(22., 46., 22.)) * .7 + .3 * noise(q * 70.)), .05, 8., .3, vec3(0));
  if (id < 5.5) return M(vec3(.66, .54, .36) * (.72 + .45 * fbm(p * 5.)), .03, 8., .3, vec3(0));
  if (id < 6.5) return M(mix(vec3(.16, .080, .030), vec3(.42, .24, .095), noise(p * vec3(24., 4., 24.))), .12, 11., 0., vec3(0));
  if (id < 7.5) return M(vec3(.15, .050, .020), .05, 8., 0., vec3(0));
  if (id < 8.5) return M(vec3(.13, .11, .09), .7, 24., 0., vec3(.30, .21, .09) * (.4 + .8 * sat(reflect(rd, n).y)));
  if (id < 9.5) return M(vec3(.175, .085, .030) * (.6 + .8 * fbm(p * 7.)), .05, 8., .1, vec3(0));
  return M(vec3(.44, .085, .030) * (.7 + .5 * noise(p * 9.)), .03, 8., .2, vec3(0));
}
vec3 finish(vec3 c, vec2 uv) {
  /* Ähren im Vordergrund */
  for (int k = 0; k < 2; k++) for (int i = 0; i < 26; i++) {
    float f = float(i) + 40. * float(k); float x0 = -.345 + (float(i) + h11(f) * .9) * .0265, top = -.375 + .11 * h11(f * 1.9 + 1.) - .05 * float(k); vec2 d = uv - vec2(x0 + (.05 * (h11(f * 2.3) - .5)) * (uv.y + .5) * 3., top);
    float stl = max(abs(d.x) - .0016, d.y); vec2 e = d - vec2(0, .0); float ear = (length(vec2(e.x * 3.6, e.y - .004)) - .034) / 3.6; float gr = .80 + .20 * sin(e.y * 430. + sign(e.x) * 1.6);
    vec3 wc = mix(vec3(.58, .31, .055), vec3(1.05, .74, .25), h11(f * 3.3)) * (k == 0 ? .75 : 1.05); float awn = abs(abs(e.x) - .004 - .16 * max(e.y - .01, 0.)) - .0007; awn = max(awn, abs(e.y - .040) - .032);
    c = mix(c, wc * .6, smoothstep(.0012, -.0008, stl)); c = mix(c, wc * .8, smoothstep(.0010, -.0006, awn) * .8); c = mix(c, wc * gr * (e.x < 0. ? 1.15 : .72), smoothstep(.0016, -.0010, ear));
  }
  c *= 1. - .50 * smoothstep(.34, .64, length(uv * vec2(1.15, .92)));
  c = c / (1. + c * .36) * 1.20; float g = dot(c, vec3(.3, .59, .11)); c = max(mix(vec3(g) * vec3(1.04, 1., .9), c, 1.10), 0.); return c * mix(.76, 1.08, smoothstep(.0, .35, g));
}
