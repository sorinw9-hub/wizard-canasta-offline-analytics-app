/* ---------- Licht: ein Schein (Punktlicht), ein Hauptlicht, Himmel, Gegenlicht. Alle Werte kommen aus der Szene. ---------- */
vec3 nrm(vec3 p, float e) { vec2 k = vec2(1, -1); return normalize(k.xyy * map(p + k.xyy * e).x + k.yyx * map(p + k.yyx * e).x + k.yxy * map(p + k.yxy * e).x + k.xxx * map(p + k.xxx * e).x); }
float shadow(vec3 ro, vec3 rd, float tmax, float k) {
  float res = 1., t = .03;
  for (int i = 0; i < 36; i++) { float h = map(ro + rd * t).x; res = min(res, k * h / t); t += clamp(h, .025, .28); if (res < .005 || t > tmax) break; }
  return sat(res);
}
float ao(vec3 p, vec3 n) {
  float s = 0., w = 1.;
  for (int i = 0; i < 5; i++) { float h = .02 + .12 * float(i); s += (h - map(p + n * h).x) * w; w *= .72; }
  return sat(1. - 1.15 * s);
}
vec3 shade(vec3 p, vec3 n, vec3 rd, float id) {
  M m = material(p, n, rd, id);
  float fr = pow(sat(1. + dot(n, rd)), 3.), o = ao(p, n);
  vec3 c = m.em;
  if (GLOW_COL.r + GLOW_COL.b > 0.) {
    vec3 l = GLOW_POS - p; float d = length(l); l /= d;
    float sh = shadow(p + n * .02, l, d - GLOW_R, 6.), w = m.sss * .45;
    vec3 g = GLOW_COL / (1. + GLOW_FALL * d * d);
    c += m.a * g * sat((dot(n, l) + w) / (1. + w)) * sh + g * m.sp * pow(sat(dot(n, normalize(l - rd))), m.gl) * sh;
  }
  float sk = shadow(p + n * .02, KEY_DIR, 5., 9.), kw = m.sss * .35;
  c += KEY_COL * (m.a * sat((dot(n, KEY_DIR) + kw) / (1. + kw)) + m.sp * pow(sat(dot(n, normalize(KEY_DIR - rd))), m.gl)) * sk;
  c += m.a * mix(AMB_DN, AMB_UP, .5 + .5 * n.y) * o;
  c += RIM_COL * fr * sat(.25 + dot(n, RIM_DIR)) * (.35 + m.sp) * o;
  if (m.sss > 0.) c += m.a * vec3(.8, .20, .08) * fr * .3 * m.sss;
  return c;
}
void main() {
  vec2 uv = (gl_FragCoord.xy + J - .5 * R) / R.y;
  vec3 ro, rd; camera(uv, ro, rd);
  float t = ro.z - 3.2, id = -1.;
  for (int i = 0; i < 140; i++) { vec2 h = map(ro + rd * t); if (h.x < .0006 * t) { id = h.y; break; } t += h.x * .74; if (t > ro.z + 4.) break; }
  vec3 col; float det = 0.;
  if (id < 0.) col = backdrop(uv);
  else { vec3 p = ro + rd * t, n = nrm(p, .0018); col = shade(p, n, rd, id); det = id < 2.5 ? 1. : .55; }
  col = finish(col, uv);
  outC = vec4(pow(sat(col), vec3(1. / 2.2)), det);
}
