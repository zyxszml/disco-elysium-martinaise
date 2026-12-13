// Native WebGL2 (#version 300 es) shader suite ported faithfully from Revachol_v3.

export const QUAD_VERT = `#version 300 es
precision highp float;
out vec2 st;
void main() {
    vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
    st = 0.5 * p + 0.5;
    gl_Position = vec4(p, 0.0, 1.0);
}`;

export function makeDensityFrag(packedField) {
    return `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 st;
uniform sampler3D cells;
uniform float sliceZ;
out vec4 outField;
float n(vec3 p) { return textureLod(cells, p / 128.0, 0.0).r - 0.5; }
float lobe(vec3 p, vec3 q, vec3 r) {
    vec3 a = (p - q) / r;
    a.x += 0.17 * a.y;
    return (1.0 - length(a)) * min(r.x, min(r.y, r.z));
}
void main() {
    vec3 f = vec3(st.x, st.y, sliceZ);
    vec3 p = f * vec3(1600.0, 560.0, 800.0) + vec3(-800.0, -52.0, 260.0);
    vec3 v = p * 0.023;
    float crimp = 13.0 * n(v) + 6.0 * n(v * 2.16) + 2.4 * n(v * 4.4);
    vec3 q = p + vec3(n(v * 0.64 + 1.0), n(v * 0.55 + 21.0), n(v * 0.48)) * 25.0;
    float a = lobe(q, vec3(274.0, 231.0, 807.0), vec3(52.0, 67.0, 59.0));
    a = max(a, lobe(q, vec3(235.0, 172.0, 796.0), vec3(66.0, 96.0, 65.0)));
    a = max(a, lobe(q, vec3(465.0, 163.0, 856.0), vec3(77.0, 113.0, 82.0)));
    a = max(a, lobe(q, vec3(509.0, 149.0, 810.0), vec3(45.0, 76.0, 52.0)));
    a = max(a, lobe(q, vec3(342.0, 161.0, 731.0), vec3(83.0, 71.0, 72.0)));
    a = max(a, lobe(q, vec3(201.0, 132.0, 682.0), vec3(67.0, 72.0, 62.0)));
    a = max(a, lobe(q, vec3(111.0, 123.0, 740.0), vec3(48.0, 78.0, 54.0)));
    a = max(a, lobe(q, vec3(81.0, 99.0, 674.0), vec3(42.0, 62.0, 47.0)));
    a = max(a, lobe(q, vec3(-19.0, 98.0, 728.0), vec3(77.0, 67.0, 52.0)));
    a = max(a, lobe(q, vec3(-25.0, 76.0, 643.0), vec3(65.0, 67.0, 53.0)));
    a = max(a, lobe(q, vec3(-5.0, 42.0, 562.0), vec3(58.0, 52.0, 46.0)));
    a = max(a, lobe(q, vec3(-74.0, 46.0, 548.0), vec3(62.0, 46.0, 55.0)));
    a = max(a, lobe(q, vec3(-168.0, 19.0, 699.0), vec3(125.0, 69.0, 78.0)));
    a = max(a, lobe(q, vec3(-322.0, 14.0, 705.0), vec3(142.0, 51.0, 94.0)));
    a = max(a, lobe(q, vec3(102.0, 32.0, 546.0), vec3(38.0, 94.0, 51.0)));
    a = max(a, lobe(q, vec3(171.0, 41.0, 576.0), vec3(49.0, 92.0, 56.0)));
    a = max(a, lobe(q, vec3(227.0, 78.0, 611.0), vec3(68.0, 65.0, 55.0)));
    a = max(a, lobe(q, vec3(321.0, 55.0, 637.0), vec3(81.0, 103.0, 59.0)));
    a = max(a, lobe(q, vec3(442.0, 53.0, 670.0), vec3(106.0, 78.0, 67.0)));
    a = max(a, lobe(q, vec3(136.0, 3.0, 456.0), vec3(51.0, 65.0, 37.0)));
    a = max(a, lobe(q, vec3(50.0, 11.0, 515.0), vec3(65.0, 59.0, 46.0)));
    a = max(a, lobe(q, vec3(5.0, -12.0, 460.0), vec3(188.0, 57.0, 44.0)));
    float x = p.x / p.z;
    float ceiling = 0.201 + 0.343 * pow(abs(x + 0.303), 1.45) + 0.073 * smoothstep(-0.21, 0.17, x);
    ceiling += 0.026 * sin(x * 15.0 + 1.0) + 0.032 * n(vec3(x * 16.0, 1.0, 1.0)) + 0.027 * n(vec3(x * 44.0, 2.0, 2.0));
    ceiling -= 0.22 * smoothstep(0.66, 1.35, x);
    ceiling -= 0.46 * smoothstep(0.59, 1.16, -x);
    float bank = min(p.y - ceiling * p.z + crimp * 1.35 + 23.0 * n(v * 0.46), 86.0 - abs(p.z - 455.0) + n(v * 0.4) * 29.0);
    vec2 val = vec2(a + crimp * 0.88, bank);
    ${packedField
        ? 'outField = vec4(clamp(val / 128.0 + 0.5, 0.0, 1.0), 0.0, 1.0);'
        : 'outField = vec4(val, 0.0, 1.0);'}
}`;
}

export function makeScatterFrag(packedField) {
    return `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 st;
uniform sampler3D cloudField;
uniform vec3 volSize;
uniform float sliceZ;
out vec4 outVolume;
const vec3 WORLD_DIMS = vec3(1600.0, 560.0, 800.0);
float D(vec3 p) {
    float v = textureLod(cloudField, p, 0.0).r;
    return ${packedField ? '(v - 0.5) * 128.0' : 'v'};
}
void main() {
    vec3 f = vec3(st.x, st.y, sliceZ);
    vec3 h = 1.0 / volSize;
    vec3 p = f * WORLD_DIMS + vec3(-800.0, -52.0, 260.0);
    vec4 shade = vec4(0.0);
    if (abs(D(f)) < 26.0) {
        vec3 g = vec3(
            D(f - vec3(h.x, 0.0, 0.0)) - D(f + vec3(h.x, 0.0, 0.0)),
            D(f - vec3(0.0, h.y, 0.0)) - D(f + vec3(0.0, h.y, 0.0)),
            D(f - vec3(0.0, 0.0, h.z)) - D(f + vec3(0.0, 0.0, h.z))
        );
        vec3 N = normalize(g + 1e-6);
        vec3 L = normalize(vec3(0.4, 0.81, 0.34));
        vec2 occ = vec2(0.0);
        for (int i = 0; i < 14; i++) {
            float u = float(i) + 1.0;
            float reach = 2.8 * u + 0.85 * u * u;
            occ.x += smoothstep(-2.0, 9.0, D(f + (N * 4.0 + L * reach) / WORLD_DIMS));
            occ.y += smoothstep(-3.0, 7.0, D(f + (N + vec3(-0.25, 0.32, -0.17)) * reach / WORLD_DIMS));
        }
        float vis = exp(-occ.x * 0.23);
        float light = 0.5 + 0.5 * dot(N, L);
        float grazing = 1.0 - abs(dot(N, normalize(p)));
        float edge = smoothstep(0.45, 0.91, grazing) * smoothstep(0.31, 0.84, light) * (0.37 + 0.63 * vis);
        shade = vec4(light, vis, exp(-occ.y * 0.21), edge);
    }
    outVolume = shade;
}`;
}

export function makeSceneVert(define = '') {
    return `#version 300 es
${define ? `#define ${define}` : ''}
precision highp float;
uniform vec3 eye, posMin, posScale;
uniform vec2 uvMin, uvScale;
uniform float yaw, horizon, flip, shift, aspect, focal;
uniform vec4 rotation[10];
uniform vec3 offset[10];
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec3 aTint;
layout(location = 3) in vec2 aMatMove;
out vec3 p, albedo;
out vec2 tex;
flat out float m;
void main() {
    vec3 pos = posMin + aPos * posScale;
    int i = int(aMatMove.y + 0.5);
    vec4 r = rotation[i];
    p = pos + 2.0 * cross(r.xyz, cross(r.xyz, pos) + r.w * pos) + offset[i];
    albedo = aTint;
    tex = uvMin + aUv * uvScale;
    m = aMatMove.x;
#ifdef CONTACT
    gl_Position = vec4(p.x / 96.0, (p.z - 64.0) / 64.0, p.y * 1.35, 1.0);
#elif defined(SHADOW)
    gl_Position = vec4((p.x - 0.137 * p.z) / 96.0, (p.y - 0.208 * p.z + 8.0) / 40.0, 1.0 - p.z / 180.0, 1.0);
#else
    vec3 q = vec3(p.x, flip * p.y, p.z) - eye;
    float z = q.z * cos(yaw) + q.x * sin(yaw);
    gl_Position = vec4(
        (q.x * cos(yaw) - q.z * sin(yaw)) * focal / (288.0 * aspect) + shift * z / (288.0 * aspect),
        q.y * focal / 288.0 + (1.0 - horizon / 288.0) * z,
        z * 1.012072435 - 12.0724346,
        z
    );
#endif
}`;
}

export const DEPTH_ONLY_FRAG = `#version 300 es
precision highp float;
void main() {}`;

export const SCENE_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2D brush;
uniform sampler2DShadow sunDepth;
uniform vec3 eye;
uniform float flip;
in vec3 p, albedo;
in vec2 tex;
flat in float m;
out vec4 result;
float sunlight(vec3 point) {
    vec2 tc = vec2((point.x - 0.137 * point.z) / 192.0, (point.y - 0.208 * point.z + 8.0) / 80.0) + 0.5;
    float cover = (1.0 - smoothstep(0.448, 0.493, max(abs(tc.x - 0.5), abs(tc.y - 0.5)))) * (1.0 - smoothstep(333.0, 359.0, point.z));
    float sum = 0.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            sum += texture(sunDepth, vec3(clamp(tc + vec2(float(i), float(j)) * vec2(0.00029, 0.00057), 0.0, 1.0), clamp(1.0 - (point.z + 0.23) / 360.0, 0.0, 1.0)));
        }
    }
    return mix(1.0, sum / 9.0, cover);
}
float masonry(vec2 uv) {
    vec2 id = floor(uv);
    vec3 h = fract(id.xyx * vec3(0.1031, 0.11369, 0.13787));
    h += dot(h, h.yzx + 19.19);
    float value = fract((h.x + h.y) * h.z);
    vec2 d = abs(fract(uv) - 0.5), aa = clamp(fwidth(uv), 0.02, 0.49);
    vec2 mask = 1.0 - smoothstep(vec2(0.31, 0.24) - aa * 0.5, vec2(0.31, 0.24) + aa * 0.5, d);
    return mask.x * mask.y * (value - 0.49);
}
void main() {
    if (p.y < -0.025) discard;
    vec3 N = normalize(cross(dFdx(p), dFdy(p)) + vec3(1.0e-10));
    vec3 V = normalize(vec3(eye.x, eye.y * flip, eye.z) - p);
    N *= dot(N, V) < 0.0 ? -1.0 : 1.0;
    vec2 seed = vec2(p.x * 0.023 + p.z * 0.017, p.y * 0.024 + p.z * 0.013);
    vec4 a = texture(brush, seed), b = texture(brush, tex * vec2(0.046, 0.027) + seed * 0.23);
    vec4 veil = texture(brush, vec2(0.003 * p.x + 0.001 * p.z, p.y * 0.011 + 0.001 * p.z));
    vec4 streak = texture(brush, vec2(tex.x * 0.067, tex.y * 0.245));
    vec2 wall = vec2(p.x + p.z, p.y) * vec2(0.73, 0.68);
    float grit = masonry(wall) + 0.48 * masonry(wall * vec2(0.39, 2.1));
    vec4 mark = texture(brush, vec2(p.x * 0.023 + p.z * 0.012, p.y * 0.082 + p.z * 0.002));
    vec4 snow = texture(brush, p.xz * vec2(0.017, 0.046));
    float variation = dot(a.rb - 0.5, vec2(0.34, 0.24)) + dot(b.gr - 0.5, vec2(0.17, 0.21));
    float sun = sunlight(p);
    float sky = clamp(0.51 + 0.49 * N.y, 0.0, 1.0);
    float facing = max(0.0, dot(N, normalize(vec3(-0.79, 0.47, 0.43))));
    vec3 pigment = albedo * (1.0 + variation);
    vec3 c = pigment * mix(vec3(0.44, 0.48, 0.64), vec3(0.78, 0.82, 0.97), sky);
    c += vec3(0.021, 0.021, 0.038) + sun * facing * vec3(0.081, 0.054, 0.026);
    if (m == 0.0 || m == 2.0) {
        c += 0.108 * (mark.r - 0.5) + 0.057 * (a.g - 0.5);
        c = mix(c, c * vec3(0.39, 0.44, 0.53) + vec3(0.026, 0.017, 0.026), 1.0 - smoothstep(0.13, 1.71, p.y + 0.49 * (a.b - 0.5)));
    }
    if (m == 17.0) c = pigment * (0.63 + 0.21 * sky + 0.47 * (b.r - 0.5)) + vec3(0.021, 0.029, 0.029) + 0.016 * facing;
    if (m == 6.0) {
        float u = tex.x, v = tex.y;
        float run = 0.889 - 0.014 * (u - 8.0) + 0.51 * pow(max(0.0, (7.0 - u) / 6.0), 2.0);
        float wash = v - run + 0.44 * (streak.g - 0.5) + 0.34 * (streak.r - 0.5) + 0.13 * (a.b - 0.5);
        c = mix(pigment * 0.7, vec3(0.259, 0.282, 0.239), smoothstep(-0.31, 0.03, wash));
        c = mix(c, vec3(0.224, 0.455, 0.455), smoothstep(-0.045, 0.097, wash));
        c = mix(c, vec3(0.408, 0.722, 0.702), smoothstep(0.093, 0.33, wash));
        c *= 0.91 + 0.43 * (streak.g - 0.5) + 0.18 * (mark.r - 0.5);
        c += vec3(0.015, 0.074, 0.071) * smoothstep(0.6, 0.86, mark.r) * (v + 0.12);
    }
    if (m == 7.0) {
        float key = smoothstep(0.06, 0.59, facing) * (0.83 + 0.17 * sun);
        vec3 fill = vec3(0.421, 0.42, 0.526) + 0.13 * sky;
        c = albedo * (fill + vec3(1.08, 0.91, 0.61) * key) * (1.0 + variation * 1.06 + 0.22 * (mark.r - 0.5));
    }
    if (m == 19.0) c = albedo * (vec3(0.48, 0.49, 0.57) + vec3(1.29, 1.09, 0.83) * max(0.0, dot(N, normalize(vec3(0.74, 0.16, -0.57))))) * (1.0 + variation);
    if (m == 5.0) c = albedo * (1.42 + 0.37 * sun);
    if (m == 3.0) c = mix(pigment, vec3(0.85, 0.715, 0.621), 0.23 + 0.08 * sky);
    if (m == 4.0) c = pigment * (p.x < 0.0 ? 1.11 : 1.0) * vec3(0.69, 0.717, 0.813) * (0.87 + 0.16 * sky);
    if (m == 8.0 || m == 9.0) c = pigment * (1.0 + 0.58 * (snow.r - 0.5) + 0.26 * (snow.b - 0.5)) * (m == 9.0 ? vec3(0.58, 0.67, 0.82) : vec3(0.74, 0.75, 0.82)) * (0.71 + 0.29 * sky);
    if (m == 16.0) c = pigment * vec3(0.59, 0.65, 0.81) * (0.69 + 0.31 * sky);
    if (m >= 10.0 && m <= 13.0) {
        float warm = smoothstep(135.0, 354.0, p.z + 0.87 * p.y + 39.0 * (veil.b - 0.5));
        float depth = smoothstep(246.0, 498.0, p.z);
        float gap = exp(-pow(abs((p.x / max(p.z, 1.0) - 0.26) * 2.81), 2.0));
        vec3 mist = mix(vec3(0.557, 0.433, 0.391), vec3(1.2, 0.889, 0.588), warm);
        mist += vec3(0.114, 0.115, 0.098) * (veil.b - 0.5) + vec3(0.17, 0.134, 0.096) * gap * depth;
        if (m == 10.0) {
            c = mix(c, vec3(0.442, 0.362, 0.388) + 0.15 * (veil.b - 0.5), 0.135 + 0.17 * smoothstep(95.0, 155.0, p.z));
            c += vec3(0.083, 0.059, 0.032) * smoothstep(9.0, 18.0, p.y) * sun;
        } else {
            c = pigment * (0.62 + 0.18 * sky + 0.24 * facing + 0.18 * warm);
            c = mix(c, mist, clamp(0.208 + 0.39 * depth + 0.123 * veil.r, 0.0, 0.87));
            if (m == 13.0) c = mix(pigment * 0.9, mist, 0.31 + 0.33 * depth);
        }
        float fleck = (mark.r - 0.5) * 0.136 + (mark.b - 0.5) * 0.106;
        c += vec3(1.0, 0.886, 0.706) * (fleck + 0.184 * grit * (1.0 - abs(N.y)));
        if (m == 10.0) {
            c *= vec3(1.05, 1.0, 0.914);
            c += vec3(0.44, 0.367, 0.246) * smoothstep(0.56, 0.75, mark.b + 0.18 * (a.r - 0.5)) * smoothstep(0.3, 0.82, N.y) * smoothstep(5.0, 10.0, p.y);
        }
        if (m == 11.0) c = mix(c, vec3(0.69, 0.537, 0.43), 0.161);
        if (m == 12.0) c = mix(c, vec3(1.12, 0.881, 0.594), 0.17);
        if (m == 13.0) c = mix(c, vec3(0.65, 0.529, 0.412), 0.18);
    }
    if (m == 14.0) c = pigment * (0.9 + 0.26 * sun) + vec3(0.022, 0.065, 0.127);
    if (m == 18.0) c = pigment * 0.91;
    if (m == 1.0) c = albedo * 0.61;
    if (m == 15.0) {
        float power = exp(-4.6 * dot(tex, tex));
        c = mix(vec3(0.227, 0.198, 0.229), albedo * 1.94, power);
        result = vec4(c, power * 0.79);
        return;
    }
    result = vec4(max(c, vec3(0.013, 0.016, 0.027)), 0.0);
}`;

export function makeSkyFrag(packedField) {
    return `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 st;
uniform sampler2D brush;
uniform sampler3D volume, field;
uniform vec3 eye;
uniform float yaw, horizon, clock, shift, aspect, focal;
out vec4 result;
float hash(vec2 p) {
    vec3 a = fract(p.xyx * vec3(0.1031, 0.11369, 0.13787));
    a += dot(a, a.yzx + 19.19);
    return fract((a.x + a.y) * a.z);
}
float gauss(float a) { return exp(-a * a); }
float slash(vec2 p, vec2 a, vec2 b, float width, float bend) {
    vec2 v = b - a;
    vec2 u = vec2(dot(p - a, v) / dot(v, v), dot(p - a, normalize(vec2(-v.y, v.x))) / width);
    u.y += bend * u.x * (1.0 - u.x);
    vec4 br = texture(brush, u.yx * vec2(0.22, 0.52) + a, 0.48);
    float edge = abs(u.y + 0.54 * (br.b - 0.5)) + 0.65 * u.x + 1.76 * (br.g - 0.5) + 0.53 * (br.r - 0.5);
    return (1.0 - smoothstep(0.75, 1.08, edge)) * smoothstep(-0.04, 0.15, u.x) * (1.0 - smoothstep(0.68, 1.07, u.x));
}
vec3 weather(vec2 p, vec4 b, vec4 k) {
    float flare = smoothstep(-0.43, 0.43, p.x + 0.34 * (p.y - 0.18) + 0.084 * (k.r - 0.5));
    vec3 c = mix(vec3(0.777, 0.553, 0.369), vec3(1.38, 1.055, 0.494), flare);
    c = mix(c, vec3(0.933, 0.374, 0.105), smoothstep(0.115, 0.319, p.y + 0.06 * (b.b - 0.5)) * (1.0 - smoothstep(-0.05, 0.39, p.x)));
    c += 0.24 * (k.r - 0.5) + 0.11 * (b.b - 0.5);
    for (int i = 0; i < 29; i++) {
        float fi = float(i);
        float h = hash(vec2(fi, 31.0)), x = hash(vec2(3.0, fi));
        vec2 a = vec2(-0.295 + 0.69 * x, 0.109 + 0.09 * h);
        vec2 d = vec2(-0.197 + 0.389 * x + 0.065 * h, 0.105 + 0.216 * hash(vec2(fi, 71.0)));
        vec3 fire = mix(vec3(0.694, 0.244, 0.101), vec3(1.29, 0.621, 0.157), h);
        c = mix(c, fire, slash(p, a, a + d, 0.006 + 0.041 * h, 0.21) * 0.72);
    }
    for (int i = 0; i < 13; i++) {
        float fi = float(i);
        float h = hash(vec2(82.0, fi));
        vec2 a = vec2(0.31 + h * 0.56, 0.061 + 0.08 * h);
        c = mix(c, vec3(1.31, 1.102, 0.768), slash(p, a, a + vec2(0.107 + 0.28 * h, 0.42), 0.003 + 0.029 * hash(vec2(fi, 8.0)), 0.12) * 0.78);
    }
    return c;
}
vec3 tempest(vec2 p, vec4 b, vec4 k) {
    vec3 c = mix(vec3(0.081, 0.122, 0.198), vec3(0.137, 0.266, 0.259), smoothstep(0.23, 0.79, b.b + 0.32 * (k.r - 0.5)));
    c = mix(c, vec3(0.211, 0.179, 0.267), smoothstep(0.38, 0.78, k.b) * 0.76);
    c += vec3(0.119, 0.114, 0.073) * (k.r - 0.5) + 0.067 * (b.r - 0.5);
    float heat = smoothstep(-0.237, 0.254, p.x + 0.28 * (b.b - 0.5) - 0.2 * p.y) * (1.0 - smoothstep(0.35, 0.82, p.x));
    c = mix(c, vec3(0.882, 0.336, 0.087) + 0.41 * (k.r - 0.5), heat);
    return c;
}
vec3 ochre(float l) {
    vec3 c = mix(vec3(150.0, 134.0, 108.0), vec3(180.0, 165.0, 131.0), smoothstep(0.02, 0.42, l));
    c = mix(c, vec3(233.0, 195.0, 134.0), smoothstep(0.31, 0.67, l));
    c = mix(c, vec3(255.0, 240.0, 189.0), smoothstep(0.5, 0.91, l));
    return mix(c, vec3(255.0, 249.0, 218.0), smoothstep(0.88, 1.08, l)) / 255.0;
}
void main() {
    float t = clock - 6.0;
    vec2 ray = vec2(((st.x - 0.5) * (576.0 * aspect) - shift), horizon - (1.0 - st.y) * 576.0) / focal;
    vec2 q = vec2(ray.x * cos(yaw) + sin(yaw), ray.y) / (cos(yaw) - ray.x * sin(yaw));
    vec2 u = q - vec2(0.00035 * t, 0.0);
    vec4 b = texture(brush, u * 2.85), k = texture(brush, mat2(1.4, 1.2, -1.2, 1.4) * u + 0.024 * b.br);
    vec3 rd = vec3(q + 0.013 * (b.rb - 0.5) + 0.0057 * (k.rg - 0.5), 1.0);
    vec3 bg = weather(u, b, k), storm = tempest(u, b, k);
    vec3 c = vec3(0.0);
    float tr = 1.0, dark = 0.0, ivory = 0.0;
    float glow = gauss((q.x - 0.27) * 2.4) * gauss((q.y - 0.139) * 4.3);
    vec3 bmin = vec3(-800.0, -52.0, 260.0), bmax = vec3(800.0, 508.0, 1060.0);
    vec3 invRd = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-6);
    vec3 t0s = (bmin - eye) * invRd, t1s = (bmax - eye) * invRd;
    float tEnter = max(max(min(t0s.x, t1s.x), min(t0s.y, t1s.y)), min(t0s.z, t1s.z));
    float tExit = min(min(max(t0s.x, t1s.x), max(t0s.y, t1s.y)), max(t0s.z, t1s.z));
    float tStart = max(tEnter, 264.0);
    if (tExit > tStart) {
        for (int i = 0; i < 156; i++) {
            float dist = tStart + float(i) * 4.8;
            if (dist > tExit) break;
            vec3 p = eye + rd * dist;
            p.x -= t * (0.24 + 0.06 * sin(p.y * 0.027));
            vec3 uv = (p + vec3(800.0, 52.0, -260.0)) / vec3(1600.0, 560.0, 800.0);
            if (any(greaterThan(abs(uv - 0.5), vec3(0.5)))) continue;
            vec2 d = textureLod(field, uv, 0.0).rg;
            ${packedField ? 'd = (d - 0.5) * 128.0;' : ''}
            if (d.y > -8.0) {
                float a = 1.0 - pow(1.0 - 0.185 * smoothstep(-8.0, 18.0, d.y), 1.2);
                c += tr * a * storm; dark += tr * a; tr *= 1.0 - a;
            }
            if (d.x > -3.5) {
                vec4 v = textureLod(volume, uv, 0.0);
                vec4 br = textureLod(brush, vec2(p.x + 0.6 * p.y, p.y) * vec2(0.0027, 0.0054), 1.2);
                float ink = 0.14 * (br.r - 0.5) + 0.072 * (br.g - 0.5) + 0.127 * (k.r - 0.5);
                float l = 0.83 * v.x + 0.22 * v.y + 0.18 * v.z - 0.355 + 0.17 * glow + 1.4 * ink;
                l += 0.085 * smoothstep(0.2, 0.32, q.y) - 0.14 * gauss((q.x + 0.06) * 5.3);
                vec3 mass = ochre(l) + ink * 0.72;
                float ridge = clamp(v.w * 1.23 + (0.39 - v.x) * 0.25 + 0.72 * (br.g - 0.5), 0.0, 1.0) * (1.0 - smoothstep(-1.0, 3.0, d.x));
                mass += vec3(0.51, 0.442, 0.327) * ridge + vec3(0.126, 0.074, 0.017) * glow;
                float a = 0.91 * smoothstep(-3.5, 3.0, d.x);
                c += tr * a * mass; ivory += tr * a; tr *= 1.0 - a;
            }
            if (tr < 0.006) break;
        }
    }
    c += tr * bg;
    for (int i = 0; i < 20; i++) {
        float fi = float(i);
        float h = hash(vec2(fi, 14.0)), n = hash(vec2(fi, 29.0));
        vec2 a = vec2(-0.94 + 0.31 * n, 0.176 + 0.31 * h);
        vec2 end = vec2(-0.47 + 0.31 * n, 0.076 + 0.1 * h);
        vec3 pigment = (i % 7 == 0) ? vec3(0.87, 0.364, 0.134) : mix(vec3(0.11, 0.14, 0.27), vec3(0.37, 0.65, 0.692), n);
        if (i % 5 == 0) pigment = vec3(0.948, 0.803, 0.572);
        c = mix(c, pigment, slash(u, a, end, 0.003 + 0.027 * hash(vec2(fi, 43.0)), 3.2) * (0.117 + 0.31 * n));
    }
    for (int i = 0; i < 37; i++) {
        float fi = float(i);
        float h = hash(vec2(fi, 51.0)), n = hash(vec2(fi, 83.0));
        vec2 a = vec2(-0.348 + 0.56 * n, 0.098 + 0.112 * n + 0.053 * h);
        vec2 v = vec2(-0.102 + 0.185 * n + 0.035 * h, 0.047 + 0.171 * h);
        vec3 paint = mix(vec3(0.223, 0.173, 0.156), vec3(1.23, 0.543, 0.129), n * 0.62 + h * 0.46);
        c = mix(c, paint, slash(u, a, a + v, 0.009 + 0.026 * h, 0.12) * 0.42 * (1.0 - ivory) * (1.0 - smoothstep(0.3, 0.36, u.y)) * smoothstep(-0.36, -0.1, u.x));
    }
    float mist = 1.0 - smoothstep(0.034, 0.196, q.y + 0.024 * (b.r - 0.5));
    c = mix(c, vec3(0.886, 0.697, 0.496) + vec3(0.39, 0.39, 0.28) * glow, 0.87 * mist);
    c += vec3(0.124, 0.105, 0.051) * glow * (1.0 - dark);
    float blaze = gauss((q.x - 0.434 + 0.36 * (q.y - 0.181)) / 0.133) * gauss((q.y - 0.197) / 0.19);
    c += vec3(0.3, 0.18, 0.005) * blaze * (0.96 + 0.33 * k.g);
    for (int i = 0; i < 2; i++) {
        vec2 grid = u * (i == 0 ? 14.0 : 24.0) + vec2(0.009, -0.004) * t;
        vec2 cell = floor(grid), off = fract(grid) - 0.21 - 0.58 * vec2(hash(cell), hash(cell + 5.0));
        float spot = gauss(length(off) * (17.0 + 37.0 * hash(cell + 3.0)));
        c += vec3(0.58, 0.42, 0.23) * spot * step(0.685, hash(cell + 8.0)) * smoothstep(0.6, 0.92, c.r) * (1.0 - dark);
    }
    result = vec4(max(c, vec3(0.022, 0.036, 0.064)), 0.0);
}`;
}

export const BACKDROP_FRAG = `#version 300 es
precision highp float;
in vec2 st;
uniform sampler2D sky;
uniform float horizon, flip;
out vec4 result;
void main() {
    float y = flip > 0.0 ? st.y : 2.0 * (1.0 - horizon / 576.0) - st.y;
    result = textureLod(sky, vec2(st.x, clamp(y, 0.0, 1.0)), 0.0);
}`;

export const WATER_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec2 st;
uniform sampler2D mirrorTex, brush, shore, sky;
uniform sampler2DShadow sunDepth;
uniform float yaw, horizon, clock, shift, aspect, focal;
uniform vec3 eye;
out vec4 result;
float bounds(vec2 uv) { return 1.0 - smoothstep(0.448, 0.495, max(abs(uv.x - 0.5), abs(uv.y - 0.5))); }
float contact(vec2 p) { return bounds(p) * (1.0 - smoothstep(0.64, 1.0, textureLod(shore, clamp(p, 0.0, 1.0), 0.0).r)); }
void main() {
    float down = ((1.0 - st.y) * 576.0 - horizon) / focal;
    if (down <= 0.0) discard;
    float z = eye.y / max(down, 1e-5);
    vec2 d = vec2(((st.x - 0.5) * (576.0 * aspect) - shift) / focal, 1.0);
    vec2 w = eye.xz + z * vec2(dot(d, vec2(cos(yaw), sin(yaw))), dot(d, vec2(-sin(yaw), cos(yaw))));
    float t = clock - 6.0;
    vec4 macro = texture(brush, w * vec2(0.0031, 0.004) + vec2(t * 0.0002, -t * 0.00013));
    vec2 flow = w * vec2(0.0038, 0.020) + vec2(0.00051, -0.00071) * t + (macro.rb - 0.5) * 0.019;
    vec4 a = texture(brush, flow), b = texture(brush, flow * vec2(1.71, 2.2));
    float s = dot(a.brr - 0.5, vec3(0.56, 0.12, 0.08)) + 0.24 * (b.b - 0.5);
    vec2 uv = vec2(w.x / 192.0 + 0.5, w.y / 128.0);
    float anchor = 0.0;
    for (int j = 1; j <= 6; j++) anchor += contact(uv + vec2(0.0, float(j) * 0.00085)) / 6.0;
    vec2 ripple = vec2((a.b + b.b - 1.0) * 0.002, s * 0.026 + (macro.b - 0.5) * 0.008) * (1.0 - 0.91 * anchor);
    vec3 r = textureLod(mirrorTex, clamp(st + ripple, 0.001, 0.999), 2.85 + abs(s) * 4.0).rgb;
    float depth = smoothstep(32.0, 100.0, w.y);
    float pool = exp(-pow(abs((w.x - 0.018 * w.y) / (0.16 * max(1.0, w.y)) + 0.25 * (macro.r - 0.5)), 2.0));
    pool *= smoothstep(48.0, 87.0, w.y + 5.0 * (macro.b - 0.5)) * (1.0 - smoothstep(122.0, 175.0, w.y));
    vec3 base = mix(vec3(0.065, 0.074, 0.119), vec3(0.103, 0.118, 0.196), depth);
    vec3 c = base + 0.088 * (r - base) + vec3(0.098, 0.098, 0.139) * (s + 0.62 * (macro.r - 0.5) + 0.28 * (b.r - 0.5));
    vec3 copper = mix(vec3(0.228, 0.149, 0.177), vec3(0.656, 0.364, 0.229), depth * 0.74 + s + 0.35 * (macro.b - 0.5));
    vec2 smear = w * vec2(0.006, 0.036) + vec2(0.0002, -0.00051) * t + 0.013 * (macro.rb - 0.5);
    float scuff = texture(brush, smear).r - 0.5;
    vec4 oil = texture(brush, smear * vec2(0.7, 0.38) + 0.32);
    c = mix(c, copper + 0.136 * (r - 0.23) + 0.105 * (a.r - 0.5), 0.89 * pool);
    c += vec3(0.126, 0.105, 0.112) * scuff * (0.72 + pool);
    c += vec3(0.086, 0.071, 0.089) * (oil.r - 0.5 + 0.7 * (oil.b - 0.5)) * (0.76 + pool);
    vec2 tc = vec2((w.x - 0.137 * w.y) / 192.0, (8.0 - 0.208 * w.y) / 80.0) + 0.5;
    float sun = mix(1.0, texture(sunDepth, vec3(clamp(tc, 0.0, 1.0), clamp(1.0 - (w.y + 0.23) / 360.0, 0.0, 1.0))), bounds(tc) * (1.0 - smoothstep(330.0, 360.0, abs(w.y))));
    c *= 0.94 + 0.06 * sun;
    vec2 trail = w - (vec2(4.43, 37.65) + vec2(-0.035, 0.027) * t);
    c += 0.013 * exp(-abs(abs(trail.x + 0.7 * trail.y) - 0.39 * trail.y) * 4.0) * smoothstep(0.2, 2.0, trail.y) * (1.0 - smoothstep(2.0, 7.0, trail.y));
    c = mix(c, vec3(0.046, 0.041, 0.075), anchor * 0.82);
    vec3 horizonLight = textureLod(sky, vec2(st.x, clamp(1.0 - horizon / 576.0, 0.0, 1.0)), 0.0).rgb;
    result = vec4(mix(max(c, vec3(0.021, 0.023, 0.044)), horizonLight, smoothstep(235.0, 920.0, z)), 0.0);
    gl_FragDepth = min(0.999999, 0.5 + 0.5 * (1.012072435 - 12.0724346 / z));
}`;

export const FINISH_FRAG = `#version 300 es
precision highp float;
uniform sampler2D film, brush;
uniform vec2 resolution;
in vec2 st;
out vec4 result;
float lum(vec3 c) { return dot(c, vec3(0.25, 0.59, 0.16)); }
vec3 resolveBase() {
    vec2 h = 0.72 / resolution;
    vec3 center = textureLod(film, st, 0.0).rgb * 0.32;
    vec3 skirt = vec3(0.0);
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            if (i == 0 && j == 0) continue;
            float w = (i == 0 || j == 0) ? 0.115 : 0.055;
            skirt += w * textureLod(film, st + vec2(float(i), float(j)) * h, 0.0).rgb;
        }
    }
    return center + skirt;
}
float tone(vec2 uv) { return lum(textureLod(film, uv, 1.2).rgb); }
void main() {
    vec2 px = 1.0 / resolution;
    vec4 g = texture(brush, st * vec2(1.88, 1.06)), b = texture(brush, st * vec2(4.13, 2.32));
    vec2 uv = st + px * ((g.rg - 0.5) * 0.17 + (b.rb - 0.5) * 0.09);
    vec3 base = resolveBase();
    vec3 tensor = vec3(0.0);
    vec2 dx = vec2(1.9 * px.x, 0.0), dy = vec2(0.0, 1.9 * px.y);
    for (int i = -1; i <= 1; i++) {
        for (int j = -1; j <= 1; j++) {
            vec2 q = uv + 1.25 * (float(i) * dx + float(j) * dy);
            vec2 v = vec2(tone(q + dx) - tone(q - dx), tone(q + dy) - tone(q - dy));
            tensor += vec3(v.x * v.x, v.y * v.y, v.x * v.y) * float((2 - abs(i)) * (2 - abs(j))) / 16.0;
        }
    }
    float energy = sqrt(tensor.x + tensor.y);
    float detail = smoothstep(0.039, 0.21, energy + abs(lum(base) - tone(uv)) * 0.62);
    vec2 orient = vec2(tensor.y - tensor.x, -2.0 * tensor.z);
    float tilt = 0.64 * (g.b - 0.5) + 0.33 * (g.r - 0.5);
    orient += 0.00046 * vec2(cos(tilt), sin(tilt));
    float angle = 0.5 * atan(orient.y, orient.x + 1.0e-10);
    vec2 axis = vec2(cos(angle), sin(angle));
    vec2 tangent = axis * px * mix(12.0 + 5.0 * (g.r - 0.5), 1.0, detail);
    vec2 normal = vec2(-axis.y, axis.x) * px * mix(3.35, 0.39, detail);
    vec3 c = base * (1.0 + detail * 17.0);
    float mass = 1.0 + detail * 17.0;
    for (int i = -5; i <= 5; i++) {
        for (int j = -1; j <= 1; j++) {
            vec2 offset = float(i) * tangent * 0.2 + float(j) * normal;
            vec3 tap = textureLod(film, uv + offset, 0.6 * (1.0 - detail)).rgb;
            vec3 dif = tap - base;
            float w = (1.0 - 0.021 * float(i * i) - 0.22 * float(j * j)) * exp(-dot(dif, dif) * mix(38.0, 154.0, detail));
            c += tap * w; mass += w;
        }
    }
    c = mix(c / mass, base, 0.36 + 0.57 * detail);
    vec4 aura = textureLod(film, st, 3.5) * 0.43 + textureLod(film, st, 5.0) * 0.35 + textureLod(film, st, 6.5) * 0.22;
    c += max(aura.rgb - 0.71, 0.0) * vec3(0.128, 0.089, 0.043) + aura.a * vec3(1.36, 0.58, 0.19);
    c += (c - textureLod(film, st, 2.0).rgb) * 0.035 * (1.0 - detail);
    c = mix(vec3(lum(c)), c, 1.04);
    vec2 cloth = st * vec2(2.21, 1.24);
    vec4 knife = texture(brush, cloth);
    float ridge = knife.r - texture(brush, cloth + vec2(0.0014, 0.0017)).r;
    c += ((g.r - 0.5) * 0.033 + (b.g - 0.5) * 0.021 + (knife.a - 0.5) * 0.019) * (0.42 + lum(c));
    c += vec3(0.043, 0.038, 0.032) * ridge * smoothstep(0.095, 0.56, lum(c));
    c *= 1.023 - 0.28 * dot(st - 0.5, st - 0.5);
    c = vec3(0.009, 0.011, 0.018) + max(c, 0.0) * vec3(0.986, 0.978, 0.947);
    vec3 excess = max(c - 0.816, 0.0);
    c = c - excess + 0.180 * (1.0 - exp(-excess / 0.180));
    result = vec4(c, 1.0);
}`;
