// Pure WebGL2 interactive engine for Revachol_v3 (219,592 triangles + GPU-baked 3D clouds).
import {
    QUAD_VERT,
    DEPTH_ONLY_FRAG,
    SCENE_FRAG,
    BACKDROP_FRAG,
    WATER_FRAG,
    FINISH_FRAG,
    makeDensityFrag,
    makeScatterFrag,
    makeSceneVert,
    makeSkyFrag,
} from './shaders.js';

export const PRESETS = {
    hero: { label: '主画 · Martinaise', x: 0.0, y: 12.54, z: -1.60, yaw: 0.013, horizon: 298.0 },
    west: { label: '西港 · Cold Iron', x: 13.0, y: 11.7, z: 27.2, yaw: -0.440, horizon: 270.0 },
    east: { label: '东翼 · Coalition Sky', x: -14.5, y: 15.0, z: 23.8, yaw: 0.376, horizon: 218.0 },
    ice:  { label: '冰面 · Ice & Silence', x: 4.5, y: 5.4, z: 14.5, yaw: 0.235, horizon: 296.0 },
};

export const BOUNDS = {
    x: [-24.0, 26.0],
    y: [3.6, 21.0],
    z: [-3.4, 34.0],
    yaw: [-0.52, 0.52],
    horizon: [194.0, 336.0],
};

// Exact rigid-body fleet table from Revachol_v3/traffic.py.
const CRAFT = {
    3: { pos: [12, 45, 246], bank: -0.12 },
    4: { pos: [34, 40, 234], bank: -0.46 },
    5: { pos: [50, 48, 258], bank:  0.14 },
    6: { pos: [-121, 49, 235], bank: -0.18 },
    7: { pos: [158, 51, 197], bank: -0.073 },
};

const PIVOTS = {
    1: [4.43, 0, 37.65],
    2: [-25.1, 0, 49.2],
    3: CRAFT[3].pos,
    4: CRAFT[4].pos,
    5: CRAFT[5].pos,
    6: CRAFT[6].pos,
    7: CRAFT[7].pos,
    8: [158, 48.18, 197],
    9: [5, 0, 47],
};

function computeTransforms(clock, rotOut, offOut) {
    // Wrap world clock gently around [-14, +14] so long idle viewing keeps ships in the bay!
    const wrapped = 6.0 + Math.sin((clock - 6.0) * 0.055) * 10.5;
    const t = wrapped - 6.0;
    rotOut.fill(0);
    offOut.fill(0);
    for (let i = 0; i < 10; i++) rotOut[i * 4 + 3] = 1.0;

    for (let i = 1; i <= 9; i++) {
        const [px, py] = PIVOTS[i];
        let angle = 0;
        let dx = 0, dy = 0, dz = 0;
        if (i === 9) {
            angle = 0.001 * Math.sin(0.53 * t);
            dx = 0.019 * t;
            dy = 0.007 * Math.sin(0.68 * t);
            dz = -0.014 * t;
        } else if (i < 3) {
            angle = 0.009 * Math.sin(0.71 * t + i);
            dx = i === 1 ? -0.035 * t : 0;
            dy = 0.023 * Math.cos(t * 0.86 + i);
            dz = i === 1 ? 0.027 * t : 0;
        } else {
            const j = Math.min(i, 7);
            angle = CRAFT[j].bank + 0.027 * Math.sin(t * 0.49 + j);
            dx = -t * (0.45 + 0.047 * j);
            dy = 0.32 * Math.sin(t * 0.38 + j);
            dz = -0.21 * t;
            if (i === 8) {
                dx += 2.82 * Math.sin(angle);
                dy += 2.82 * (1.0 - Math.cos(angle));
                angle = 0.046 * Math.sin(0.49 * t + j - 0.83);
            }
        }
        const c = Math.cos(angle), s = Math.sin(angle);
        rotOut[i * 4 + 2] = Math.sin(angle * 0.5);
        rotOut[i * 4 + 3] = Math.cos(angle * 0.5);
        offOut[i * 3 + 0] = dx + px * (1.0 - c) + py * s;
        offOut[i * 3 + 1] = dy + py * (1.0 - c) - px * s;
        offOut[i * 3 + 2] = dz;
    }
}

function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Shader compile error:\n${log}`);
    }
    return sh;
}

function linkProgram(gl, vSrc, fSrc) {
    const p = gl.createProgram();
    const vs = compileShader(gl, gl.VERTEX_SHADER, vSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fSrc);
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(p);
        gl.deleteProgram(p);
        throw new Error(`Program link error:\n${log}`);
    }
    const uniforms = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(p, i);
        const base = info.name.replace(/\[0\]$/, '');
        uniforms[base] = gl.getUniformLocation(p, base);
    }
    return { program: p, u: uniforms };
}

async function fetchMeshData(url, onProgress) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch mesh (${res.status})`);
    const raw = new Uint8Array(await res.arrayBuffer());
    onProgress?.(0.55);

    let buf;
    // Detect gzip header (0x1f 0x8b) vs already-decompressed 'MRV3' header.
    if (raw[0] === 0x1f && raw[1] === 0x8b) {
        if (typeof DecompressionStream === 'undefined') {
            throw new Error('Browser does not support DecompressionStream');
        }
        const ds = new DecompressionStream('gzip');
        const stream = new Blob([raw]).stream().pipeThrough(ds);
        buf = await new Response(stream).arrayBuffer();
    } else {
        buf = raw.buffer;
    }

    const view = new DataView(buf);
    const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    if (magic !== 'MRV3') throw new Error(`Unexpected mesh magic: ${magic}`);
    const vertexCount = view.getUint32(4, true);
    const posMin = [view.getFloat32(8, true), view.getFloat32(12, true), view.getFloat32(16, true)];
    const posScale = [view.getFloat32(20, true), view.getFloat32(24, true), view.getFloat32(28, true)];
    const uvMin = [view.getFloat32(32, true), view.getFloat32(36, true)];
    const uvScale = [view.getFloat32(40, true), view.getFloat32(44, true)];

    const bytes = new Uint8Array(buf);
    let cursor = 48;
    const readU16Plane = () => {
        const hi = bytes.subarray(cursor, cursor + vertexCount); cursor += vertexCount;
        const lo = bytes.subarray(cursor, cursor + vertexCount); cursor += vertexCount;
        return [hi, lo];
    };
    const [pxH, pxL] = readU16Plane();
    const [pyH, pyL] = readU16Plane();
    const [pzH, pzL] = readU16Plane();
    const [uH, uL] = readU16Plane();
    const [vH, vL] = readU16Plane();
    const rPlane = bytes.subarray(cursor, cursor + vertexCount); cursor += vertexCount;
    const gPlane = bytes.subarray(cursor, cursor + vertexCount); cursor += vertexCount;
    const bPlane = bytes.subarray(cursor, cursor + vertexCount); cursor += vertexCount;
    const modePlane = bytes.subarray(cursor, cursor + vertexCount); cursor += vertexCount;
    const movePlane = bytes.subarray(cursor, cursor + vertexCount);

    // Pack into a tight 16-byte/vertex interleaved ArrayBuffer:
    // offset 0:  pos (3 x uint16 = 6B)
    // offset 6:  uv  (2 x uint16 = 4B)
    // offset 10: rgb (3 x uint8  = 3B)
    // offset 13: mode, move, pad (3 x uint8 = 3B)
    const packed = new ArrayBuffer(vertexCount * 16);
    const u16 = new Uint16Array(packed);
    const u8 = new Uint8Array(packed);
    for (let i = 0; i < vertexCount; i++) {
        const w = i * 8;
        u16[w + 0] = (pxH[i] << 8) | pxL[i];
        u16[w + 1] = (pyH[i] << 8) | pyL[i];
        u16[w + 2] = (pzH[i] << 8) | pzL[i];
        u16[w + 3] = (uH[i] << 8) | uL[i];
        u16[w + 4] = (vH[i] << 8) | vL[i];
        const b = i * 16;
        u8[b + 10] = rPlane[i];
        u8[b + 11] = gPlane[i];
        u8[b + 12] = bPlane[i];
        u8[b + 13] = modePlane[i];
        u8[b + 14] = movePlane[i];
    }
    onProgress?.(0.82);
    return { vertexCount, posMin, posScale, uvMin, uvScale, packed };
}

async function loadImage(url) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
}

export class MartinaiseEngine {
    constructor(canvas) {
        this.canvas = canvas;
        const gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: false,
        });
        if (!gl) throw new Error('WebGL2 is required for the interactive 3D Martinaise scene.');
        this.gl = gl;

        const extFloat = gl.getExtension('EXT_color_buffer_float');
        const extHalf = gl.getExtension('EXT_color_buffer_half_float');
        this.hasHalfFloatRT = Boolean(extFloat || extHalf);
        this.colorInternal = this.hasHalfFloatRT ? gl.RGBA16F : gl.RGBA8;
        this.colorType = this.hasHalfFloatRT ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
        this.packedField = !this.hasHalfFloatRT;

        this.qualityScale = 1.0;
        this.ready = false;
        this.rotBuf = new Float32Array(40);
        this.offBuf = new Float32Array(30);
        this.fboSize = [0, 0];
        this.skySize = [0, 0];
    }

    async init(onProgress) {
        const gl = this.gl;
        onProgress?.(0.1);
        const [mesh, brushImg] = await Promise.all([
            fetchMeshData('assets/martinaise.bin.gz', onProgress),
            loadImage('assets/brush.webp'),
        ]);
        this.mesh = mesh;

        // 1. Brush texture (unit 0)
        this.brushTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.brushTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, brushImg);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
        if (aniso) {
            const maxAniso = Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
            gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
        }

        // 2. Compile programs
        this.progs = {
            density:  linkProgram(gl, QUAD_VERT, makeDensityFrag(this.packedField)),
            scatter:  linkProgram(gl, QUAD_VERT, makeScatterFrag(this.packedField)),
            shadow:   linkProgram(gl, makeSceneVert('SHADOW'), DEPTH_ONLY_FRAG),
            contact:  linkProgram(gl, makeSceneVert('CONTACT'), DEPTH_ONLY_FRAG),
            scene:    linkProgram(gl, makeSceneVert(''), SCENE_FRAG),
            sky:      linkProgram(gl, QUAD_VERT, makeSkyFrag(this.packedField)),
            backdrop: linkProgram(gl, QUAD_VERT, BACKDROP_FRAG),
            water:    linkProgram(gl, QUAD_VERT, WATER_FRAG),
            finish:   linkProgram(gl, QUAD_VERT, FINISH_FRAG),
        };

        // 3. Static VBO & VAO (16 bytes/vertex)
        this.quadVao = gl.createVertexArray();
        this.vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.packed, gl.STATIC_DRAW);

        this.sceneVao = gl.createVertexArray();
        gl.bindVertexArray(this.sceneVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 16, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 16, 6);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 16, 10);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, 16, 13);
        gl.bindVertexArray(null);

        // Set static mesh quantization uniforms once on all 3 geometry programs
        for (const name of ['shadow', 'contact', 'scene']) {
            const { program, u } = this.progs[name];
            gl.useProgram(program);
            if (u.posMin) gl.uniform3fv(u.posMin, mesh.posMin);
            if (u.posScale) gl.uniform3fv(u.posScale, mesh.posScale);
            if (u.uvMin) gl.uniform2fv(u.uvMin, mesh.uvMin);
            if (u.uvScale) gl.uniform2fv(u.uvScale, mesh.uvScale);
        }

        // Bind static texture units on all programs
        const units = { brush: 0, sky: 1, sunDepth: 2, mirrorTex: 3, film: 4, volume: 5, cells: 6, field: 7, cloudField: 7, shore: 8 };
        for (const { program, u } of Object.values(this.progs)) {
            gl.useProgram(program);
            for (const [k, unit] of Object.entries(units)) {
                if (u[k]) gl.uniform1i(u[k], unit);
            }
        }

        // 4. GPU-bake 3D volumetric cloud field & lighting (256 x 96 x 128)
        this._bakeClouds();
        onProgress?.(0.95);

        // 5. Shadow & contact depth maps
        this.shadowMap = this._createDepthFbo(2048, 1024, true);
        this.shoreMap = this._createDepthFbo(2048, 1536, false);

        // 6. Viewport FBOs
        this.resize();
        this.ready = true;
        onProgress?.(1.0);
    }

    _bakeClouds() {
        const gl = this.gl;
        const W = 256, H = 96, D = 128;

        // Deterministic seeded 3D noise (64^3 repeats identically every 128m via texture wrap)
        const N = 64;
        const noiseData = new Uint8Array(N * N * N);
        let state = 4429137 >>> 0;
        for (let i = 0; i < noiseData.length; i++) {
            state = (Math.imul(state ^ (state >>> 15), state | 1)) >>> 0;
            state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
            noiseData[i] = ((state ^ (state >>> 14)) >>> 0) & 255;
        }
        const noiseTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_3D, noiseTex);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, noiseData);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);

        const fieldInternal = this.packedField ? gl.RGBA8 : gl.RG16F;
        const fieldFormat = this.packedField ? gl.RGBA : gl.RG;
        const fieldType = this.packedField ? gl.UNSIGNED_BYTE : gl.HALF_FLOAT;

        this.cloudFieldTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_3D, this.cloudFieldTex);
        gl.texImage3D(gl.TEXTURE_3D, 0, fieldInternal, W, H, D, 0, fieldFormat, fieldType, null);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

        this.cloudVolTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_3D, this.cloudVolTex);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, W, H, D, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

        const bakeFbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, bakeFbo);
        gl.viewport(0, 0, W, H);
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(this.quadVao);

        // Pass 1: Density slices
        gl.useProgram(this.progs.density.program);
        for (let z = 0; z < D; z++) {
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.cloudFieldTex, 0, z);
            gl.uniform1f(this.progs.density.u.sliceZ, (z + 0.5) / D);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        // Pass 2: Scatter / lighting / ridge slices
        gl.useProgram(this.progs.scatter.program);
        gl.uniform3f(this.progs.scatter.u.volSize, W, H, D);
        for (let z = 0; z < D; z++) {
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.cloudVolTex, 0, z);
            gl.uniform1f(this.progs.scatter.u.sliceZ, (z + 0.5) / D);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(bakeFbo);
        gl.deleteTexture(noiseTex);
    }

    _createDepthFbo(w, h, compare) {
        const gl = this.gl;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, compare ? gl.LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, compare ? gl.LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (compare) {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
        } else {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
        }
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { fbo, tex, w, h };
    }

    _createColorFbo(w, h, withDepth, mipmaps) {
        const gl = this.gl;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, this.colorInternal, w, h, 0, gl.RGBA, this.colorType, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        let depthRb = null;
        if (withDepth) {
            depthRb = gl.createRenderbuffer();
            gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { fbo, tex, depthRb, w, h };
    }

    _destroyColorFbo(obj) {
        if (!obj) return;
        const gl = this.gl;
        gl.deleteFramebuffer(obj.fbo);
        gl.deleteTexture(obj.tex);
        if (obj.depthRb) gl.deleteRenderbuffer(obj.depthRb);
    }

    setQuality(scale) {
        this.qualityScale = scale;
        this.resize();
    }

    resize() {
        const gl = this.gl;
        const rect = this.canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
        // Maintain 16:9 viewport framing or fill viewport cleanly while keeping render budget snappy.
        const outW = Math.max(320, Math.round(rect.width * dpr));
        const outH = Math.max(180, Math.round(rect.height * dpr));
        if (this.canvas.width !== outW || this.canvas.height !== outH) {
            this.canvas.width = outW;
            this.canvas.height = outH;
        }
        const mainW = Math.max(320, Math.min(2560, Math.round(outW * this.qualityScale)));
        const mainH = Math.max(180, Math.min(1440, Math.round(outH * this.qualityScale)));
        const skyW = Math.max(256, Math.round(mainW * 0.72));
        const skyH = Math.max(144, Math.round(mainH * 0.72));

        if (this.fboSize[0] === mainW && this.fboSize[1] === mainH && this.skySize[0] === skyW) return;
        this.fboSize = [mainW, mainH];
        this.skySize = [skyW, skyH];

        this._destroyColorFbo(this.skyFbo);
        this._destroyColorFbo(this.mirrorFbo);
        this._destroyColorFbo(this.mainFbo);
        this.skyFbo = this._createColorFbo(skyW, skyH, false, false);
        this.mirrorFbo = this._createColorFbo(skyW, skyH, true, true);
        this.mainFbo = this._createColorFbo(mainW, mainH, true, true);
    }

    render(cam, clock) {
        if (!this.ready) return;
        const gl = this.gl;
        const nVerts = this.mesh.vertexCount;
        computeTransforms(clock, this.rotBuf, this.offBuf);

        // Upload shared per-frame uniforms
        for (const name of ['shadow', 'contact', 'scene']) {
            const { program, u } = this.progs[name];
            gl.useProgram(program);
            gl.uniform4fv(u.rotation, this.rotBuf);
            gl.uniform3fv(u.offset, this.offBuf);
        }
        const aspect = this.canvas.width / Math.max(1, this.canvas.height);
        const refAspect = 16.0 / 9.0;
        const focal = aspect < refAspect ? 810.0 * (0.42 + 0.58 * (aspect / refAspect)) : 810.0;
        for (const name of ['scene', 'sky', 'backdrop', 'water']) {
            const { program, u } = this.progs[name];
            gl.useProgram(program);
            if (u.eye) gl.uniform3f(u.eye, cam.x, cam.y, cam.z);
            if (u.yaw) gl.uniform1f(u.yaw, cam.yaw);
            if (u.horizon) gl.uniform1f(u.horizon, cam.horizon);
            if (u.clock) gl.uniform1f(u.clock, clock);
            if (u.shift) gl.uniform1f(u.shift, 0.0);
            if (u.aspect) gl.uniform1f(u.aspect, aspect);
            if (u.focal) gl.uniform1f(u.focal, focal);
        }

        // Bind static textures
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.brushTex);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_3D, this.cloudVolTex);
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_3D, this.cloudFieldTex);

        // 1. Directional sun shadow depth map
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowMap.fbo);
        gl.viewport(0, 0, this.shadowMap.w, this.shadowMap.h);
        gl.clearDepth(1.0);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.progs.shadow.program);
        gl.bindVertexArray(this.sceneVao);
        gl.drawArrays(gl.TRIANGLES, 0, nVerts);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shadowMap.tex);

        // 2. Wide contact shadow map (X = -96..+96, Z = 0..128)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shoreMap.fbo);
        gl.viewport(0, 0, this.shoreMap.w, this.shoreMap.h);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.progs.contact.program);
        gl.drawArrays(gl.TRIANGLES, 0, nVerts);
        gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.shoreMap.tex);

        // 3. Volumetric sky pass
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo.fbo);
        gl.viewport(0, 0, this.skyFbo.w, this.skyFbo.h);
        gl.useProgram(this.progs.sky.program);
        gl.bindVertexArray(this.quadVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.skyFbo.tex);

        // 4. Mirror reflection pass (flip = -1) & Main scene + water pass (flip = +1)
        const passes = [
            [-1.0, this.mirrorFbo],
            [ 1.0, this.mainFbo],
        ];
        for (const [flip, target] of passes) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
            gl.viewport(0, 0, target.w, target.h);
            gl.clearColor(0.54, 0.39, 0.36, 0.0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

            gl.disable(gl.DEPTH_TEST);
            gl.useProgram(this.progs.backdrop.program);
            gl.uniform1f(this.progs.backdrop.u.flip, flip);
            gl.bindVertexArray(this.quadVao);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            gl.enable(gl.DEPTH_TEST);
            gl.useProgram(this.progs.scene.program);
            gl.uniform1f(this.progs.scene.u.flip, flip);
            gl.bindVertexArray(this.sceneVao);
            gl.drawArrays(gl.TRIANGLES, 0, nVerts);

            if (flip < 0.0) {
                gl.activeTexture(gl.TEXTURE3);
                gl.bindTexture(gl.TEXTURE_2D, this.mirrorFbo.tex);
                gl.generateMipmap(gl.TEXTURE_2D);
            } else {
                gl.useProgram(this.progs.water.program);
                gl.bindVertexArray(this.quadVao);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
        }

        // 5. Oil-paint structure-tensor finish to screen
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.mainFbo.tex);
        gl.generateMipmap(gl.TEXTURE_2D);

        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.useProgram(this.progs.finish.program);
        gl.uniform2f(this.progs.finish.u.resolution, this.canvas.width, this.canvas.height);
        gl.bindVertexArray(this.quadVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}
