/* Narr: Gaukler mit Schellenkappe wirft Bälle, blauer Himmel */
const vec3 GLOW_POS = vec3(0), GLOW_COL = vec3(0); const float GLOW_R = .1, GLOW_FALL = 1.;
const vec3 KEY_DIR = normalize(vec3(-.55, .62, .70)), KEY_COL = vec3(1.95, 1.66, 1.30);
const vec3 AMB_UP = vec3(.32, .44, .66), AMB_DN = vec3(.09, .11, .19);
const vec3 RIM_DIR = normalize(vec3(.8, .4, -.2)), RIM_COL = vec3(.55, .95, 1.6);
vec3 hp(vec3 p) { p.xy = rot(.16) * p.xy; p.xz = rot(-.22) * p.xz; p.yz = rot(-.03) * p.yz; return p; }
float bell(vec3 p, vec3 c) { p -= c; float d = length(p) - .088; d = sm(d, tor(p, .088, .010), .01); return max(d, -(box(p - vec3(0, -.075, .05), vec3(.010, .05, .08), .005))); }
/** breites Grinsen: oben flach, unten rund, Winkel nach oben gezogen */
float grin(vec3 q) { vec3 m = vec3(abs(q.x), q.y - q.x * q.x * 4.2, q.z); return max(con(m, vec3(0, -.300, .44), vec3(.150, -.300, .33), .066, .020), m.y + .288); }
vec2 map(vec3 p) {
  vec3 q = hp(p), s = vec3(abs(q.x), q.yz);
  vec2 hd = head(q, .95, 1.5, .5, .15);
  hd.x = sx(hd.x, -grin(q), .014);
  vec2 r = un(vec2(sm(hd.x, con(p, vec3(0, -.3, -.06), vec3(0, -.9, -.1), .16, .20), .08), 1.), vec2(hd.y, 2.));
  vec3 m = vec3(abs(q.x), q.y - q.x * q.x * 4.2, q.z); r = un(r, vec2(max(con(m, vec3(0, -.295, .345), vec3(.135, -.290, .262), .050, .030), -(m.y + .322)), 11.));
  r = un(r, vec2(bez(s, vec3(.045, .075, .42), vec3(.15, .175, .40), vec3(.285, .085, .28), .020, .010), 12.));
  /* Kappe: Haube mit Gesichtsausschnitt und drei Zipfeln */
  float hood = ell(q - vec3(0, .09, -.06), vec3(.44, .52, .50));
  hood = sm(hood, con(q, vec3(0, -.25, -.12), vec3(0, -.72, -.10), .36, .42), .15);
  float face = max(ell(q - vec3(0, -.05, .36), vec3(.335, .42, .36)), -q.z);
  hood = max(sx(hood, -face, .04), -(ell(q - vec3(0, .06, -.05), vec3(.39, .47, .45))));
  float z1 = bez(q, vec3(-.20, .42, -.05), vec3(-.72, .98, .02), vec3(-.98, .22, .12), .30, .050);
  float z2 = bez(q, vec3(.20, .42, -.05), vec3(.76, 1.02, -.02), vec3(1.00, .26, .08), .30, .050);
  float z3 = bez(q, vec3(0, .50, -.05), vec3(-.02, 1.22, -.10), vec3(.36, 1.14, .16), .27, .045);
  float cr = .035 * ridge(noise(q * 7.));
  float cap3 = sm(sm(z1, z2, .10), z3, .10) - cr;
  r = un(r, vec2(sm(hood, cap3, .08), 4.));
  float bl = min(bell(q, vec3(-1.01, .10, .14)), min(bell(q, vec3(1.03, .14, .10)), bell(q, vec3(.45, 1.10, .20))));
  /* Kragen mit Zacken und Schellen */
  vec3 k = p - vec3(0, -.66, -.05);
  float an = atan(k.x, k.z), n = 10., ph = (fract(an / (2. * PI) * n) - .5) / n * 2. * PI, id = floor(an / (2. * PI) * n), rr = length(k.xz);
  float zack = 1. - abs(ph) * n / PI;
  float col = max(abs(k.y + .55 * (rr - .34) * (rr + .25) + .01 * sin(an * n)) - .028, rr - .40 - .62 * zack);
  r = un(r, vec2(col * .55, 13.));
  float a0 = (id + .5) / n * 2. * PI; vec3 b0 = vec3(sin(a0), 0, cos(a0)) * .98; b0.y = -.55 * (.98 - .34) * (.98 + .25) - .09;
  bl = min(bl, length(k - b0) - .072);
  r = un(r, vec2(bl, 8.));
  /* Wams */
  float ro = con(p, vec3(0, -1.10, -.12), vec3(0, -2.9, -.05), .58, .62);
  ro = sm(ro, con(vec3(abs(p.x), p.yz), vec3(.16, -.98, -.12), vec3(.66, -1.16, -.12), .22, .27), .2);
  float ar = con(p, vec3(-.74, -1.16, -.10), vec3(-1.14, -1.86, .20), .29, .23);
  ar = sm(ar, con(p, vec3(-1.14, -1.86, .20), vec3(-.98, -1.30, .74), .22, .13), .12);
  float al = con(p, vec3(.74, -1.16, -.10), vec3(1.10, -1.94, .20), .29, .23);
  al = sm(al, con(p, vec3(1.10, -1.94, .20), vec3(.86, -1.58, .84), .22, .13), .12);
  ro = sm(ro, min(ar, al), .10) + .05 * ridge(noise(vec3(p.x * 6., p.y * 3., p.z * 6.))) - .02;
  r = un(r, vec2(ro, 5.));
  r = un(r, vec2(min(tor(((p - vec3(-.985, -1.27, .76)) * vec3(1., .9, 1.)), .15, .05), tor(p - vec3(.87, -1.55, .86), .15, .05)), 14.));
  /* Hände */
  vec3 h1 = p - vec3(-.95, -.98, .86); h1.xy = rot(-.12) * h1.xy; h1.yz = rot(.55) * h1.yz; h1.x = -h1.x;
  vec3 h2 = p - vec3(.86, -1.28, .96); h2.xy = rot(.16) * h2.xy; h2.yz = rot(.55) * h2.yz;
  r = un(r, vec2(min(palm(h1), palm(h2)), 1.));
  /* Bälle */
  r = un(r, vec2(length(p - vec3(-.88, -.50, 1.05)) - .145, 15.));
  r = un(r, vec2(length(p - vec3(1.00, -.50, .8)) - .145, 17.));
  return r;
}
void camera(vec2 uv, out vec3 ro, out vec3 rd) { ro = vec3(.02, -.42, 11.); rd = normalize(vec3(uv * .372, -1.)); }
vec3 backdrop(vec2 uv) {
  vec2 wv = vec2(fbm2(uv * 4. + 3.), fbm2(uv * 4. + 9.));
  float c1 = fbm2(uv * vec2(3.5, 7.) + 1.3 * wv + vec2(4., 2.)), c2 = fbm2(uv * vec2(8., 15.) + 2. * wv);
  vec3 c = mix(vec3(.46, .74, .92), vec3(.045, .20, .52), smoothstep(-.15, .52, uv.y));
  c = mix(c, vec3(.93, .96, .98), smoothstep(.50, .80, c1 * .65 + c2 * .35 + .12 * smoothstep(.2, -.2, uv.y)) * .9);
  c = mix(c, vec3(.16, .33, .58), smoothstep(.46, .25, c1) * .35);
  float h1 = -.18 + .07 * fbm2(vec2(uv.x * 5. + 1., 2.)), h2 = -.27 + .05 * fbm2(vec2(uv.x * 7. + 4., 5.));
  c = mix(c, vec3(.15, .33, .48) * (.8 + .5 * c2), smoothstep(.003, -.003, uv.y - h1) * .85);
  c = mix(c, vec3(.055, .17, .19) * (.6 + .9 * fbm2(uv * 40.)), smoothstep(.003, -.003, uv.y - h2));
  return c;
}
M material(vec3 p, vec3 n, vec3 rd, float id) {
  vec3 q = hp(p); const vec3 RO = vec3(.40, .022, .028), GE = vec3(.58, .315, .030), BL = vec3(.022, .085, .28);
  if (id < 1.5) { M m = skin(q, vec3(.60, .37, .26), 1.1); if (grin(q) < .004) m.a = vec3(.10, .012, .012); return m; }
  if (id < 2.5) return eyeball(q, vec2(-.05, .02), vec3(.07, .22, .33));
  if (id < 4.5) { vec3 a = q.x < -.02 ? RO : BL; if (q.y > .34 && abs(q.x - .1) < .30 && q.y > .50 + abs(q.x) * .9) a = GE; if (length(q.xy - vec2(0, .05)) < .50 && q.z > .05) a = q.x < 0. ? GE : RO; return M(a * (.70 + .6 * noise(q * 8.)), .035, 8., .2, vec3(0)); }
  if (id < 5.5) {
    vec3 a = p.x < 0. ? BL : RO; float an = atan(p.x, p.z + .12);
    if (con(p, vec3(0, -1.10, -.12), vec3(0, -2.9, -.05), .58, .62) < .06) { vec2 d = vec2(an * 1.35 + .62 * p.y, an * 1.35 - .62 * p.y) * 1.5; a = mod(floor(d.x) + floor(d.y), 2.) < .5 ? GE : p.x < 0. ? RO : BL; vec2 f = abs(fract(d) - .5); a = mix(a, vec3(.05, .02, .01), smoothstep(.465, .485, max(f.x, f.y)) * .7); }
    return M(a * (.66 + .68 * noise(p * 7.)), .03, 8., .2, vec3(0));
  }
  if (id < 8.5) return M(vec3(.62, .36, .06), .9, 26., 0., .35 * vec3(.5, .42, .2) * sat(reflect(rd, n).y));
  if (id < 11.5) return M(vec3(.86, .82, .74), .3, 30., 0., vec3(0));
  if (id < 12.5) return M(vec3(.10, .035, .02), .05, 8., 0., vec3(0));
  if (id < 13.5) { float an = atan(p.x, p.z + .05); return M((mod(floor(an / (2. * PI) * 10.), 2.) < .5 ? GE : RO) * (.74 + .5 * noise(p * 9.)), .035, 8., .2, vec3(0)); }
  if (id < 14.5) return M(GE, .1, 9., .2, vec3(0));
  return M(id < 15.5 ? GE : id < 16.5 ? RO * 1.2 : vec3(.05, .30, .42), .40, 34., .1, vec3(0));
}
vec3 finish(vec3 c, vec2 uv) {
  c *= 1. - .50 * smoothstep(.34, .64, length(uv * vec2(1.15, .92)));
  c = c / (1. + c * .36) * 1.22; float g = dot(c, vec3(.3, .59, .11)); c = max(mix(vec3(g), c, 1.14), 0.); return c * mix(.78, 1.08, smoothstep(.0, .35, g));
}
