const VERSION = 'v0.2.0+2';
const $ = (s) => document.querySelector(s);
$('#ver').textContent = VERSION;

const canvas = $('#c');
const gl = canvas.getContext('webgl2', {
  antialias: false, alpha: false, depth: false, stencil: false,
  preserveDrawingBuffer: false, powerPreference: 'high-performance',
});
function fail(msg) { const e = $('#err'); e.textContent = msg; e.hidden = false; throw new Error(msg); }
if (!gl) fail('This browser cannot run WebGL2, which this page needs.');
const HALF = !!gl.getExtension('EXT_color_buffer_float');

// ---------------------------------------------------------------- shaders

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const FSQ_VS = HEAD + `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE = `
// over-bright colours keep their hue and fade toward white, instead of clipping to lime or pink
vec3 roll(vec3 c) {
  float m = max(max(c.r, c.g), c.b);
  if (m <= 1.0) return c;
  return mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.8, 0.0, 1.0));
}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0; }
float gnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(hash33(i), f);
  float n100 = dot(hash33(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
  float n010 = dot(hash33(i + vec3(0, 1, 0)), f - vec3(0, 1, 0));
  float n110 = dot(hash33(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
  float n001 = dot(hash33(i + vec3(0, 0, 1)), f - vec3(0, 0, 1));
  float n101 = dot(hash33(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
  float n011 = dot(hash33(i + vec3(0, 1, 1)), f - vec3(0, 1, 1));
  float n111 = dot(hash33(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
             mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * gnoise(p); p = p * 2.03 + vec3(17.1, -3.7, 5.3); a *= 0.5; } return s; }
float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * gnoise(p); p = p * 2.03 + vec3(17.1, -3.7, 5.3); a *= 0.5; } return s; }
`;

// Static look of a strand scene: colour, rest direction and strand length, drawn once per scene.
const SOURCE_FS = HEAD + NOISE + `
in vec2 vUv;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oDir;
uniform int uScene;
uniform float uAspect, uHorizon;
void main() {
  vec2 uv = vUv;
  vec2 q = vec2(uv.x * uAspect, uv.y);
  vec3 col; float restA; float lenK;
  if (uScene == 0) {
    float hills = fbm(vec3(q * 1.1, 1.7));
    float tufts = fbm3(vec3(q * 6.5, 4.2));
    float dry = smoothstep(0.02, 0.32, fbm3(vec3(q * 1.7 + 7.0, 9.0)));
    float l = clamp(0.5 + hills * 1.6 + tufts * 0.55, 0.0, 1.0);
    vec3 deep = vec3(0.035, 0.12, 0.03), mid = vec3(0.19, 0.40, 0.07);
    vec3 lit = vec3(0.58, 0.75, 0.20), straw = vec3(0.80, 0.73, 0.40);
    col = mix(deep, mid, smoothstep(0.0, 0.55, l));
    col = mix(col, lit, smoothstep(0.5, 1.0, l));
    col = mix(col, straw, dry * 0.5 * smoothstep(0.3, 0.9, l));
    restA = 1.25 + 1.15 * hills + 0.6 * tufts;
    lenK = 0.8 + 0.45 * l;
  } else {
    float hor = uHorizon;
    float dz = max(hor - uv.y, 0.0);
    float z = 0.3 / (dz + 0.03);
    vec2 w = vec2((uv.x - 0.5) * uAspect * z, z);
    float patchN = fbm3(vec3(w * 0.5, 2.0));
    float fineN = gnoise(vec3(w * 3.0, 5.0));
    float l = clamp(0.55 + patchN * 1.3 + fineN * 0.2, 0.0, 1.0);
    vec3 dark = vec3(0.30, 0.16, 0.05), gold = vec3(0.86, 0.60, 0.22), pale = vec3(1.0, 0.86, 0.55);
    col = mix(dark, gold, smoothstep(0.1, 0.7, l));
    col = mix(col, pale, smoothstep(0.75, 1.0, l) * 0.6);
    float farK = smoothstep(0.5, 1.0, uv.y / hor);
    col = mix(col, vec3(0.95, 0.58, 0.32), farK * 0.5);
    restA = 1.5708 + 0.15 + 0.3 * patchN + 0.15 * fineN;
    lenK = 0.9 + 0.3 * l;
    if (uv.y > hor) lenK = 0.0;
  }
  oCol = vec4(col, 1.0);
  oDir = vec4(cos(restA) * 0.5 + 0.5, sin(restA) * 0.5 + 0.5, lenK * 0.5, 1.0);
}`;

// Wind field: sway now (r), sway a moment ago for the tips (g), drifting light pools (b).
const WIND_FS = HEAD + NOISE + `
in vec2 vUv;
out vec4 o;
uniform float uTime, uWind, uAspect;
uniform vec2 uWindDir;
float swayAt(vec2 q, float t) {
  vec2 wd = uWindDir;
  float gust = fbm3(vec3(q * 1.5 - wd * t * 0.32, t * 0.06));
  float wave = sin(dot(q, wd) * 6.0 - t * 1.4 + 2.2 * fbm3(vec3(q * 0.7, t * 0.04 + 3.0)));
  float sub = gnoise(vec3(q * 3.5 + 11.0, t * 0.3));
  float lean = 0.5 * sin(t * 0.23) + 0.25 * sin(t * 0.61 + 1.3);
  return uWind * (0.9 * gust + 0.4 * wave + 0.4 * sub + 0.25 * lean);
}
void main() {
  vec2 q = vec2(vUv.x * uAspect, vUv.y);
  float now = swayAt(q, uTime);
  float lag = swayAt(q, uTime - 0.45);
  float pool = smoothstep(-0.2, 0.35, fbm3(vec3(q * 1.1 - vec2(0.05, 0.015) * uTime, 7.0)));
  o = vec4(now * 0.25 + 0.5, lag * 0.25 + 0.5, pool, 1.0);
}`;

const SKY = `
const vec2 SUN_UV = vec2(0.68, 0.0);
vec3 sunsetSky(vec2 uv, float hor, float aspect, float t, out vec2 dir) {
  float e = (uv.y - hor) / (1.0 - hor);
  vec3 c = mix(vec3(1.0, 0.62, 0.30), vec3(0.80, 0.42, 0.40), smoothstep(0.0, 0.35, e));
  c = mix(c, vec3(0.20, 0.16, 0.36), smoothstep(0.3, 1.0, e));
  vec2 sp = vec2(SUN_UV.x, hor + 0.08);
  float d = length((uv - sp) * vec2(aspect, 1.0));
  c += vec3(1.0, 0.72, 0.42) * exp(-d * 8.0) * 0.55;
  c = mix(c, vec3(1.0, 0.95, 0.80), smoothstep(0.048, 0.042, d));
  float cl = fbm3(vec3(uv.x * 2.5 - t * 0.012, uv.y * 16.0, 1.0));
  c = mix(c, c * vec3(0.72, 0.52, 0.6), smoothstep(0.05, 0.3, cl) * 0.6 * smoothstep(0.0, 0.25, e));
  dir = normalize(vec2(1.0, 0.25 * cl));
  return c;
}
`;

const GROUND_FS = HEAD + NOISE + SKY + `
in vec2 vUv;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oDir;
uniform int uScene;
uniform float uTime, uAspect, uHorizon;
uniform sampler2D uSrcCol, uSrcDir;
void main() {
  vec2 uv = vUv;
  if (uScene == 1 && uv.y > uHorizon) {
    vec2 dir;
    vec3 c = sunsetSky(uv, uHorizon, uAspect, uTime, dir);
    oCol = vec4(roll(c), 1.0);
    oDir = vec4(dir * 0.5 + 0.5, 1.0, 1.0);
    return;
  }
  vec3 c = texture(uSrcCol, uv).rgb;
  vec2 d = texture(uSrcDir, uv).xy * 2.0 - 1.0;
  oCol = vec4(c * (uScene == 2 ? 0.85 : 0.3), 1.0);
  oDir = vec4(normalize(d + vec2(0.0, 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
}`;

const STRAND_VS = HEAD + `
// over-bright colours keep their hue and fade toward white, instead of clipping to lime or pink
vec3 roll(vec3 c) {
  float m = max(max(c.r, c.g), c.b);
  if (m <= 1.0) return c;
  return mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.8, 0.0, 1.0));
}
layout(location = 0) in vec2 aRoot;
layout(location = 1) in vec4 aSeed;
layout(location = 2) in float aV;
uniform vec2 uRes, uWindDir, uSun;
uniform float uTime, uAspect, uWind, uLen, uWidth, uRootTop, uHorizon;
uniform int uScene;
uniform sampler2D uWindTex, uSrcCol, uSrcDir;
uniform vec4 uPtr;
uniform float uPtrAmt;
out vec3 vCol;
out vec2 vDir;
out float vSide;
const int SEG = 6;
float cross2(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
void main() {
  int vid = int(aV + 0.5);
  int k = vid >> 1;
  float side = float(vid & 1) * 2.0 - 1.0;
  float s = float(k) / float(SEG);
  vec2 uv = vec2(aRoot.x, aRoot.y * uRootTop);
  vec4 sd = texture(uSrcDir, uv);
  float lenK = sd.z * 2.0;
  vec2 rd = normalize(sd.xy * 2.0 - 1.0 + vec2(0.0, 1e-4));
  float restA = atan(rd.y, rd.x);
  float persp = 1.0;
  if (uScene == 1) persp = mix(1.35, 0.12, pow(clamp(uv.y / uHorizon, 0.0, 1.0), 0.75));
  float L = uLen * lenK * persp * (0.7 + 0.6 * aSeed.x);
  float W = max(uWidth * persp * (0.75 + 0.5 * aSeed.y), 0.7);

  vec4 wt = texture(uWindTex, uv);
  float now = (wt.r - 0.5) * 4.0, lag = (wt.g - 0.5) * 4.0, pool = wt.b;
  float lean = cross2(rd, uWindDir) * uWind * 0.3;
  vec2 dp = (uv - uPtr.xy) * vec2(uAspect, 1.0);
  float pf = exp(-dot(dp, dp) / 0.01) * uPtrAmt;
  float push = cross2(rd, normalize(uPtr.zw + vec2(1e-5, 0.0))) * pf * 1.4;
  float own = 0.06 * sin(uTime * (1.7 + 2.0 * aSeed.z) + aSeed.w * 40.0);

  vec2 p = uv * uRes;
  float seg = L / float(SEG);
  for (int i = 0; i < SEG; i++) {
    if (i >= k) break;
    float si = (float(i) + 0.5) / float(SEG);
    float ai = restA + (mix(now, lag, si) + lean + push) * pow(si, 1.3) + own * si;
    p += vec2(cos(ai), sin(ai)) * seg;
  }
  float a = restA + (mix(now, lag, s) + lean + push) * pow(s, 1.3) + own * s;
  vec2 d = vec2(cos(a), sin(a));
  float taper = 1.0 - 0.8 * s;
  if (uScene == 1) taper = s < 0.6 ? 0.55 : (s < 0.95 ? 1.4 : 0.35);
  p += vec2(-d.y, d.x) * side * 0.5 * W * taper;
  if (lenK <= 0.001) p = vec2(-100.0);
  gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0);

  vec3 col = texture(uSrcCol, uv + rd * (L * 0.5) / uRes).rgb;
  col *= 0.84 + 0.32 * aSeed.w;
  // a photo keeps its own brightness; the drawn scenes were coloured for deeper shading
  float shade = uScene == 2 ? mix(0.74, 1.1, pow(s, 0.7)) * mix(0.88, 1.1, pool)
                            : mix(0.36, 1.08, pow(s, 0.7)) * mix(0.68, 1.2, pool);
  float glint = pow(max(dot(d, uSun), 0.0), 12.0) * pool;
  vec3 warm = uScene == 1 ? vec3(1.0, 0.78, 0.45) : vec3(1.0, 0.96, 0.78);
  col = col * shade + warm * glint * 0.2 * s;
  vCol = roll(col);
  vDir = d;
  vSide = side;
}`;

const STRAND_FS = HEAD + `
in vec3 vCol;
in vec2 vDir;
in float vSide;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oDir;
void main() {
  float e = 1.0 - 0.3 * vSide * vSide;
  oCol = vec4(vCol * e, 1.0);
  oDir = vec4(vDir * 0.5 + 0.5, 0.0, 1.0);
}`;

const FIELD_HEAD = `
in vec2 vUv;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oDir;
uniform float uTime, uAspect, uWind;
uniform vec4 uPtr;
uniform float uPtrAmt;
`;

const FIRE_FS = HEAD + NOISE + FIELD_HEAD + `
vec3 firePal(float h) {
  h = clamp(h, 0.0, 1.0);
  vec3 c = mix(vec3(0.0), vec3(0.42, 0.03, 0.01), smoothstep(0.0, 0.25, h));
  c = mix(c, vec3(0.92, 0.22, 0.02), smoothstep(0.2, 0.5, h));
  c = mix(c, vec3(1.0, 0.58, 0.10), smoothstep(0.45, 0.75, h));
  c = mix(c, vec3(1.0, 0.90, 0.60), smoothstep(0.72, 1.0, h));
  return c;
}
float embers(vec2 q, float t) {
  float e = 0.0;
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 14.0 + fl * 10.0;
    vec2 g = q * sc;
    g.y -= t * (2.2 + fl * 0.9);
    g.x += sin(g.y * 0.45 + fl * 2.1 + t * 0.7) * 0.6;
    vec2 id = floor(g), f = fract(g) - 0.5;
    float h = hash12(id + fl * 37.1);
    if (h > 0.9) {
      vec2 o = (hash22(id + 3.1) - 0.5) * 0.5;
      float d = length(f - o);
      float tw = 0.6 + 0.4 * sin(t * 9.0 + h * 60.0);
      e += smoothstep(0.16, 0.0, d) * tw * (h - 0.9) * 10.0 * (0.5 + 0.5 / (1.0 + fl));
    }
  }
  return e;
}
// one flame: a column that narrows as it rises and sways more near its tip
float lick(vec2 q, float x0, float h0, float wd, float ph, float t) {
  float y = max(q.y, 0.0);
  h0 *= 0.85 + 0.45 * gnoise(vec3(ph, t * 1.3, 0.5));
  float sway = 0.3 * fbm3(vec3(y * 1.6 - t * 0.9, ph, t * 0.2)) * y;
  float w = wd * (1.0 - smoothstep(0.0, h0, y) * 0.92);
  return (1.0 - smoothstep(w * 0.2, w, abs(q.x - x0 - sway))) * (1.0 - smoothstep(h0 * 0.35, h0, y));
}
void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y);
  vec2 pq = vec2((uPtr.x - 0.5) * uAspect, uPtr.y);
  vec2 dp = q - pq;
  float pf = exp(-dot(dp, dp) / 0.03) * uPtrAmt;
  vec2 push = normalize(uPtr.zw + vec2(1e-5, 0.0)) * pf * 0.12;
  vec3 P = vec3(q * vec2(2.4, 1.3) - vec2(0.0, t * 1.3), t * 0.3);
  vec2 w = vec2(fbm3(P), fbm3(P + vec3(5.2, 1.3, 2.1)));
  vec2 qw = q + w * vec2(0.26, 0.10) * (0.2 + q.y) - push * (0.3 + q.y);
  // rising noise, stretched up, carves the tongues
  float n = fbm(vec3(qw.x * 4.6, qw.y * 2.0 - t * 2.6, t * 0.5)) * 0.95 + 0.5;
  float hk = 0.95 + 0.4 * uWind;
  float shape = lick(qw, 0.0, 0.78 * hk, 0.34, 0.0, t);
  shape = max(shape, lick(qw, -0.30, 0.52 * hk, 0.22, 3.1, t));
  shape = max(shape, lick(qw, 0.27, 0.58 * hk, 0.24, 6.7, t));
  shape = max(shape, lick(qw, -0.12, 0.66 * hk, 0.18, 9.3, t) * 0.9);
  shape = max(shape, lick(qw, 0.13, 0.62 * hk, 0.18, 12.9, t) * 0.9);
  float heat = shape * 1.1 - (n - 0.3) * (0.45 + q.y * 2.6);
  heat = clamp(min(heat, shape * 1.15), 0.0, 1.0);
  // glowing bed of coals
  float bed = smoothstep(0.07, 0.0, q.y) * smoothstep(0.75, 0.25, abs(q.x));
  float coal = 0.5 + 0.5 * gnoise(vec3(q.x * 14.0, q.y * 14.0, t * 0.8));
  heat = max(heat, bed * (0.35 + 0.5 * coal));
  vec3 col = firePal(heat);
  float glow = exp(-length((q - vec2(0.0, 0.15)) * vec2(0.9, 1.4)) * 2.4);
  col += vec3(0.40, 0.08, 0.02) * glow * 0.4 * (1.0 - heat);
  float em = embers(q - w * 0.05, t) * smoothstep(1.1, 0.15, abs(q.x)) * smoothstep(0.05, 0.25, q.y);
  col += vec3(1.0, 0.55, 0.15) * em * (1.0 - heat);
  vec2 v = vec2(w.x * 1.4 + (n - 0.5) * 1.2 - push.x * 6.0, 1.0);
  oCol = vec4(col, 1.0);
  oDir = vec4(normalize(v) * 0.5 + 0.5, 0.0, 1.0);
}`;

const WATER_FS = HEAD + NOISE + FIELD_HEAD + `
const float HOR = 0.68;
const float CAM_H = 2.0;
vec3 SUN = normalize(vec3(0.10, 0.075, 1.0));
vec3 skyCol(vec3 d) {
  float e = max(d.y, 0.0);
  vec3 c = mix(vec3(1.0, 0.56, 0.28), vec3(0.62, 0.36, 0.42), smoothstep(0.0, 0.12, e));
  c = mix(c, vec3(0.12, 0.13, 0.30), smoothstep(0.1, 0.45, e));
  float sd = max(dot(d, SUN), 0.0);
  c += vec3(1.0, 0.65, 0.35) * pow(sd, 60.0) * 0.6 + vec3(1.0, 0.8, 0.5) * pow(sd, 8.0) * 0.15;
  c = mix(c, vec3(1.0, 0.95, 0.82), smoothstep(0.9993, 0.9996, sd));
  return c;
}
// height and its gradient on the water plane
vec3 waves(vec2 p, float t, float dist) {
  float h = 0.0; vec2 g = vec2(0.0);
  float amp = 0.20 * (0.35 + 0.65 * uWind);
  float fr = 0.6;
  for (int i = 0; i < 13; i++) {
    float fi = float(i);
    float th = (hash12(vec2(fi, 3.7)) - 0.5) * 2.2;
    vec2 dir = vec2(sin(th), -cos(th));
    float om = sqrt(9.8 * fr) * 0.55;
    float ph = dot(dir, p) * fr - t * om + fi * 1.7;
    float fade = exp(-dist * fr * 0.018);
    float sn = sin(ph);
    float e = exp(sn - 1.0);
    h += amp * e * fade;
    g += amp * e * cos(ph) * fr * dir * fade;
    fr *= 1.3;
    amp *= 0.74;
  }
  return vec3(h, g);
}
void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec2 sp = vec2((uv.x - 0.5) * uAspect, uv.y - HOR);
  vec3 d = normalize(vec3(sp.x, sp.y, 1.25));
  if (d.y >= 0.0) {
    vec3 c = skyCol(d);
    float cl = fbm3(vec3(uv.x * 2.2 - t * 0.01, uv.y * 18.0, 2.0));
    c = mix(c, c * vec3(0.75, 0.55, 0.62), smoothstep(0.05, 0.3, cl) * 0.55 * smoothstep(0.0, 0.08, d.y));
    oCol = vec4(roll(c), 1.0);
    oDir = vec4(normalize(vec2(1.0, 0.25 * cl)) * 0.5 + 0.5, 1.0, 1.0);
    return;
  }
  float tt = CAM_H / -d.y;
  vec2 p = d.xz * tt;
  vec3 wv = waves(p, t, tt);
  float h = wv.x; vec2 g = wv.yz;
  // ripples from the mouse
  vec2 psp = vec2((uPtr.x - 0.5) * uAspect, uPtr.y - HOR);
  if (psp.y < -0.01) {
    vec3 pd = normalize(vec3(psp.x, psp.y, 1.25));
    vec2 pp = pd.xz * (CAM_H / -pd.y);
    vec2 r2 = p - pp;
    float r = length(r2) + 1e-4;
    float env = exp(-r * 0.35) * uPtrAmt * 0.12;
    float rp = r * 3.0 - t * 7.0;
    h += sin(rp) * env;
    g += cos(rp) * 3.0 * env * r2 / r;
  }
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 R = reflect(d, N);
  R.y = abs(R.y);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, -d), 0.0), 5.0);
  vec3 body = vec3(0.006, 0.03, 0.055) + vec3(0.02, 0.10, 0.11) * clamp(h * 3.0 + 0.3, 0.0, 1.0);
  vec3 col = mix(body, skyCol(R) * 0.9, fres);
  // tiny facets scatter the sun into sparkles along its path
  vec2 fq = p * 7.0;
  vec3 fac = vec3(gnoise(vec3(fq, t * 1.6)), 0.0, gnoise(vec3(fq + 9.1, t * 1.6)));
  vec3 Ns = normalize(N + fac * 0.22 * exp(-tt * 0.03));
  vec3 Rs = reflect(d, Ns);
  float spec = pow(max(dot(R, SUN), 0.0), 700.0) * 6.0 + pow(max(dot(Rs, SUN), 0.0), 1600.0) * 26.0;
  col += vec3(1.0, 0.82, 0.55) * spec;
  float foam = smoothstep(0.2, 0.32, h) * smoothstep(0.0, 0.4, gnoise(vec3(p * 2.0, t * 0.5)));
  col = mix(col, vec3(0.80, 0.80, 0.78), foam * 0.35 * exp(-tt * 0.02));
  col = mix(col, skyCol(normalize(vec3(d.x, 0.0, d.z))), 1.0 - exp(-tt * 0.012));
  vec2 sg = vec2(dFdx(h), dFdy(h));
  vec2 tan2 = length(sg) > 1e-6 ? normalize(vec2(-sg.y, sg.x)) : vec2(1.0, 0.0);
  if (tan2.x < 0.0) tan2 = -tan2;
  oCol = vec4(roll(col), 1.0);
  oDir = vec4(tan2 * 0.5 + 0.5, 0.0, 1.0);
}`;

const AURORA_FS = HEAD + NOISE + FIELD_HEAD + `
const float LAKE = 0.28;
float ridge(float x) {
  return LAKE + 0.025 + 0.08 * (fbm3(vec3(x * 0.9, 0.0, 4.0)) + 0.35) + 0.025 * abs(gnoise(vec3(x * 5.0, 1.0, 1.0)));
}
vec3 sky(vec2 uv, float t, float pf, out float tilt) {
  vec2 q = vec2(uv.x * uAspect, uv.y);
  vec3 col = mix(vec3(0.035, 0.06, 0.11), vec3(0.006, 0.01, 0.03), smoothstep(0.1, 1.0, uv.y));
  vec2 sg = q * 70.0;
  vec2 sid = floor(sg);
  float sh = hash12(sid);
  if (sh > 0.975) {
    vec2 o = hash22(sid) - 0.5;
    float d = length(fract(sg) - 0.5 - o * 0.6);
    col += vec3(0.85, 0.9, 1.0) * smoothstep(0.3, 0.0, d) * (0.55 + 0.45 * sin(t * 3.0 + sh * 90.0));
  }
  vec3 au = vec3(0.0);
  tilt = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float wav = fbm3(vec3(q.x * 1.1 + fi * 7.0, t * 0.12 * (0.5 + uWind), 2.0 + fi));
    float y0 = 0.47 + fi * 0.11 + wav * 0.22 + 0.04 * sin(q.x * 2.0 + t * 0.3 + fi) + pf * 0.06;
    float above = uv.y - y0;
    // bright lower hem, then a long fade upward
    float hem = smoothstep(-0.008, 0.004, above) * exp(-max(above, 0.0) * 28.0);
    float veil = smoothstep(-0.008, 0.02, above) * exp(-max(above, 0.0) * (3.2 - fi * 0.6));
    float rays = 0.5 + 0.7 * gnoise(vec3(q.x * 34.0 + wav * 9.0, uv.y * 1.1, t * 0.9 + fi * 5.0));
    rays = max(rays, 0.0) * (0.6 + 0.6 * gnoise(vec3(q.x * 7.0 + wav * 3.0, t * 0.35, fi * 3.0)));
    float bright = 0.8 + 0.6 * fbm3(vec3(q.x * 1.8, t * 0.4, fi * 9.0));
    float inten = (hem * 1.3 + veil * rays) * max(bright, 0.0);
    vec3 c = mix(vec3(0.15, 1.0, 0.55), vec3(0.75, 0.28, 0.90), smoothstep(0.04, 0.34, above));
    c = mix(c, vec3(0.75, 1.0, 0.85), hem * 0.5);
    au += c * inten * (0.95 - fi * 0.2);
    tilt += veil * wav * 0.7;
  }
  return col + au;
}
void main() {
  vec2 uv = vUv;
  float t = uTime * 0.6;
  vec2 dp = (uv - uPtr.xy) * vec2(uAspect, 1.0);
  float pf = exp(-dot(dp, dp) / 0.03) * uPtrAmt;
  float x = uv.x * uAspect;
  float tilt;
  vec3 col;
  vec2 dir;
  float style = 0.0;
  if (uv.y < LAKE) {
    style = 1.0;
    // the lake mirrors sky and mountains, broken up by ripples
    float depth = (LAKE - uv.y) / LAKE;
    float rip = gnoise(vec3(x * 18.0, uv.y * (60.0 + 140.0 * (1.0 - depth)) - t * 2.0, t * 0.6));
    vec2 r = vec2(uv.x + rip * 0.006 * (0.4 + depth), 2.0 * LAKE - uv.y + rip * 0.01 * (0.4 + depth));
    col = r.y < ridge(r.x * uAspect) ? vec3(0.01, 0.015, 0.025) : sky(r, t, pf, tilt) * 0.6;
    dir = normalize(vec2(1.0, rip * 0.35));
  } else if (uv.y < ridge(x)) {
    float rim = smoothstep(0.012, 0.0, ridge(x) - uv.y);
    col = vec3(0.012, 0.018, 0.03) + vec3(0.02, 0.06, 0.05) * rim;
    dir = normalize(vec2(1.0, 0.4 * gnoise(vec3(x * 5.0, uv.y * 5.0, 0.0))));
  } else {
    col = sky(uv, t, pf, tilt);
    dir = normalize(vec2(tilt + 0.12 * sin(x * 3.0 + t), 1.0));
  }
  oCol = vec4(roll(col), 1.0);
  oDir = vec4(dir * 0.5 + 0.5, style, 1.0);
}`;

const RAIN_FS = HEAD + NOISE + FIELD_HEAD + `
uniform float uFlash;
uniform vec2 uBolt;
const float GROUND = 0.3;
// a row of dark buildings with lit windows on the horizon
float skyline(float x) {
  float id = floor(x * 7.0);
  float h = hash12(vec2(id, 4.0));
  return GROUND + 0.03 + 0.17 * h * h + 0.035 * step(0.82, hash12(vec2(id, 9.0)));
}
vec3 town(vec2 uv, float x) {
  float id = floor(x * 7.0);
  float top = skyline(x);
  vec2 wg = vec2(x * 42.0, (uv.y - GROUND) * 75.0);
  vec2 wid = floor(wg), wf = fract(wg);
  float lit = step(0.64, hash12(wid + id * 13.0));
  float win = lit * step(0.2, wf.x) * step(wf.x, 0.8) * step(0.25, wf.y) * step(wf.y, 0.8);
  win *= step(uv.y, top - 0.012) * step(GROUND + 0.012, uv.y);
  vec3 warm = mix(vec3(1.0, 0.70, 0.36), vec3(0.70, 0.82, 1.0), step(0.84, hash12(wid + 3.3)));
  return vec3(0.014, 0.016, 0.026) + warm * win * (0.55 + 0.45 * hash12(wid + 8.0));
}
vec3 nightSky(vec2 uv, vec2 q, float t) {
  float e = (uv.y - GROUND) / (1.0 - GROUND);
  vec3 c = mix(vec3(0.12, 0.13, 0.17), vec3(0.025, 0.03, 0.045), smoothstep(0.0, 0.9, e));
  c += vec3(0.40, 0.22, 0.10) * exp(-e * 6.0) * 0.45;
  float cl = fbm(vec3(q.x * 1.3 - t * 0.02, uv.y * 3.2, t * 0.03));
  c = mix(c, c * 1.7 + vec3(0.02, 0.022, 0.03), smoothstep(-0.1, 0.4, cl) * 0.6);
  c += vec3(0.55, 0.58, 0.85) * uFlash * (0.25 + 0.75 * smoothstep(-0.2, 0.5, cl)) * (0.4 + 0.6 * e);
  return c;
}
// one layer of falling streaks: sheared so they slant, stretched so they are long
float rain(vec2 q, float t, float sc, float vel, float slant, float dens, float seed) {
  vec2 s = vec2(q.x + q.y * slant, q.y);
  vec2 g = vec2(s.x * sc, (s.y + t * vel) * sc * 0.22);
  vec2 id = floor(g), f = fract(g);
  float h = hash12(id + seed);
  if (h > dens) return 0.0;
  vec2 r2 = hash22(id + seed + 7.0);
  float len = 0.35 + 0.45 * r2.y;
  float y0 = (1.0 - len) * hash12(id + seed + 3.0);
  float along = (f.y - y0) / len;
  if (along < 0.0 || along > 1.0) return 0.0;
  return smoothstep(0.1, 0.0, abs(f.x - 0.2 - 0.6 * r2.x)) * (1.0 - along) * (0.55 + 0.45 * h / dens);
}
void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y);
  vec2 pq = vec2((uPtr.x - 0.5) * uAspect, uPtr.y);
  vec2 dp = q - pq;
  float pf = exp(-dot(dp, dp) / 0.02) * uPtrAmt;
  float slant = 0.16 + 0.12 * uWind + normalize(uPtr.zw + vec2(1e-5, 0.0)).x * pf * 0.7;
  float dens = 0.2 + 0.22 * uWind;
  vec2 rainDir = normalize(vec2(-slant, 1.0));
  float x = q.x;
  vec3 col;
  vec2 dir;
  float style = 0.0;
  if (uv.y > GROUND) {
    bool house = uv.y < skyline(x);
    col = house ? town(uv, x) + vec3(0.2, 0.22, 0.32) * uFlash * 0.2 : nightSky(uv, q, t);
    dir = house ? vec2(0.0, 1.0) : rainDir;
    if (uFlash > 0.02 && !house) {
      float bx = uBolt.x + 0.1 * fbm3(vec3(uv.y * 5.0, uBolt.y, 0.0)) + 0.025 * gnoise(vec3(uv.y * 28.0, uBolt.y, 1.0));
      float bx2 = uBolt.x + 0.1 * fbm3(vec3((uv.y + 0.004) * 5.0, uBolt.y, 0.0)) + 0.025 * gnoise(vec3((uv.y + 0.004) * 28.0, uBolt.y, 1.0));
      float dx = abs(x - bx);
      float bolt = (smoothstep(0.0045, 0.0, dx) + exp(-dx * 60.0) * 0.35) * min(uFlash, 1.0);
      col += vec3(0.85, 0.85, 1.0) * bolt * 1.6;
      if (bolt > 0.3) dir = normalize(vec2((bx2 - bx) / 0.004, 1.0));
    }
  } else {
    // wet street: a plane seen in perspective that mirrors the town, rings where drops land
    style = 1.0;
    float dz = GROUND - uv.y;
    float z = 0.22 / (dz + 0.012);
    vec2 w = vec2(x * z, z);
    float wob = gnoise(vec3(w * vec2(2.0, 0.6), t * 0.9)) + 0.5 * gnoise(vec3(w * vec2(6.0, 2.0), t * 1.3));
    float ry = GROUND + dz * 0.8;
    float rx = x + wob * 0.02;
    vec3 refl = ry < skyline(rx) ? town(vec2(uv.x, ry), rx) : nightSky(vec2(uv.x, ry), vec2(rx, ry), t);
    // puddles mirror the town; the rest of the street only shines a little
    float puddle = smoothstep(-0.05, 0.25, fbm3(vec3(w * vec2(0.9, 0.35), 4.0)));
    col = vec3(0.012, 0.014, 0.02) + refl * mix(0.08, 0.42, puddle) * exp(-dz * 2.5);
    vec2 rg = w * 12.0;
    vec2 id = floor(rg), f = fract(rg) - 0.5;
    float h = hash12(id + 31.0);
    float ph = fract(t * (0.7 + 0.5 * h) + h * 7.0);
    float rr = length(f - (hash22(id + 5.0) - 0.5) * 0.3);
    float ring = smoothstep(0.06, 0.0, abs(rr - ph * 0.4)) * pow(1.0 - ph, 1.5)
               * step(h, 0.35 + 0.35 * uWind) * exp(-z * 0.12);
    col += (vec3(0.32, 0.34, 0.42) + refl * 0.8) * ring;
    vec2 gr = vec2(dFdx(rr), dFdy(rr));
    vec2 tg = length(gr) > 1e-6 ? normalize(vec2(-gr.y, gr.x)) : vec2(1.0, 0.0);
    if (tg.x < 0.0) tg = -tg;
    dir = ring > 0.15 ? tg : vec2(1.0, 0.0);
  }
  float sky = step(GROUND, uv.y);
  float r1 = rain(q, t, 70.0, 1.1, slant, dens, 1.0) * sky;
  float r2 = rain(q, t, 38.0, 1.7, slant, dens, 2.0) * sky;
  float r3 = rain(q, t, 20.0, 2.6, slant, dens * 0.8, 3.0);
  col += vec3(0.55, 0.62, 0.75) * (1.0 + 2.0 * uFlash) * (r1 * 0.2 + r2 * 0.32 + r3 * 0.45);
  if (r3 > 0.25) { dir = rainDir; style = 0.0; }
  oCol = vec4(roll(col), 1.0);
  oDir = vec4(dir * 0.5 + 0.5, style, 1.0);
}`;

const SNOW_FS = HEAD + NOISE + FIELD_HEAD + `
float hillY(float x) { return 0.27 + 0.05 * fbm3(vec3(x * 0.8, 3.0, 0.0)) + 0.025 * sin(x * 1.7 + 0.6); }
// a pine: stacked tiers that narrow toward the top, snow along their upper edges
float pine(vec2 p, float h, float w, out float cap) {
  cap = 0.0;
  if (p.y < 0.0 || p.y > h) return 0.0;
  float s = p.y / h;
  float tier = fract(s * 3.6 + 0.2);
  float half_ = w * (1.0 - s) * (1.0 - 0.45 * tier) + 0.002;
  float trunk = step(abs(p.x), w * 0.07) * step(s, 0.08);
  float body = step(abs(p.x), half_) * step(0.06, s);
  cap = body * smoothstep(0.012, 0.0, half_ - abs(p.x)) * step(0.3, tier);
  return max(body, trunk);
}
float forest(vec2 q, float scale, float seed, float lift, out float cap) {
  float cell = 0.13 * scale;
  float id0 = floor(q.x / cell);
  float cov = 0.0;
  cap = 0.0;
  for (int k = -2; k <= 2; k++) {
    float id = id0 + float(k);
    if (hash12(vec2(id, seed)) < 0.3) continue;
    float x0 = (id + 0.5 + (hash12(vec2(id, seed + 1.0)) - 0.5) * 0.7) * cell;
    float h = (0.10 + 0.17 * hash12(vec2(id, seed + 2.0))) * scale;
    float cp;
    float c = pine(q - vec2(x0, hillY(x0) + lift), h, h * 0.3, cp);
    if (c > cov) { cov = c; cap = cp; }
  }
  return cov;
}
// one layer of flakes, each swaying on its own as it falls
float flakes(vec2 q, float t, float sc, float fall, float drift, float seed, out vec2 vel) {
  vec2 g = q * sc + vec2(-t * drift, t * fall) * sc;
  vec2 id = floor(g), f = fract(g);
  float h = hash12(id + seed * 17.0);
  float w = t * (0.8 + 0.6 * h) + h * 40.0;
  vel = vec2(drift + 0.25 * cos(w) * (0.8 + 0.6 * h) / sc, -fall);
  if (h > 0.5) return 0.0;
  vec2 o = vec2(0.5 + 0.25 * sin(w), 0.3 + 0.4 * hash12(id + seed * 5.0));
  return smoothstep(0.17, 0.05, length(f - o));
}
void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y);
  vec2 dp = q - vec2((uPtr.x - 0.5) * uAspect, uPtr.y);
  float pf = exp(-dot(dp, dp) / 0.03) * uPtrAmt;
  vec2 pdir = normalize(uPtr.zw + vec2(1e-5, 0.0));
  float e = clamp((uv.y - 0.25) / 0.75, 0.0, 1.0);
  vec3 col = mix(vec3(0.07, 0.10, 0.20), vec3(0.01, 0.015, 0.045), e);
  vec2 mc = vec2(0.28 * uAspect, 0.78);
  float md = length(q - mc);
  col += vec3(0.55, 0.6, 0.75) * exp(-md * 7.0) * 0.35;
  col = mix(col, vec3(0.95, 0.95, 0.88), smoothstep(0.046, 0.04, md));
  vec2 sg = q * 80.0;
  float sh = hash12(floor(sg));
  if (sh > 0.985) col += vec3(0.7, 0.75, 0.9) * smoothstep(0.3, 0.0, length(fract(sg) - 0.5)) * (0.5 + 0.5 * sin(t * 2.0 + sh * 80.0)) * e;
  vec2 dir = vec2(1.0, 0.0);
  float style = 0.0;
  float capB, capF;
  if (forest(q, 0.8, 3.0, -0.015, capB) > 0.5) {
    col = mix(vec3(0.06, 0.09, 0.15), vec3(0.5, 0.57, 0.72), capB * 0.8);
    dir = vec2(0.0, 1.0);
  }
  float hy = hillY(q.x);
  if (uv.y < hy) {
    // moonlit snow with soft drifts and a few glints
    float dr = fbm3(vec3(q.x * 2.5, uv.y * 9.0, 1.0));
    col = mix(vec3(0.30, 0.37, 0.55), vec3(0.80, 0.85, 0.95), clamp(0.62 + dr * 1.3 - (hy - uv.y) * 1.1, 0.0, 1.0));
    vec2 gg = q * 110.0;
    float gh = hash12(floor(gg));
    if (gh > 0.97) col += vec3(0.6) * smoothstep(0.35, 0.0, length(fract(gg) - 0.5)) * max(0.0, sin(t * 1.5 + gh * 70.0));
    dir = normalize(vec2(1.0, 0.3 * dr));
    style = 1.0;
  }
  if (forest(q, 1.7, 9.0, -0.12, capF) > 0.5) {
    col = mix(vec3(0.012, 0.022, 0.026), vec3(0.75, 0.8, 0.92), capF);
    dir = vec2(0.0, 1.0);
    style = 0.0;
  }
  float spd = 0.04 + 0.12 * uWind;
  vec2 qs = q - pdir * pf * 0.07;
  vec2 v1, v2, v3;
  float f1 = flakes(qs, t, 46.0, 0.05, spd * 0.6, 1.0, v1);
  float f2 = flakes(qs, t, 24.0, 0.09, spd * 0.8, 2.0, v2);
  float f3 = flakes(qs, t, 12.0, 0.15, spd, 3.0, v3);
  float fl = f1 * 0.35 + f2 * 0.6 + f3 * 0.95;
  col = mix(col, vec3(0.92, 0.95, 1.0), clamp(fl, 0.0, 1.0));
  vec2 fv = v1 * f1 + v2 * f2 + v3 * f3;
  if (fl > 0.2) { dir = normalize(-fv); style = 0.0; }
  oCol = vec4(roll(col), 1.0);
  oDir = vec4(dir * 0.5 + 0.5, style, 1.0);
}`;

const SMOKE_FS = HEAD + NOISE + FIELD_HEAD + `
const float TIP = 0.12;
// where the middle of the plume sits at height y: calm near the stick, wild higher up
float midX(float y, float t, float ph) {
  float a = smoothstep(0.02, 0.5, y);
  return a * (0.04 * sin(y * 9.0 - t * 1.3 + ph)
            + 0.07 * sin(y * 3.7 - t * 0.55 + ph * 1.7)
            + 0.35 * a * fbm3(vec3(y * 1.6 - t * 0.22, ph, t * 0.05)) * (0.5 + 0.7 * uWind));
}
void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y);
  float y = q.y - TIP;
  vec2 dp = q - vec2((uPtr.x - 0.5) * uAspect, uPtr.y);
  float pf = exp(-dot(dp, dp) / 0.025) * uPtrAmt;
  float blow = normalize(uPtr.zw + vec2(1e-5, 0.0)).x * pf * 0.12;
  vec3 col = vec3(0.012, 0.011, 0.014) + vec3(0.06, 0.04, 0.03) * exp(-length(q - vec2(0.0, TIP)) * 3.0);
  float dens = 0.0;
  vec2 dir = vec2(0.0, 0.02);
  for (int i = 0; i < 3; i++) {
    float ph = float(i) * 2.3;
    float cx = midX(y, t, ph) + blow * smoothstep(0.0, 0.2, y);
    float slope = (midX(y + 0.01, t, ph) - midX(y - 0.01, t, ph)) * 50.0;
    vec3 P = vec3(q.x * 7.0, y * 5.0 - t * 1.0, t * 0.15 + ph * 3.0);
    float turb = fbm(P) * smoothstep(0.08, 0.6, y) * (0.6 + 0.6 * uWind);
    float w = 0.003 + 0.11 * pow(max(y, 0.0), 1.2) * (1.0 + 0.5 * float(i));
    float off = q.x - cx - turb * 0.16;
    float d = exp(-off * off / (w * w));
    d *= smoothstep(-0.004, 0.01, y) * (1.0 - smoothstep(0.6, 1.0, y));
    // it tears into ribbons as it rises
    d *= mix(1.0, smoothstep(-0.1, 0.25, fbm3(P * 1.3 + 3.0) + 0.15), smoothstep(0.15, 0.6, y));
    d *= i == 0 ? 1.0 : (i == 1 ? 0.55 : 0.35);
    dens += d;
    dir += vec2(slope + turb * 4.0, 1.0) * d;
  }
  // thin haze drifting up in the dark
  float hz = smoothstep(0.05, 0.55, fbm(vec3(q * 2.2 + vec2(0.0, -t * 0.06), t * 0.02))) * smoothstep(0.2, 0.9, uv.y);
  dens += hz * 0.22;
  dir += vec2(0.0, 0.1) * hz;
  vec3 smoke = mix(vec3(0.95, 0.75, 0.55), vec3(0.70, 0.76, 0.86), smoothstep(0.0, 0.25, y));
  col += smoke * min(dens, 1.4) * 0.85;
  // the stick and its glowing tip
  if (q.y < TIP && abs(q.x) < 0.0035) { col = vec3(0.30, 0.16, 0.09); dir = vec2(0.0, 1.0); }
  float ember = exp(-length((q - vec2(0.0, TIP)) * vec2(1.0, 0.6)) * 150.0) * (0.85 + 0.15 * sin(t * 7.0));
  col += vec3(1.0, 0.42, 0.1) * ember * 2.2;
  oCol = vec4(roll(col), 1.0);
  oDir = vec4(normalize(dir) * 0.5 + 0.5, 0.0, 1.0);
}`;

const GALAXY_FS = HEAD + NOISE + FIELD_HEAD + `
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
const float INC = 0.42; // the disk seen at a slant
const float PA = 0.38;  // and tilted on screen
void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y - 0.5);
  // the mouse bends light like a small black hole
  vec2 dq = q - vec2((uPtr.x - 0.5) * uAspect, uPtr.y - 0.5);
  float pr = length(dq) + 1e-4;
  q -= dq / pr * min(uPtrAmt * 0.0025 / pr, 0.09);
  vec2 p = rot(-PA) * (q * 0.62);
  p.y /= INC;
  float r = length(p);
  float th = atan(p.y, p.x);
  float spin = t * 0.05 * (0.4 + 0.8 * uWind);
  // two arms on a logarithmic spiral, turning as one
  const float K = 2.4;
  float arm = th + spin - K * log(r + 0.03);
  float arms = pow(0.5 + 0.5 * cos(2.0 * arm), 2.5);
  vec2 pr2 = rot(spin) * p;
  float clump = fbm(vec3(pr2 * 7.0, 1.0));
  float fine = gnoise(vec3(pr2 * 26.0, 2.0));
  float disk = exp(-r * 3.2);
  float dust = pow(0.5 + 0.5 * cos(2.0 * (arm + 0.55)), 6.0) * smoothstep(0.03, 0.12, r) * exp(-r * 2.0);
  float bulge = exp(-r * r * 260.0) * 1.6 + exp(-r * 18.0) * 0.6;
  vec3 col = vec3(0.004, 0.005, 0.012);
  vec3 armCol = mix(vec3(0.45, 0.6, 1.0), vec3(0.9, 0.92, 1.0), smoothstep(0.3, 0.0, r));
  col += armCol * disk * (0.25 + 1.4 * arms * (0.6 + 0.8 * clump + 0.3 * fine));
  // pink star-forming knots along the arms
  col += vec3(1.0, 0.35, 0.55) * smoothstep(0.32, 0.5, clump + 0.25 * fine) * arms * disk * 1.6;
  col *= 1.0 - 0.75 * dust;
  col += vec3(1.0, 0.82, 0.55) * bulge;
  // stars in front, twinkling
  vec2 sg = q * 75.0;
  float sh = hash12(floor(sg));
  if (sh > 0.975) {
    float sd = length(fract(sg) - 0.5 - (hash22(floor(sg)) - 0.5) * 0.5);
    vec3 sc = mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), hash12(floor(sg) + 2.0));
    col += sc * smoothstep(0.28, 0.0, sd) * (0.55 + 0.45 * sin(t * 2.5 + sh * 90.0));
  }
  col *= 1.0 - uPtrAmt * smoothstep(0.03, 0.0, pr);
  // stars move along the arms
  vec2 radial = vec2(cos(th), sin(th)), tang = vec2(-sin(th), cos(th));
  vec2 dd = normalize(radial + tang * K);
  vec2 ds = rot(PA) * vec2(dd.x, dd.y * INC);
  oCol = vec4(roll(col), 1.0);
  oDir = vec4(normalize(ds + vec2(1e-4, 0.0)) * 0.5 + 0.5, 0.0, 1.0);
}`;

// One texel per letter cell: stroke colour + which letter, its heading, and the glow behind it.
const CELL_FS = HEAD + `
in vec2 vUv;
layout(location = 0) out vec4 oStroke;
layout(location = 1) out vec4 oDir;
layout(location = 2) out vec4 oBg;
uniform sampler2D uFCol, uFDir;
uniform vec2 uCanvas;
uniform float uCellPx, uGain, uGamma, uGlow;
uniform int uN, uNA, uLook;
uniform float uCov[16];
const vec3 W = vec3(0.2126, 0.7152, 0.0722);
void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec3 c = vec3(0.0);
  vec2 d = vec2(0.0);
  float style = 0.0;
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
    vec2 uv = (cell + (vec2(float(i), float(j)) + 0.5) / 3.0) * uCellPx / uCanvas;
    c += texture(uFCol, uv).rgb;
    vec4 fd = texture(uFDir, uv);
    d += fd.xy * 2.0 - 1.0;
    style += fd.z;
  }
  c /= 9.0;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float L = pow(clamp(lum * uGain, 0.0, 1.0), uGamma);
  // ink on paper: the dark parts of the picture get the dense letters
  bool paper = uLook == 3;
  float Ls = paper ? 0.78 * (1.0 - L) : L;
  // two letter sets: A for most of the scene, B where the field asks for it (sky, lake)
  bool useB = style > 4.5 && uN > uNA;
  int base = useB ? uNA : 0;
  int count = useB ? uN - uNA : uNA;
  int idx = base + int(min(floor(Ls * float(count)), float(count - 1)));
  float cov = uCov[idx];
  if (paper) {
    float mx = max(max(c.r, c.g), c.b);
    vec3 ink = mix(vec3(0.07, 0.065, 0.08), c / max(mx, 1e-3) * 0.62, smoothstep(0.08, 0.55, L));
    oStroke = vec4(ink, float(idx) / 255.0);
    oDir = vec4(normalize(d + vec2(0.0, 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
    oBg = vec4(vec3(0.94, 0.92, 0.86) * (0.94 + 0.06 * L), 1.0);
    return;
  }
  // Solve the colours so the cell still averages back to the picture: letter * cover + glow * rest = picture.
  // The letter may be at most 3.2x the picture (more turns neon); what is left over goes into the glow.
  float glowMax = mix(mix(0.15, 0.9, uGlow), 0.92, smoothstep(0.75, 1.0, L) * 0.6);
  vec3 b = c * glowMax * 0.5;
  vec3 s = vec3(0.0);
  if (cov > 0.002) {
    s = (c - (1.0 - cov) * b) / cov;
    s = min(s, c * 3.2 + 0.015);
    float m = max(max(s.r, s.g), s.b);
    if (m > 1.0) s /= m;
    float sl = dot(s, vec3(0.2126, 0.7152, 0.0722));
    s = mix(vec3(sl), s, 0.88);
    s = mix(s, vec3(1.0, 0.95, 0.84) * max(max(s.r, s.g), s.b), smoothstep(0.8, 1.0, L) * 0.3);
  }
  vec3 b2 = (c - cov * s) / max(1.0 - cov, 1e-3);
  b = clamp(b2, b, c * glowMax);
  if (uLook == 1 || uLook == 2) {
    // one-colour screens: green or amber phosphor
    vec3 tint = uLook == 1 ? vec3(0.3, 1.0, 0.45) : vec3(1.0, 0.66, 0.2);
    float ls = dot(s, W), lb = dot(b, W);
    s = tint * min(1.0, ls * 1.25) + vec3(max(ls - 0.85, 0.0));
    b = tint * lb;
  }
  oStroke = vec4(s, float(idx) / 255.0);
  oDir = vec4(normalize(d + vec2(0.0, 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
  oBg = vec4(b, 1.0);
}`;

// Every pixel: find its cell, turn the cell's letter to the heading, draw it over the glow.
const ASCII_FS = HEAD + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uStroke, uCDir, uBg, uAtlas, uFCol;
uniform vec2 uCanvas;
uniform float uCellPx, uSplit, uDpr, uOffA, uOffB;
uniform int uN, uNA, uChars, uLook;
uniform ivec2 uGrid;
void main() {
  vec2 px = gl_FragCoord.xy;
  if (uSplit > 0.0 && abs(px.x - uSplit) < uDpr) { o = vec4(vec3(0.92), 1.0); return; }
  if (uChars == 0 || px.x < uSplit) { o = vec4(texture(uFCol, px / uCanvas).rgb, 1.0); return; }
  vec2 cf = px / uCellPx;
  ivec2 ci = min(ivec2(cf), uGrid - 1);
  vec4 st = texelFetch(uStroke, ci, 0);
  vec2 d = texelFetch(uCDir, ci, 0).xy * 2.0 - 1.0;
  vec3 bg = texelFetch(uBg, ci, 0).rgb;
  int idx = int(st.a * 255.0 + 0.5);
  // up letters (| ! l) stand along the motion; side letters (- ~ =) lie along it
  float a = atan(d.y, d.x) - (idx < uNA ? uOffA : uOffB);
  float ca = cos(a), sa = sin(a);
  vec2 l = fract(cf) - 0.5;
  vec2 g = vec2(ca * l.x + sa * l.y, -sa * l.x + ca * l.y);
  float m = 0.0;
  if (max(abs(g.x), abs(g.y)) < 0.5) {
    float n = float(uN);
    vec2 auv = vec2((float(idx) + g.x + 0.5) / n, g.y + 0.5);
    vec2 gx = vec2(ca, -sa) / uCellPx; gx.x /= n;
    vec2 gy = vec2(sa, ca) / uCellPx; gy.x /= n;
    m = textureGrad(uAtlas, auv, gx, gy).a;
  }
  vec3 col = mix(bg, st.rgb, m);
  if (uLook == 1 || uLook == 2) col *= 0.9 + 0.1 * step(1.5, mod(px.y, 3.0)); // faint scan lines
  o = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------- GL helpers

function compile(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    const numbered = src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
    console.error(log + '\n' + numbered);
    fail('Shader error:\n' + log);
  }
  return sh;
}
function program(vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail('Link error:\n' + gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}
function use(pr, floats = {}, ints = {}) {
  gl.useProgram(pr.p);
  for (const [k, v] of Object.entries(floats)) {
    const loc = pr.u[k];
    if (loc == null) continue;
    if (typeof v === 'number') gl.uniform1f(loc, v);
    else if (v.length === 2) gl.uniform2fv(loc, v);
    else if (v.length === 3) gl.uniform3fv(loc, v);
    else if (v.length === 4) gl.uniform4fv(loc, v);
    else gl.uniform1fv(loc, v);
  }
  for (const [k, v] of Object.entries(ints)) {
    const loc = pr.u[k];
    if (loc == null) continue;
    if (Array.isArray(v)) gl.uniform2iv(loc, v); else gl.uniform1i(loc, v);
  }
}
function texture(w, h, { half = false, filter = gl.LINEAR } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function framebuffer(texs) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) fail('Framebuffer incomplete: ' + st);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return f;
}
function bind(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
function drop(...things) {
  for (const x of things) {
    if (!x) continue;
    if (x instanceof WebGLTexture) gl.deleteTexture(x); else if (x instanceof WebGLFramebuffer) gl.deleteFramebuffer(x);
  }
}

const P = {
  source: program(FSQ_VS, SOURCE_FS),
  wind: program(FSQ_VS, WIND_FS),
  ground: program(FSQ_VS, GROUND_FS),
  strand: program(STRAND_VS, STRAND_FS),
  fire: program(FSQ_VS, FIRE_FS),
  water: program(FSQ_VS, WATER_FS),
  aurora: program(FSQ_VS, AURORA_FS),
  rain: program(FSQ_VS, RAIN_FS),
  snow: program(FSQ_VS, SNOW_FS),
  smoke: program(FSQ_VS, SMOKE_FS),
  galaxy: program(FSQ_VS, GALAXY_FS),
  cell: program(FSQ_VS, CELL_FS),
  ascii: program(FSQ_VS, ASCII_FS),
};

// ---------------------------------------------------------------- scenes

const SEG = 6;
const SCENES = {
  grass:  { label: 'Grass', kind: 'strands', id: 0, ramp: ".:!|lI", gain: 2.0, gamma: 0.9, len: 0.06, width: 1 / 380, area: 10, windDir: [0.92, 0.38], sun: [0.55, 0.83], strength: 'Wind', sound: 'wind' },
  wheat:  { label: 'Wheat', kind: 'strands', id: 1, ramp: ".:!|lIY", rampB: " .-~=", gain: 1.4, gamma: 0.9, len: 0.11, width: 1 / 300, area: 9, windDir: [1, 0], sun: [0.35, 0.94], horizon: 0.74, strength: 'Wind', sound: 'wind' },
  fire:   { label: 'Fire', kind: 'field', prog: 'fire', ramp: " .'^*!){#@", gain: 1.05, gamma: 0.85, strength: 'Flames', sound: 'fire' },
  water:  { label: 'Water', kind: 'field', prog: 'water', ramp: " .-~=+*", rampB: " .-~=", sideA: true, gain: 1.4, gamma: 0.55, strength: 'Waves', sound: 'sea' },
  aurora: { label: 'Aurora', kind: 'field', prog: 'aurora', ramp: " .:!|lI", rampB: " .-~=", gain: 1.8, gamma: 0.75, strength: 'Motion', sound: 'padHigh' },
  rain:   { label: 'Rain', kind: 'field', prog: 'rain', ramp: " .':|!l", rampB: " .-~=", gain: 2.0, gamma: 0.7, glowK: 0.7, strength: 'Rain', sound: 'rain' },
  snow:   { label: 'Snow', kind: 'field', prog: 'snow', ramp: " .:+*#", rampB: " .-~=", gain: 1.2, gamma: 0.85, glowK: 0.45, strength: 'Wind', sound: 'wind' },
  smoke:  { label: 'Smoke', kind: 'field', prog: 'smoke', ramp: " .,:;!|", gain: 1.6, gamma: 0.75, strength: 'Swirl', sound: 'room' },
  galaxy: { label: 'Galaxy', kind: 'field', prog: 'galaxy', ramp: " .-~=+*#", sideA: true, gain: 1.5, gamma: 0.7, glowK: 0.6, strength: 'Spin', sound: 'padLow' },
  photo:  { label: 'Photo', title: 'Your own photo: drop it on the page', kind: 'strands', id: 2, ramp: ".:!|lI", gain: 1.6, gamma: 0.9, len: 0.045, width: 1 / 420, area: 9, windDir: [0.92, 0.38], sun: [0.55, 0.83], strength: 'Wind', sound: 'wind' },
};
const ORDER = ['grass', 'wheat', 'fire', 'water', 'aurora', 'rain', 'snow', 'smoke', 'galaxy', 'photo'];
const LOOKS = [['color', 'Color'], ['green', 'Green'], ['amber', 'Amber'], ['paper', 'Paper']];
const DEFAULTS = { scene: 'grass', look: 'color', size: 11, wind: 1, speed: 1, glow: 0.6 };

const state = { ...DEFAULTS, chars: true, compare: false, split: 0.5, paused: false, tour: false };

// Quality steps down by itself when the machine cannot keep up: field size, strands, pixel ratio.
const QUALITY = [{ field: 1920, strands: 1, dpr: 2 }, { field: 1440, strands: 1.6, dpr: 1.5 }, { field: 1100, strands: 2.4, dpr: 1 }];
let quality = 0;

// ---------------------------------------------------------------- letters

const atlas = { tex: gl.createTexture(), n: 1, nA: 1, cov: new Float32Array(16) };
function buildAtlas(chars, isSide = () => false) {
  const T = 64, n = Math.min(16, chars.length);
  const cv = document.createElement('canvas');
  cv.width = T * n; cv.height = T;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.fillStyle = '#fff'; cx.strokeStyle = '#fff';
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  cx.font = `bold ${Math.round(T * 0.8)}px Menlo, ui-monospace, SFMono-Regular, Consolas, monospace`;
  cx.lineWidth = T * 0.075; cx.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    if (chars[i] === ' ') continue;
    // side letters (- ~ =) are stretched to the full cell width so they join into lines
    const sx = isSide(chars[i]) ? 1.75 : 1;
    cx.save();
    cx.translate(i * T + T / 2, T / 2 + T * 0.03);
    cx.scale(sx, 1);
    cx.fillText(chars[i], 0, 0);
    cx.strokeText(chars[i], 0, 0);
    cx.restore();
  }
  const data = cx.getImageData(0, 0, cv.width, T).data;
  atlas.cov.fill(0);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) sum += data[(y * cv.width + i * T + x) * 4 + 3];
    atlas.cov[i] = sum / (255 * T * T);
  }
  atlas.n = n;
  gl.bindTexture(gl.TEXTURE_2D, atlas.tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

// ---------------------------------------------------------------- targets

const emptyVAO = gl.createVertexArray();
const strandVAO = gl.createVertexArray();
const rootBuf = gl.createBuffer(), seedBuf = gl.createBuffer(), vBuf = gl.createBuffer();
gl.bindVertexArray(strandVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, rootBuf);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1);
gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
gl.bindBuffer(gl.ARRAY_BUFFER, vBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...Array((SEG + 1) * 2).keys()]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 0);
gl.bindVertexArray(null);

let dpr = 1, cw = 1, ch = 1, fw = 1, fh = 1, aspect = 1, cols = 1, rows = 1, ww = 1, wh = 1;
let fCol, fDir, fFbo, wTex, wFbo, sCol, sDir, sFbo, cStroke, cDir, cBg, cFbo;
let strandCount = 0, needSource = true;
let photo = null, photoCol = null, photoDir = null;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, QUALITY[quality].dpr);
  cw = Math.max(2, Math.round(innerWidth * dpr));
  ch = Math.max(2, Math.round(innerHeight * dpr));
  canvas.width = cw; canvas.height = ch;
  fw = Math.max(2, Math.round(innerWidth)); fh = Math.max(2, Math.round(innerHeight));
  const cap = QUALITY[quality].field / fw;
  if (cap < 1) { fw = Math.round(fw * cap); fh = Math.round(fh * cap); }
  aspect = fw / fh;
  drop(fCol, fDir, fFbo, wTex, wFbo, sCol, sDir, sFbo);
  fCol = texture(fw, fh); fDir = texture(fw, fh); fFbo = framebuffer([fCol, fDir]);
  ww = 256; wh = Math.max(2, Math.round(256 / aspect));
  wTex = texture(ww, wh, { half: HALF }); wFbo = framebuffer([wTex]);
  sCol = texture(fw >> 1, fh >> 1); sDir = texture(fw >> 1, fh >> 1); sFbo = framebuffer([sCol, sDir]);
  makeCells();
  genStrands();
  if (photo) buildPhoto();
  needSource = true;
}
function makeCells() {
  const cell = state.size * dpr;
  cols = Math.ceil(cw / cell); rows = Math.ceil(ch / cell);
  drop(cStroke, cDir, cBg, cFbo);
  cStroke = texture(cols, rows, { filter: gl.NEAREST });
  cDir = texture(cols, rows, { filter: gl.NEAREST });
  cBg = texture(cols, rows, { filter: gl.NEAREST });
  cFbo = framebuffer([cStroke, cDir, cBg]);
}
function genStrands() {
  const sc = SCENES[state.scene];
  if (sc.kind !== 'strands') return;
  const target = Math.round((fw * fh) / (sc.area * QUALITY[quality].strands));
  const ny = Math.max(1, Math.round(Math.sqrt(target / aspect)));
  const nx = Math.max(1, Math.round(target / ny));
  const n = nx * ny;
  const roots = new Float32Array(n * 2), seeds = new Float32Array(n * 4), xs = new Uint32Array(nx);
  const x0 = -0.04, x1 = 1.04, y0 = -0.03, y1 = 1.0;
  let k = 0;
  for (let j = ny - 1; j >= 0; j--) { // far rows first, so nearer strands draw on top
    for (let i = 0; i < nx; i++) xs[i] = i;
    for (let i = nx - 1; i > 0; i--) { const r = (Math.random() * (i + 1)) | 0; const tmp = xs[i]; xs[i] = xs[r]; xs[r] = tmp; }
    for (let ii = 0; ii < nx; ii++) {
      const i = xs[ii];
      roots[k * 2] = x0 + ((x1 - x0) * (i + Math.random())) / nx;
      roots[k * 2 + 1] = y0 + ((y1 - y0) * (j + Math.random())) / ny;
      for (let c = 0; c < 4; c++) seeds[k * 4 + c] = Math.random();
      k++;
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, rootBuf); gl.bufferData(gl.ARRAY_BUFFER, roots, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  strandCount = n;
}

// ---------------------------------------------------------------- your photo

function boxBlur(a, w, h, r) {
  const tmp = new Float32Array(w * h), norm = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += a[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * norm;
      acc += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      a[y * w + x] = acc * norm;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}
function buildPhoto() {
  const W = fw, H = fh;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const cx = cv.getContext('2d');
  const ir = photo.width / photo.height, cr = W / H;
  let sw, sh, sx, sy;
  if (ir > cr) { sh = photo.height; sw = sh * cr; sx = (photo.width - sw) / 2; sy = 0; }
  else { sw = photo.width; sh = sw / cr; sx = 0; sy = (photo.height - sh) / 2; }
  cx.drawImage(photo, sx, sy, sw, sh, 0, 0, W, H);
  drop(photoCol, photoDir);
  photoCol = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, photoCol);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // Which way the texture runs: structure tensor on a small copy.
  const aw = 360, ah = Math.max(4, Math.round(aw / cr));
  const ac = document.createElement('canvas');
  ac.width = aw; ac.height = ah;
  const ax = ac.getContext('2d', { willReadFrequently: true });
  ax.drawImage(cv, 0, 0, aw, ah);
  const px = ax.getImageData(0, 0, aw, ah).data;
  const N = aw * ah;
  const lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
  const at = (x, y) => lum[Math.min(ah - 1, Math.max(0, y)) * aw + Math.min(aw - 1, Math.max(0, x))];
  const jxx = new Float32Array(N), jxy = new Float32Array(N), jyy = new Float32Array(N);
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
    const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
    const gyDown = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
    const gy = -gyDown; // GL counts y upward
    const i = y * aw + x;
    jxx[i] = gx * gx; jxy[i] = gx * gy; jyy[i] = gy * gy;
  }
  for (const a of [jxx, jxy, jyy]) { boxBlur(a, aw, ah, 4); boxBlur(a, aw, ah, 4); }
  const out = new Uint8Array(N * 4);
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
    const i = y * aw + x;
    const a = jxx[i], b = jxy[i], c = jyy[i];
    const th = 0.5 * Math.atan2(2 * b, a - c) + Math.PI / 2;
    let dx = Math.cos(th), dy = Math.sin(th);
    if (dy < -0.05 || (Math.abs(dy) <= 0.05 && dx < 0)) { dx = -dx; dy = -dy; }
    const coh = Math.sqrt((a - c) * (a - c) + 4 * b * b) / (a + c + 1e-6);
    const k = Math.min(1, Math.max(0, (coh - 0.05) / 0.35));
    let vx = dx * k, vy = dy * k + (1 - k);
    const len = Math.hypot(vx, vy) || 1;
    vx /= len; vy /= len;
    const o = ((ah - 1 - y) * aw + x) * 4;
    out[o] = (vx * 0.5 + 0.5) * 255;
    out[o + 1] = (vy * 0.5 + 0.5) * 255;
    out[o + 2] = Math.min(1, 0.7 + 0.6 * coh) * 0.5 * 255;
    out[o + 3] = 255;
  }
  photoDir = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, photoDir);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, aw, ah, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
async function loadPhoto(file) {
  if (!file || !file.type.startsWith('image/')) return;
  try {
    photo = await createImageBitmap(file);
  } catch (e) {
    alert('That file could not be read as a picture.');
    return;
  }
  buildPhoto();
  setScene('photo');
  track('living_photo');
}

// ---------------------------------------------------------------- render

const ptr = { x: 0.5, y: 0.5, vx: 1, vy: 0, amt: 0, t: 0 };
let time = 0;
// Lightning in the rain: when the next one strikes, where, and how its flash flickers.
const storm = { next: 2.5, t0: -10, x: 0, seed: 0 };
function flashAt(tt) {
  if (tt < 0 || tt > 1.4) return 0;
  const first = Math.exp(-tt * 7) * (0.55 + 0.45 * Math.sin(tt * 55) ** 2);
  const second = tt > 0.22 ? 0.85 * Math.exp(-(tt - 0.22) * 9) : 0;
  return Math.min(1.2, first + second);
}
const lookIndex = () => LOOKS.findIndex((l) => l[0] === state.look);

function render() {
  const sc = SCENES[state.scene];
  const wd = Math.hypot(...(sc.windDir || [1, 0]));
  const common = {
    uTime: time, uAspect: aspect, uWind: state.wind, uRes: [fw, fh],
    uPtr: [ptr.x, ptr.y, ptr.vx, ptr.vy], uPtrAmt: ptr.amt,
  };
  gl.disable(gl.BLEND);
  gl.bindVertexArray(emptyVAO);

  if (sc.kind === 'strands') {
    const srcCol = sc.id === 2 ? photoCol : sCol;
    const srcDir = sc.id === 2 ? photoDir : sDir;
    const hor = sc.horizon || 1;
    if (needSource && sc.id !== 2) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sFbo);
      gl.viewport(0, 0, fw >> 1, fh >> 1);
      use(P.source, { uAspect: aspect, uHorizon: hor }, { uScene: sc.id });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      needSource = false;
    }
    const windDir = [sc.windDir[0] / wd, sc.windDir[1] / wd];
    gl.bindFramebuffer(gl.FRAMEBUFFER, wFbo);
    gl.viewport(0, 0, ww, wh);
    use(P.wind, { ...common, uWindDir: windDir });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fFbo);
    gl.viewport(0, 0, fw, fh);
    bind(0, srcCol); bind(1, srcDir);
    use(P.ground, { ...common, uHorizon: hor }, { uScene: sc.id, uSrcCol: 0, uSrcDir: 1 });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    bind(0, srcCol); bind(1, srcDir); bind(2, wTex);
    use(P.strand, {
      ...common, uWindDir: windDir, uSun: sc.sun, uHorizon: hor,
      uRootTop: sc.horizon || 1, uLen: sc.len * fh, uWidth: Math.max(1.2, fh * sc.width),
    }, { uScene: sc.id, uSrcCol: 0, uSrcDir: 1, uWindTex: 2 });
    gl.bindVertexArray(strandVAO);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEG + 1) * 2, strandCount);
    gl.bindVertexArray(emptyVAO);
  } else {
    let extra = {};
    if (sc.prog === 'rain') {
      if (time < storm.t0 || time > storm.next + 30) storm.next = time + 2; // the clock jumped
      if (time >= storm.next) {
        storm.t0 = time;
        storm.x = (Math.random() - 0.5) * aspect * 0.8;
        storm.seed = Math.random() * 100;
        storm.next = time + 6 + Math.random() * 10;
        thunder();
      }
      extra = { uFlash: flashAt(time - storm.t0), uBolt: [storm.x, storm.seed] };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fFbo);
    gl.viewport(0, 0, fw, fh);
    use(P[sc.prog], { ...common, ...extra });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const cellPx = state.size * dpr;
  gl.bindFramebuffer(gl.FRAMEBUFFER, cFbo);
  gl.viewport(0, 0, cols, rows);
  bind(0, fCol); bind(1, fDir);
  use(P.cell, {
    uCanvas: [cw, ch], uCellPx: cellPx, uGain: sc.gain, uGamma: sc.gamma, uGlow: state.glow * (sc.glowK || 1), uCov: atlas.cov,
  }, { uFCol: 0, uFDir: 1, uN: atlas.n, uNA: Math.min(atlas.nA, atlas.n), uLook: lookIndex() });
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, cw, ch);
  bind(0, cStroke); bind(1, cDir); bind(2, cBg); bind(3, atlas.tex); bind(4, fCol);
  use(P.ascii, {
    uCanvas: [cw, ch], uCellPx: cellPx, uDpr: dpr,
    uSplit: state.chars && state.compare ? state.split * cw : 0,
    uOffA: sc.sideA ? 0 : Math.PI / 2, uOffB: 0,
  }, {
    uStroke: 0, uCDir: 1, uBg: 2, uAtlas: 3, uFCol: 4, uN: atlas.n, uNA: Math.min(atlas.nA, atlas.n),
    uChars: state.chars ? 1 : 0, uGrid: [cols, rows], uLook: lookIndex(),
  });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

let last = performance.now(), frames = 0, fpsT = last, tourT = 0;
const perf = { t: 0, n: 0, start: last };
function frame(now) {
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw);
  last = now;
  if (!state.paused) time += dt * state.speed;
  ptr.amt *= Math.exp(-dt * 1.2);
  render();
  soundTick(dt);
  if (state.tour && !state.paused && (tourT += dt) > 14) { tourT = 0; nextScene(); }
  // Too slow on a visible page: step the quality down (throttled background tabs are left out).
  if (raw < 0.25 && !document.hidden && now - perf.start > 3000) {
    perf.t += raw; perf.n++;
    if (perf.n >= 90) {
      if (perf.n / perf.t < 26 && quality < QUALITY.length - 1) { quality++; resize(); perf.start = now; }
      perf.t = 0; perf.n = 0;
    }
  }
  frames++;
  if (now - fpsT > 500) {
    $('#fps').textContent = `${Math.round((frames * 1000) / (now - fpsT))} fps${quality ? ', lighter' : ''}`;
    frames = 0; fpsT = now;
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- sound

// Quiet sound for each scene, made in the browser. Off until asked for, and it starts only after a
// click or a key press, as browsers require. Silent while the tab is hidden.
const sound = { ctx: null, master: null, pink: null, white: null, on: false, bed: null, bedName: '', lastCue: 0 };
try { sound.on = localStorage.getItem('living-sound') === 'on'; } catch (e) { /* storage blocked */ }
function audioReady() {
  if (sound.ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  const ctx = (sound.ctx = new AC());
  sound.master = ctx.createGain();
  sound.master.gain.value = 0;
  sound.master.connect(ctx.destination);
  const len = ctx.sampleRate * 3;
  sound.pink = ctx.createBuffer(1, len, ctx.sampleRate);
  sound.white = ctx.createBuffer(1, len, ctx.sampleRate);
  const p = sound.pink.getChannelData(0), w = sound.white.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const r = Math.random() * 2 - 1;
    w[i] = r;
    b0 = 0.99765 * b0 + r * 0.099046; b1 = 0.963 * b1 + r * 0.2965164; b2 = 0.57 * b2 + r * 1.0526913;
    p[i] = (b0 + b1 + b2 + r * 0.1848) * 0.18;
  }
  return true;
}
const A = {
  noise(white) {
    const s = sound.ctx.createBufferSource();
    s.buffer = white ? sound.white : sound.pink;
    s.loop = true;
    s.start(0, Math.random() * 2);
    return s;
  },
  filter(type, f, q = 0.7) { const n = sound.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; },
  gain(v) { const g = sound.ctx.createGain(); g.gain.value = v; return g; },
  to(param, v, k = 0.15) { param.setTargetAtTime(v, sound.ctx.currentTime, k); },
};
function pad(bus, freqs) {
  const lp = A.filter('lowpass', 800, 0.4), g = A.gain(0);
  lp.connect(g).connect(bus);
  const srcs = freqs.map((f, i) => {
    const o = sound.ctx.createOscillator();
    o.type = i % 2 ? 'triangle' : 'sine';
    o.frequency.value = f;
    o.detune.value = (Math.random() - 0.5) * 12;
    o.connect(A.gain(0.25 / (1 + i * 0.4))).connect(lp);
    o.start();
    return o;
  });
  const n = A.noise(), nl = A.filter('lowpass', 300);
  n.connect(nl).connect(A.gain(0.05)).connect(bus);
  srcs.push(n);
  return { srcs, tick(t) {
    A.to(g.gain, 0.1 + 0.04 * Math.sin(t * 0.21) + 0.03 * state.wind, 0.5);
    A.to(lp.frequency, 450 + 350 * (0.5 + 0.5 * Math.sin(t * 0.13)) + 900 * ptr.amt, 0.3);
  } };
}
const BEDS = {
  wind(bus) {
    const n1 = A.noise(), bp = A.filter('bandpass', 500, 0.8), g1 = A.gain(0);
    const n2 = A.noise(true), hp = A.filter('highpass', 4500), g2 = A.gain(0);
    n1.connect(bp).connect(g1).connect(bus);
    n2.connect(hp).connect(g2).connect(bus);
    return { srcs: [n1, n2], tick(t) {
      const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
      const k = Math.min(1.6, state.wind * (0.3 + 0.7 * gust) + ptr.amt * 0.7);
      A.to(g1.gain, 0.06 + 0.3 * k); A.to(bp.frequency, 280 + 620 * k); A.to(g2.gain, 0.004 + 0.025 * k);
    } };
  },
  fire(bus) {
    const n1 = A.noise(), lp = A.filter('lowpass', 380), g1 = A.gain(0.3);
    n1.connect(lp).connect(g1).connect(bus);
    const srcs = [n1];
    return { srcs, tick(t, dt) {
      A.to(g1.gain, 0.2 + 0.12 * state.wind + 0.06 * Math.sin(t * 2.3) * Math.sin(t * 0.7));
      // crackles: short bright clicks at random moments
      if (Math.random() < dt * (3 + 6 * state.wind)) {
        const at = sound.ctx.currentTime + Math.random() * 0.03;
        const s = A.noise(true), bp = A.filter('bandpass', 1800 + Math.random() * 3500, 1.2), g = A.gain(0);
        s.connect(bp).connect(g).connect(bus);
        const len = 0.01 + Math.random() * 0.04;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.15 + Math.random() * 0.35, at + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        s.stop(at + len + 0.02);
      }
    } };
  },
  sea(bus) {
    const n1 = A.noise(), lp = A.filter('lowpass', 600, 0.5), g1 = A.gain(0);
    const n2 = A.noise(true), hp = A.filter('highpass', 2500), g2 = A.gain(0);
    n1.connect(lp).connect(g1).connect(bus);
    n2.connect(hp).connect(g2).connect(bus);
    return { srcs: [n1, n2], tick(t) {
      const swell = (0.5 + 0.5 * Math.sin(t * 0.85)) ** 2;
      A.to(g1.gain, (0.08 + 0.3 * swell) * (0.5 + 0.5 * state.wind)); A.to(lp.frequency, 350 + 1100 * swell);
      A.to(g2.gain, 0.01 + 0.04 * swell * state.wind);
    } };
  },
  rain(bus) {
    const n1 = A.noise(true), bp = A.filter('bandpass', 2600, 0.4), g1 = A.gain(0);
    const n2 = A.noise(), lp = A.filter('lowpass', 700), g2 = A.gain(0);
    n1.connect(bp).connect(g1).connect(bus);
    n2.connect(lp).connect(g2).connect(bus);
    return { srcs: [n1, n2], tick() { A.to(g1.gain, 0.04 + 0.08 * state.wind); A.to(g2.gain, 0.06 + 0.06 * state.wind); } };
  },
  room(bus) {
    const n1 = A.noise(), lp = A.filter('lowpass', 260), g1 = A.gain(0.12);
    n1.connect(lp).connect(g1).connect(bus);
    return { srcs: [n1], tick(t) { A.to(g1.gain, 0.08 + 0.05 * Math.sin(t * 0.2) + 0.15 * ptr.amt); } };
  },
  padHigh(bus) { return pad(bus, [110, 164.81, 220, 277.18]); },
  padLow(bus) { return pad(bus, [55, 82.41, 130.81, 164.81]); },
};
function startBed() {
  if (!sound.ctx || !sound.on) return;
  const name = SCENES[state.scene].sound;
  if (sound.bed && sound.bedName === name) return;
  stopBed();
  const bus = A.gain(0);
  bus.connect(sound.master);
  A.to(bus.gain, 1, 0.4);
  sound.bed = { ...BEDS[name](bus), bus };
  sound.bedName = name;
}
function stopBed() {
  const b = sound.bed;
  if (!b) return;
  A.to(b.bus.gain, 0, 0.15);
  setTimeout(() => {
    for (const s of b.srcs) { try { s.stop(); } catch (e) { /* already stopped */ } }
    b.bus.disconnect();
  }, 900);
  sound.bed = null;
  sound.bedName = '';
}
function soundTick(dt) { if (sound.bed && sound.ctx.state === 'running') sound.bed.tick(time, dt); }
function thunder() {
  if (!sound.bed || sound.bedName !== 'rain') return;
  const at = sound.ctx.currentTime + 0.4 + Math.random() * 1.6;
  const s = A.noise(), lp = A.filter('lowpass', 140 + Math.random() * 80, 0.6), g = A.gain(0);
  s.connect(lp).connect(g).connect(sound.bed.bus);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(0.9, at + 0.12);
  g.gain.setTargetAtTime(0.35, at + 0.3, 0.4);
  g.gain.setTargetAtTime(0, at + 1.2, 1.1);
  s.stop(at + 6);
}
function cue() {
  if (!sound.ctx || !sound.on || sound.ctx.state !== 'running') return;
  const now = performance.now();
  if (now - sound.lastCue < 60) return;
  sound.lastCue = now;
  const at = sound.ctx.currentTime, o = sound.ctx.createOscillator(), g = A.gain(0);
  o.frequency.value = 1320;
  o.connect(g).connect(sound.master);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(0.05, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  o.start(at);
  o.stop(at + 0.06);
}
function setSound(on) {
  sound.on = on;
  try { localStorage.setItem('living-sound', on ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
  if (on) {
    if (!audioReady()) { sound.on = false; syncButtons(); alert('This browser cannot play sound here.'); return; }
    sound.ctx.resume();
    A.to(sound.master.gain, 0.55, 0.2);
    startBed();
  } else if (sound.ctx) {
    A.to(sound.master.gain, 0, 0.1);
    stopBed();
  }
  syncButtons();
}
document.addEventListener('visibilitychange', () => {
  if (!sound.ctx) return;
  if (document.hidden) sound.ctx.suspend(); else if (sound.on) sound.ctx.resume();
});
// a saved "sound on" waits for the first click or key
const wake = () => { if (sound.on && !sound.ctx) setSound(true); };
addEventListener('pointerdown', wake, { once: true, capture: true });
addEventListener('keydown', wake, { once: true, capture: true });

// ---------------------------------------------------------------- usage counts

// Counted only on the live site: same-origin /api/track, which nginx passes on to Pulse.
const LIVE = location.hostname.endsWith('urbanodx.com');
function track(metric, meta = {}) {
  if (!LIVE) return;
  try {
    const body = JSON.stringify({ component: 'textures', metric, value: 1, ts: new Date().toISOString(), meta: { ...meta, path: location.pathname } });
    const blob = new Blob([body], { type: 'application/json' });
    if (!(navigator.sendBeacon && navigator.sendBeacon('/api/track', blob))) {
      fetch('/api/track', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
    }
  } catch (e) { /* counting never breaks the page */ }
}

// ---------------------------------------------------------------- UI

const params = new URLSearchParams(location.search);
const uiOff = params.get('ui') === '0';
const coarse = matchMedia('(pointer: coarse)').matches;

let urlTimer = 0;
function writeURL() {
  const u = new URL(location.href);
  const put = (k, v, d) => { if (v === d) u.searchParams.delete(k); else u.searchParams.set(k, String(v)); };
  put('scene', state.scene === 'photo' ? DEFAULTS.scene : state.scene, DEFAULTS.scene);
  put('look', state.look, DEFAULTS.look);
  put('size', state.size, DEFAULTS.size);
  put('force', state.wind, DEFAULTS.wind);
  put('speed', state.speed, DEFAULTS.speed);
  put('glow', state.glow, DEFAULTS.glow);
  u.searchParams.delete('t');
  history.replaceState(null, '', u);
}
function syncURL(now = false) { clearTimeout(urlTimer); if (now) writeURL(); else urlTimer = setTimeout(writeURL, 250); }

function setScene(name) {
  if (name === 'photo' && !photo) { $('#file').click(); return; }
  state.scene = name;
  const sc = SCENES[name];
  buildAtlas(sc.ramp + (sc.rampB || ''), (c) => '-~=_'.includes(c));
  atlas.nA = sc.ramp.length;
  genStrands();
  needSource = true;
  $('#strengthLabel').textContent = sc.strength;
  for (const b of document.querySelectorAll('#scenes button')) b.setAttribute('aria-pressed', String(b.dataset.scene === name));
  startBed();
  syncURL();
}
function nextScene() {
  const tour = ORDER.filter((n) => n !== 'photo');
  setScene(tour[(tour.indexOf(state.scene) + 1) % tour.length]);
}
for (const [i, name] of ORDER.entries()) {
  const b = document.createElement('button');
  b.textContent = SCENES[name].label;
  b.dataset.scene = name;
  b.title = `${SCENES[name].title || SCENES[name].label}. Key: ${(i + 1) % 10}`;
  b.setAttribute('aria-pressed', 'false');
  b.addEventListener('click', () => { cue(); setScene(name); });
  $('#scenes').append(b);
}
function setLook(name) {
  state.look = name;
  for (const b of document.querySelectorAll('#looks button')) b.setAttribute('aria-pressed', String(b.dataset.look === name));
  syncURL();
}
for (const [name, label] of LOOKS) {
  const b = document.createElement('button');
  b.textContent = label;
  b.dataset.look = name;
  b.title = 'Key: L';
  b.addEventListener('click', () => { cue(); setLook(name); });
  $('#looks').append(b);
}
$('#file').addEventListener('change', (e) => loadPhoto(e.target.files[0]));

// sliders start from the link when it has them
for (const [id, k, lo, hi] of [['size', 'size', 4, 28], ['wind', 'force', 0, 2], ['speed', 'speed', 0.1, 2.5], ['glow', 'glow', 0, 1]]) {
  const v = parseFloat(params.get(k));
  if (Number.isFinite(v)) $('#' + id).value = String(Math.min(hi, Math.max(lo, v)));
}
function slider(id, key, fmt, after) {
  const el = $('#' + id), out = $('#' + id + 'Out');
  const sync = () => { state[key] = parseFloat(el.value); out.textContent = fmt(state[key]); if (after) after(); syncURL(); };
  el.addEventListener('input', sync);
  sync();
}
slider('size', 'size', (v) => `${v}px`, () => cStroke && makeCells());
slider('wind', 'wind', (v) => v.toFixed(2));
slider('speed', 'speed', (v) => `${v.toFixed(1)}x`);
slider('glow', 'glow', (v) => v.toFixed(2));

function syncButtons() {
  const press = (id, on) => $('#' + id).setAttribute('aria-pressed', String(on));
  press('chars', state.chars); $('#chars').textContent = state.chars ? 'Letters on' : 'Letters off';
  press('compare', state.compare);
  press('pause', state.paused);
  press('tour', state.tour);
  press('sound', sound.on); $('#sound').textContent = sound.on ? 'Sound on' : 'Sound off';
  syncLabels();
}
const flips = {
  chars() { state.chars = !state.chars; },
  compare() { state.compare = !state.compare; },
  pause() { state.paused = !state.paused; },
  tour() { state.tour = !state.tour; tourT = 0; if (state.tour) track('living_tour'); },
  sound() { setSound(!sound.on); if (sound.on) track('living_sound'); },
};
function act(name) { cue(); flips[name](); syncButtons(); }
for (const name of Object.keys(flips)) $('#' + name).addEventListener('click', () => act(name));
function syncLabels() {
  const on = state.chars && state.compare;
  $('#labels').classList.toggle('on', on);
  if (!on) return;
  const x = state.split * innerWidth;
  $('#lblL').style.left = `${Math.max(8, x - 80)}px`;
  $('#lblR').style.left = `${x + 10}px`;
}

function setPanel(show) {
  $('#panel').classList.toggle('hidden', !show);
  $('#show').hidden = show || uiOff;
}
const togglePanel = () => setPanel($('#panel').classList.contains('hidden'));
$('#hide').addEventListener('click', () => { cue(); setPanel(false); });
$('#show').addEventListener('click', () => { setPanel(true); cue(); });

const root = document.documentElement;
const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
function fullScreen() {
  if (!canFull) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
}
$('#full').hidden = !canFull;
$('#full').addEventListener('click', () => { cue(); fullScreen(); });

$('#link').addEventListener('click', async () => {
  cue();
  syncURL(true);
  const b = $('#link'), url = location.href;
  track('living_share', { scene: state.scene, look: state.look });
  if (coarse && navigator.share) {
    try { await navigator.share({ title: 'Living ASCII', url }); } catch (e) { /* closed */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } catch (e) { prompt('Copy this link:', url); }
  setTimeout(() => { b.textContent = 'Copy link'; }, 1600);
});
$('#shot').addEventListener('click', () => {
  cue();
  render();
  canvas.toBlob((blob) => download(blob, `living-ascii-${state.scene}.png`), 'image/png');
  track('living_save', { scene: state.scene, look: state.look });
});
$('#rec').addEventListener('click', () => {
  const b = $('#rec');
  if (b.disabled) return;
  cue();
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    .find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) { alert('This browser cannot record the canvas.'); return; }
  const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 16e6 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    download(new Blob(chunks, { type: mime }), `living-ascii-${state.scene}.${mime.startsWith('video/mp4') ? 'mp4' : 'webm'}`);
    b.disabled = false; b.textContent = 'Record 6 s';
  };
  b.disabled = true; b.textContent = 'Recording...';
  rec.start();
  setTimeout(() => rec.stop(), 6000);
  track('living_record', { scene: state.scene, look: state.look });
});
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

let dragging = false;
canvas.addEventListener('pointerdown', (e) => {
  ptr.x = e.clientX / innerWidth; ptr.y = 1 - e.clientY / innerHeight; ptr.t = performance.now();
  if (state.chars && state.compare && Math.abs(e.clientX - state.split * innerWidth) < 24) {
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
  }
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('pointermove', (e) => {
  if (dragging) { state.split = Math.min(0.98, Math.max(0.02, e.clientX / innerWidth)); syncLabels(); }
  const now = performance.now();
  const x = e.clientX / innerWidth, y = 1 - e.clientY / innerHeight;
  const dt = Math.max(8, now - (ptr.t || now - 16)) / 1000;
  const ivx = (x - ptr.x) / dt, ivy = (y - ptr.y) / dt;
  const sp = Math.hypot(ivx * aspect, ivy);
  if (sp > 0.05) { ptr.vx = ivx; ptr.vy = ivy; }
  ptr.amt = Math.max(ptr.amt, Math.min(1, sp / 1.2));
  ptr.x = x; ptr.y = y; ptr.t = now;
});

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
  const k = e.key.toLowerCase();
  if (e.target instanceof HTMLButtonElement && (k === ' ' || k === 'enter')) return;
  if (/^[0-9]$/.test(k)) { cue(); setScene(ORDER[(parseInt(k, 10) + 9) % 10]); }
  else if (k === 'm') act('chars');
  else if (k === 'c') act('compare');
  else if (k === 't') act('tour');
  else if (k === 's') act('sound');
  else if (k === 'l') { cue(); setLook(LOOKS[(lookIndex() + 1) % LOOKS.length][0]); }
  else if (k === 'f') fullScreen();
  else if (k === 'h') togglePanel();
  else if (k === ' ') { e.preventDefault(); act('pause'); }
});

addEventListener('dragover', (e) => { e.preventDefault(); $('#drop').classList.add('on'); });
addEventListener('dragleave', (e) => { if (e.relatedTarget === null) $('#drop').classList.remove('on'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  $('#drop').classList.remove('on');
  loadPhoto(e.dataTransfer.files[0]);
});

let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120); });

// ---------------------------------------------------------------- go

const start = ORDER.includes(params.get('scene')) && params.get('scene') !== 'photo' ? params.get('scene') : DEFAULTS.scene;
state.scene = start;
if (LOOKS.some((l) => l[0] === params.get('look'))) state.look = params.get('look');
resize();
setScene(start);
setLook(state.look);
if (params.get('t')) time = parseFloat(params.get('t')) || 0;
if (uiOff || coarse || innerWidth < 700) setPanel(false);
$('#tip').textContent = coarse ? 'Drag across the scene to push it' : 'Move the mouse to push the scene';
$('#tip').hidden = uiOff;
if (coarse) $('#hint').textContent = 'Drag across the scene to push it. Pick Photo to bring your own picture to life.';
setTimeout(() => $('#tip').classList.add('gone'), 4500);
syncButtons();
track('living_view', { scene: start, look: state.look });
requestAnimationFrame(frame);
window.__living = { state, setScene, setLook, render, storm, sound, get quality() { return quality; }, get time() { return time; }, set time(v) { time = v; } };
