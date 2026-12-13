// Orchestrates film screening -> seamless WebGL2 3D interactive Martinaise handoff.
import { MartinaiseEngine, PRESETS, BOUNDS } from './engine.js';

const FILMS = {
    trailer: {
        src: 'media/martinaise-trailer.mp4',
        track: 'media/captions-trailer.vtt',
        label: '多镜头预告片 · 20s',
        switchLabel: '切换 18s 一镜到底',
        durationText: '00:20',
    },
    onetake: {
        src: 'media/martinaise-onetake.mp4',
        track: 'media/captions-onetake.vtt',
        label: '一镜到底摇臂 · 18s',
        switchLabel: '切换 20s 预告片',
        durationText: '00:18',
    },
};

const QUALITIES = [
    { key: 'balanced', label: '画质 · 标准', scale: 1.0 },
    { key: 'high',     label: '画质 · 高清', scale: 1.35 },
    { key: 'eco',      label: '画质 · 节能', scale: 0.75 },
];

const $ = (id) => document.getElementById(id);

const canvas = $('scene-canvas');
const cinemaLayer = $('cinema-layer');
const openingPoster = $('opening-poster');
const video = $('film-video');
const videoSource = $('video-source');
const videoTrack = $('video-track');
const introCurtain = $('intro-curtain');
const filmHud = $('film-hud');
const filmSeek = $('film-seek');
const filmTime = $('film-time');
const sceneUi = $('scene-ui');
const sceneHint = $('scene-hint');
const camReadout = $('cam-readout');
const preloadLabel = $('preload-label');
const statusDot = document.querySelector('.status-dot');
const liveStatus = $('live-status');
const ambientAudio = $('ambient-audio');
const aboutDialog = $('about-dialog');
const btnShowHud = $('btn-show-hud');
const webglFallback = $('webgl-fallback');
const webglFallbackText = $('webgl-fallback-text');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let mode = 'intro'; // 'intro' | 'film' | 'scene'
let activeCut = 'trailer';
let qualityIdx = 0;
let engine = null;
let engineInitPromise = null;
let engineError = null;
let rafId = 0;
let lastTs = 0;
let worldClock = 6.0;
let motionPaused = false;
let hudHidden = false;
let idleTimer = 0;
let hintTimer = 0;

// Smooth damped camera state + target
const cam = { ...PRESETS.hero };
const target = { ...PRESETS.hero };
let glide = null; // { from, to, t, dur }
const keys = new Set();

function announce(msg) {
    liveStatus.textContent = '';
    requestAnimationFrame(() => { liveStatus.textContent = msg; });
}

function clamp(v, [lo, hi]) {
    return Math.min(hi, Math.max(lo, v));
}

function clampCam(c) {
    c.x = clamp(c.x, BOUNDS.x);
    c.y = clamp(c.y, BOUNDS.y);
    c.z = clamp(c.z, BOUNDS.z);
    c.yaw = clamp(c.yaw, BOUNDS.yaw);
    c.horizon = clamp(c.horizon, BOUNDS.horizon);
}

function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function hideAfterTransition(el) {
    const finish = () => { el.hidden = true; };
    if (el.getAnimations().length === 0) {
        finish();
    } else {
        el.addEventListener('transitionend', finish, { once: true });
    }
}

function startEnginePreload() {
    if (engineInitPromise) return engineInitPromise;
    engineInitPromise = (async () => {
        try {
            const inst = new MartinaiseEngine(canvas);
            await inst.init((pct) => {
                if (pct < 1) {
                    preloadLabel.textContent = `正在后台准备 219,592 面三维港湾与体积云 (${Math.round(pct * 100)}%)…`;
                } else {
                    preloadLabel.textContent = '三维油画场景已就绪 · 影片播完将无缝切换至自由视角';
                    statusDot.classList.add('is-ready');
                }
            });
            engine = inst;
            // Render the exact hero painting immediately onto the canvas behind the film!
            engine.render(cam, worldClock);
        } catch (err) {
            engineError = err;
            console.error(err);
            preloadLabel.textContent = 'WebGL2 不可用，仅提供 1080p 影片播放';
        }
    })();
    return engineInitPromise;
}

function setCut(cutKey, autoplayIfInFilm = false) {
    activeCut = cutKey;
    const cfg = FILMS[cutKey];
    document.querySelectorAll('.cut-btn').forEach((btn) => {
        const active = btn.dataset.cut === cutKey;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
    });
    $('btn-film-switch').textContent = cfg.switchLabel;
    filmTime.textContent = `00:00 / ${cfg.durationText}`;
    filmSeek.value = '0';

    const showCaps = $('btn-film-captions').getAttribute('aria-pressed') === 'true';
    videoSource.src = cfg.src;
    videoTrack.src = cfg.track;
    video.load();
    if (video.textTracks[0]) {
        video.textTracks[0].mode = showCaps ? 'showing' : 'hidden';
    }
    if (autoplayIfInFilm) {
        video.currentTime = 0;
        video.play().catch(() => {});
    }
}

async function startFilm() {
    mode = 'film';
    stopSceneLoop();
    ambientAudio.pause();
    $('btn-ambient-audio').setAttribute('aria-pressed', 'false');

    // Show cinema layer and video cleanly
    cinemaLayer.hidden = false;
    cinemaLayer.inert = false;
    cinemaLayer.classList.remove('is-hidden');

    video.hidden = false;
    openingPoster.hidden = true;
    introCurtain.inert = true;
    introCurtain.classList.add('is-dismissed');
    hideAfterTransition(introCurtain);

    sceneUi.inert = true;
    sceneUi.classList.add('is-hidden');
    sceneUi.hidden = true;
    btnShowHud.hidden = true;
    webglFallback.hidden = true;

    filmHud.hidden = false;
    filmHud.inert = false;
    filmHud.classList.remove('is-idle');

    try {
        video.currentTime = 0;
        await video.play();
        $('btn-film-toggle').textContent = '暂停';
        announce(`开始放映：${FILMS[activeCut].label}`);
    } catch {
        // Fallback if browser blocks unmuted play despite gesture
        video.muted = true;
        $('btn-film-mute').setAttribute('aria-pressed', 'true');
        $('btn-film-mute').textContent = '取消静音';
        await video.play().catch(() => {});
    }
    bumpFilmHudIdle();
}

function bumpFilmHudIdle() {
    clearTimeout(idleTimer);
    filmHud.classList.remove('is-idle');
    if (mode === 'film' && !video.paused) {
        idleTimer = setTimeout(() => filmHud.classList.add('is-idle'), 2800);
    }
}

async function enterScene(fromVideoEnd = false) {
    mode = 'scene';
    clearTimeout(idleTimer);
    video.pause();
    await startEnginePreload();

    if (!engine) {
        webglFallbackText.textContent = engineError
            ? `无法初始化 WebGL2 三维场景（${engineError.message}）。你仍可流畅观看完整 1080p 影片。`
            : '当前浏览器不支持 WebGL2，无法启动实时三维交互场景。';
        webglFallback.hidden = false;
        return;
    }

    // Lock camera at exact Official Title Screen hero painting for seamless video-to-3D dissolve!
    Object.assign(cam, PRESETS.hero);
    Object.assign(target, PRESETS.hero);
    glide = null;
    worldClock = 6.0;
    highlightPreset('hero');

    engine.resize();
    engine.render(cam, worldClock);

    // Dissolve film layer cleanly into live WebGL2 canvas
    cinemaLayer.inert = true;
    cinemaLayer.classList.add('is-hidden');
    hideAfterTransition(cinemaLayer);
    filmHud.inert = true;
    filmHud.hidden = true;

    sceneUi.hidden = false;
    sceneUi.inert = false;
    sceneUi.classList.remove('is-hidden');
    hudHidden = false;
    btnShowHud.hidden = true;

    // Show welcoming control hint briefly
    sceneHint.classList.add('is-visible');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => sceneHint.classList.remove('is-visible'), 6200);

    startSceneLoop();
    announce(fromVideoEnd
        ? '影片放映完毕，已无缝切换至马丁内斯港实时三维场景，可拖拽或使用方向键移动视角。'
        : '已进入马丁内斯港实时三维场景。');
}

function highlightPreset(key) {
    document.querySelectorAll('.preset-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.preset === key);
    });
}

function glideToPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    highlightPreset(key);
    if (reducedMotion.matches) {
        Object.assign(cam, p);
        Object.assign(target, p);
        glide = null;
    } else {
        glide = {
            from: { ...cam },
            to: { ...p },
            t: 0,
            dur: 1.55,
        };
        Object.assign(target, p);
    }
    announce(`视角切换至：${p.label}`);
}

function startSceneLoop() {
    if (rafId) return;
    lastTs = performance.now();
    const tick = (now) => {
        rafId = requestAnimationFrame(tick);
        if (mode !== 'scene' || !engine) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        if (!motionPaused) {
            worldClock += dt;
        }

        // Keyboard flight
        if (keys.size > 0 && document.activeElement !== aboutDialog && !aboutDialog.open) {
            glide = null;
            const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 13.5 : 7.5;
            const step = speed * dt;
            const fwdX = Math.sin(target.yaw), fwdZ = Math.cos(target.yaw);
            const rightX = Math.cos(target.yaw), rightZ = -Math.sin(target.yaw);
            if (keys.has('KeyW') || keys.has('ArrowUp'))    { target.x += fwdX * step;   target.z += fwdZ * step; }
            if (keys.has('KeyS') || keys.has('ArrowDown'))  { target.x -= fwdX * step;   target.z -= fwdZ * step; }
            if (keys.has('KeyD') || keys.has('ArrowRight')) { target.x += rightX * step; target.z += rightZ * step; }
            if (keys.has('KeyA') || keys.has('ArrowLeft'))  { target.x -= rightX * step; target.z -= rightZ * step; }
            if (keys.has('KeyE')) target.y += step * 0.65;
            if (keys.has('KeyQ')) target.y -= step * 0.65;
            clampCam(target);
        }

        if (glide) {
            glide.t += dt;
            const u = Math.min(1, glide.t / glide.dur);
            // Smooth C2 quintic ease
            const k = u * u * u * (u * (u * 6 - 15) + 10);
            for (const prop of ['x', 'y', 'z', 'yaw', 'horizon']) {
                cam[prop] = glide.from[prop] + (glide.to[prop] - glide.from[prop]) * k;
            }
            if (u >= 1) glide = null;
        } else {
            const alpha = reducedMotion.matches ? 1.0 : 1.0 - Math.exp(-8.5 * dt);
            for (const prop of ['x', 'y', 'z', 'yaw', 'horizon']) {
                cam[prop] += (target[prop] - cam[prop]) * alpha;
            }
        }

        engine.render(cam, worldClock);
        const hdg = (cam.yaw * 180 / Math.PI).toFixed(1);
        camReadout.textContent = `ALT ${cam.y.toFixed(1)}m · HDG ${cam.yaw >= 0 ? '+' : ''}${hdg}°`;
    };
    rafId = requestAnimationFrame(tick);
}

function stopSceneLoop() {
    if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
    }
}

// --- Pointer & Touch Controls on WebGL2 Canvas ---
const pointers = new Map();
let lastPinchDist = 0;
let lastMid = null;
let dragMode = 'look'; // 'look' | 'pan'

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'scene') return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    glide = null;
    dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'look';
    canvas.classList.add('is-dragging');
    if (pointers.size === 2) {
        const pts = [...pointers.values()];
        lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        lastMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
    }
});

canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || mode !== 'scene') return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
        if (dragMode === 'pan') {
            const rightX = Math.cos(target.yaw), rightZ = -Math.sin(target.yaw);
            target.x -= rightX * dx * 0.042;
            target.z -= rightZ * dx * 0.042;
            target.y += dy * 0.032;
        } else {
            target.yaw -= dx * 0.00145;
            target.horizon += dy * 0.24;
        }
        clampCam(target);
    } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        if (lastPinchDist > 0) {
            const dolly = (dist - lastPinchDist) * 0.065;
            target.x += Math.sin(target.yaw) * dolly;
            target.z += Math.cos(target.yaw) * dolly;
        }
        if (lastMid) {
            const mdx = mid.x - lastMid.x, mdy = mid.y - lastMid.y;
            const rightX = Math.cos(target.yaw), rightZ = -Math.sin(target.yaw);
            target.x -= rightX * mdx * 0.038;
            target.z -= rightZ * mdx * 0.038;
            target.y += mdy * 0.028;
        }
        lastPinchDist = dist;
        lastMid = mid;
        clampCam(target);
    }
});

function releasePointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) {
        lastPinchDist = 0;
        lastMid = null;
    }
    if (pointers.size === 0) canvas.classList.remove('is-dragging');
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener('wheel', (e) => {
    if (mode !== 'scene') return;
    e.preventDefault();
    glide = null;
    const step = -Math.sign(e.deltaY) * Math.min(3.2, Math.abs(e.deltaY) * 0.018);
    target.x += Math.sin(target.yaw) * step;
    target.z += Math.cos(target.yaw) * step;
    clampCam(target);
}, { passive: false });

canvas.addEventListener('dblclick', () => {
    if (mode === 'scene') glideToPreset('hero');
});

// --- Keyboard Shortcuts ---
window.addEventListener('keydown', (e) => {
    if (aboutDialog.open) return;
    if (mode === 'scene') {
        keys.add(e.code);
        if (e.code === 'KeyR') glideToPreset('hero');
        if (e.code === 'KeyH') toggleHud();
        if (e.code === 'Space' && document.activeElement === canvas) {
            e.preventDefault();
            toggleMotion();
        }
    } else if (mode === 'film') {
        if (e.code === 'Space' && document.activeElement.tagName !== 'BUTTON') {
            e.preventDefault();
            toggleFilmPlayback();
        }
    }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// --- UI Button Wiring ---
document.querySelectorAll('.cut-btn').forEach((btn) => {
    btn.addEventListener('click', () => setCut(btn.dataset.cut, false));
});

$('btn-play-film').addEventListener('click', () => startFilm());
$('btn-skip-intro').addEventListener('click', () => enterScene(false));
$('btn-film-skip').addEventListener('click', () => enterScene(false));
$('btn-replay-film').addEventListener('click', () => startFilm());
$('btn-fallback-replay').addEventListener('click', () => startFilm());

function toggleFilmPlayback() {
    if (video.paused) {
        video.play().catch(() => {});
        $('btn-film-toggle').textContent = '暂停';
    } else {
        video.pause();
        $('btn-film-toggle').textContent = '继续';
    }
    bumpFilmHudIdle();
}

$('btn-film-toggle').addEventListener('click', toggleFilmPlayback);

$('btn-film-mute').addEventListener('click', () => {
    video.muted = !video.muted;
    $('btn-film-mute').setAttribute('aria-pressed', String(video.muted));
    $('btn-film-mute').textContent = video.muted ? '取消静音' : '静音';
    bumpFilmHudIdle();
});

$('btn-film-captions').addEventListener('click', () => {
    const btn = $('btn-film-captions');
    const next = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(next));
    if (video.textTracks[0]) {
        video.textTracks[0].mode = next ? 'showing' : 'hidden';
    }
    bumpFilmHudIdle();
});

$('btn-film-switch').addEventListener('click', () => {
    setCut(activeCut === 'trailer' ? 'onetake' : 'trailer', true);
    $('btn-film-toggle').textContent = '暂停';
    bumpFilmHudIdle();
});

filmSeek.addEventListener('input', () => {
    if (video.duration) {
        video.currentTime = (Number(filmSeek.value) / 1000) * video.duration;
    }
    bumpFilmHudIdle();
});

video.addEventListener('timeupdate', () => {
    if (!video.duration) return;
    filmSeek.value = String(Math.round((video.currentTime / video.duration) * 1000));
    filmTime.textContent = `${fmtTime(video.currentTime)} / ${fmtTime(video.duration)}`;
});

video.addEventListener('ended', () => {
    if (mode === 'film') enterScene(true);
});

cinemaLayer.addEventListener('pointermove', bumpFilmHudIdle);
cinemaLayer.addEventListener('pointerdown', bumpFilmHudIdle);

// Scene HUD buttons
document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => glideToPreset(btn.dataset.preset));
});

$('btn-ambient-audio').addEventListener('click', async () => {
    const btn = $('btn-ambient-audio');
    if (ambientAudio.paused) {
        ambientAudio.volume = 0.72;
        await ambientAudio.play().catch(() => {});
        btn.setAttribute('aria-pressed', 'true');
        announce('已开启马丁内斯港湾环境原声');
    } else {
        ambientAudio.pause();
        btn.setAttribute('aria-pressed', 'false');
        announce('已关闭港湾环境原声');
    }
});

function toggleMotion() {
    motionPaused = !motionPaused;
    $('btn-motion-toggle').textContent = motionPaused ? '继续动态' : '暂停动态';
    announce(motionPaused ? '已暂停云层、水波与空艇动态' : '已恢复场景动态');
}
$('btn-motion-toggle').addEventListener('click', toggleMotion);

$('btn-quality').addEventListener('click', () => {
    qualityIdx = (qualityIdx + 1) % QUALITIES.length;
    const q = QUALITIES[qualityIdx];
    $('btn-quality').textContent = q.label;
    engine?.setQuality(q.scale);
    announce(`渲染精度切换为：${q.label}`);
});

function toggleHud() {
    hudHidden = !hudHidden;
    sceneUi.classList.toggle('is-hidden', hudHidden);
    sceneUi.inert = hudHidden;
    btnShowHud.hidden = !hudHidden;
}
$('btn-hide-hud').addEventListener('click', toggleHud);
btnShowHud.addEventListener('click', toggleHud);

$('btn-about').addEventListener('click', () => aboutDialog.showModal());
// Backdrop click light-dismiss fallback for browsers without native closedby="any"
aboutDialog.addEventListener('click', (e) => {
    if (e.target === aboutDialog) aboutDialog.close();
});

new ResizeObserver(() => engine?.resize()).observe(canvas);

// Kick off background WebGL2 preloading immediately on page open!
setCut('trailer', false);
startEnginePreload();
