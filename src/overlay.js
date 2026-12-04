// Nevada — overlay: copos, montones sobre ventanas y suelo, y su física.
'use strict';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

const BIN = 4;               // ancho (px) de cada columna de un montón
const REPOSE = 1.4;          // desnivel máximo entre columnas (ángulo de reposo)
const WINDOW_MAX = 18;       // altura máxima sobre una ventana
const GROUND_MAX = 46;       // altura máxima abajo de la pantalla
const GRAVITY = 0.16;

const MODES = {
  snow:    { colors: ['#ffffff'], pile: '#f7faff', edge: 'rgba(150,175,210,0.55)', size: [1.1, 3.2], speed: [0.45, 1.25], shape: 'dot' },
  leaves:  { colors: ['#d9822b', '#b5541c', '#e6b13a', '#9a3f1c'], pile: '#b8642a', edge: 'rgba(90,40,10,0.5)', size: [4, 7], speed: [0.9, 1.7], shape: 'leaf' },
  blossom: { colors: ['#ffd1dc', '#ffb7c9', '#fff0f4'], pile: '#ffc8d6', edge: 'rgba(200,110,140,0.45)', size: [2.6, 4.4], speed: [0.5, 1.1], shape: 'petal' },
};

let settings = null;
let mode = MODES.snow;
let W = 0, H = 0, dpr = 1;
let origin = { x: 0, y: 0 };
let groundY = 0;

let flakes = [];
let debris = [];             // trozos que caen (nieve que resbala, salpicaduras)
let ground = null;
const piles = new Map();     // id de ventana -> montón
let order = [];              // ventanas en local, de delante hacia atrás
let cursor = null, prevCursor = null;
let paused = false;
let raf = 0, last = 0;

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// ---------- copos ----------
function newFlake(anywhere = false) {
  const r = rand(...mode.size);
  const depth = (r - mode.size[0]) / (mode.size[1] - mode.size[0]); // 0 = lejos, 1 = cerca
  return {
    x: rand(-20, W + 20),
    y: anywhere ? rand(-H, H) : rand(-40, -6),
    r,
    vy: rand(...mode.speed) * (0.6 + depth * 0.6),
    sway: rand(0, Math.PI * 2),
    swaySpd: rand(0.006, 0.022),
    swayAmp: rand(0.2, 0.7),
    rot: rand(0, Math.PI * 2),
    rotSpd: rand(-0.04, 0.04),
    color: pick(mode.colors),
    alpha: 0.55 + depth * 0.45,
    sticky: Math.random() < 0.8,    // algunos pasan por delante de las ventanas
  };
}

function targetFlakes() {
  const area = (W * H) / (1512 * 950);
  return Math.round(((settings?.intensity ?? 50) / 100) * 420 * Math.max(0.4, area));
}

function syncFlakeCount() {
  const n = targetFlakes();
  while (flakes.length < n) flakes.push(newFlake(true));
  if (flakes.length > n) flakes.length = n;
}

// ---------- montones ----------
function makePile(x, y, w, max) {
  const n = Math.max(1, Math.ceil(w / BIN));
  // Ondulación suave y estable para que el montón no quede plano como un bloque.
  const shape = new Float32Array(n);
  const ph = [rand(0, 6.28), rand(0, 6.28), rand(0, 6.28)];
  for (let i = 0; i < n; i++) {
    const t = (i * BIN) / 100;
    shape[i] = 0.78 + 0.1 * Math.sin(t * 1.3 + ph[0]) + 0.08 * Math.sin(t * 2.9 + ph[1]) + 0.04 * Math.sin(t * 6.1 + ph[2]);
  }
  return { x, y, w, n, max, shape, h: new Float32Array(n), exposed: new Uint8Array(n).fill(1) };
}

// Altura máxima por columna: baja hacia los bordes (esquinas redondeadas y talud).
function cap(p, i) {
  if (p.decor) return p.max * p.shape[i]; // pisos del árbol: estrechos, casi planos
  const fromEdge = Math.min(i, p.n - 1 - i) * BIN;
  const taper = Math.min(1, fromEdge / (p.max * 2.4) + 0.06);
  return p.max * p.shape[i] * Math.sqrt(taper); // hombro redondeado
}

function deposit(p, i, amount) {
  for (let k = -1; k <= 1; k++) {
    const j = i + k;
    if (j < 0 || j >= p.n) continue;
    p.h[j] = Math.min(cap(p, j), p.h[j] + amount * (k === 0 ? 0.5 : 0.25));
  }
}

function slump(p) {
  const h = p.h;
  for (let i = 0; i < p.n - 1; i++) {
    const d = h[i] - h[i + 1];
    if (d > REPOSE) { const m = (d - REPOSE) * 0.3; h[i] -= m; h[i + 1] += m; }
    else if (d < -REPOSE) { const m = (-d - REPOSE) * 0.3; h[i] += m; h[i + 1] -= m; }
  }
  // difusión ligera: superficie suave sin perder nieve
  let prev = h[0];
  for (let i = 1; i < p.n - 1; i++) {
    const cur = h[i];
    h[i] = cur * 0.9 + (prev + h[i + 1]) * 0.05;
    prev = cur;
  }
}

// Convierte la nieve de un montón en trozos que caen (ventana movida o cerrada).
function shed(p, push = 0) {
  const vx0 = Math.max(-1.5, Math.min(1.5, push * 0.02));
  for (let i = 0; i < p.n; i += 2) {
    const m = p.h[i] + (p.h[i + 1] ?? 0);
    if (m < 0.4 || !p.exposed[i]) continue;
    debris.push({
      x: p.x + i * BIN + BIN + rand(-1.5, 1.5),
      y: p.y - p.h[i] * rand(0.2, 0.8),
      vx: vx0 + rand(-0.3, 0.3),
      vy: rand(-0.4, 0.3),
      m,
      r: Math.min(4.5, 1.2 + m * 0.2),
      color: mode.pile,
    });
  }
  if (debris.length > 3000) debris.splice(0, debris.length - 3000);
}

function canAccumulate(isGround) {
  const a = settings?.accumulate ?? 'all';
  return a === 'all' || (isGround ? a === 'ground' : a === 'windows');
}

// ¿Está el punto tapado por alguna ventana que está delante de la de índice k?
function covered(px, py, k) {
  for (let j = 0; j < k; j++) {
    const o = order[j];
    if (px >= o.x && px < o.x + o.w && py >= o.y && py < o.y + o.h) return true;
  }
  return false;
}

function computeExposure() {
  order.forEach((w, k) => {
    const p = piles.get(w.id);
    if (!p) return;
    for (let i = 0; i < p.n; i++) {
      const px = p.x + i * BIN + BIN / 2;
      p.exposed[i] = px >= 0 && px <= W && !covered(px, p.y - 1, k) ? 1 : 0;
    }
  });
  if (ground) {
    for (let i = 0; i < ground.n; i++) {
      ground.exposed[i] = covered(i * BIN + BIN / 2, groundY - 2, order.length) ? 0 : 1;
    }
  }
}

function onWindows(list) {
  const seen = new Set();
  order = [];
  for (const g of list) {
    const w = { id: g.id, x: g.x - origin.x, y: g.y - origin.y, w: g.w, h: g.h };
    if (w.x + w.w < 0 || w.x > W || w.y > H || w.y + w.h < 0) continue; // otra pantalla
    order.push(w);
    seen.add(w.id);
    let p = piles.get(w.id);
    if (p && (Math.abs(p.x - w.x) > 1 || Math.abs(p.y - w.y) > 1 || Math.abs(p.w - w.w) > 1)) {
      shed(p, w.x - p.x);           // la ventana se ha movido: la nieve resbala
      p = null;
    }
    if (!p) piles.set(w.id, makePile(w.x, w.y, w.w, WINDOW_MAX));
  }
  for (const [id, p] of piles) {
    if (String(id).startsWith('decor:')) continue;      // el árbol no es una ventana
    if (!seen.has(id)) { shed(p); piles.delete(id); }  // cerrada o minimizada: cae
  }
  computeExposure();
}

// Busca la superficie (ventana o suelo) que cruza algo que baja de y0 a y1 en x.
function findLanding(x, y0, y1, sticky) {
  if (canAccumulate(false) && sticky) {
    for (const w of order) {
      if (x < w.x || x >= w.x + w.w) continue;
      const p = piles.get(w.id);
      const i = Math.floor((x - p.x) / BIN);
      if (i < 0 || i >= p.n || !p.exposed[i]) continue;
      const s = p.y - p.h[i];
      if (y1 >= s && y0 <= s + 3) return { p, i };
    }
  }
  // El árbol está abajo, como el suelo: recoge también lo que pasa por delante de las ventanas
  if (canAccumulate(false)) {
    const onDecor = decorLanding(x, y0, y1);
    if (onDecor) return onDecor;
  }
  if (ground && canAccumulate(true)) {
    const i = Math.floor(x / BIN);
    if (i >= 0 && i < ground.n && ground.exposed[i]) {
      const s = groundY - ground.h[i];
      if (y1 >= s && y0 <= s + 6) return { p: ground, i };
    }
  }
  return null;
}

// ---------- cursor ----------
function pushWithCursor() {
  if (!cursor || !prevCursor || !settings?.cursor) return;
  const cx = cursor.x - origin.x, cy = cursor.y - origin.y;
  const speed = Math.hypot(cursor.x - prevCursor.x, cursor.y - prevCursor.y);
  if (speed < 1.5) return;
  const R = 26;
  const dir = Math.sign(cursor.x - prevCursor.x) || 1;
  const all = ground ? [...piles.values(), ground] : [...piles.values()];
  for (const p of all) {
    const baseY = p === ground ? groundY : p.y;
    if (cy < baseY - p.max - R || cy > baseY + 4) continue;
    const i0 = Math.max(0, Math.floor((cx - R - p.x) / BIN));
    const i1 = Math.min(p.n - 1, Math.ceil((cx + R - p.x) / BIN));
    for (let i = i0; i <= i1; i++) {
      if (!p.exposed[i] || p.h[i] < 0.3) continue;
      const px = p.x + i * BIN + BIN / 2;
      const d = Math.hypot(px - cx, baseY - p.h[i] - cy);
      if (d > R) continue;
      const take = p.h[i] * 0.55 * (1 - d / R);
      p.h[i] -= take;
      if (Math.random() < 0.6) {
        debris.push({
          x: px, y: baseY - p.h[i] - 2,
          vx: dir * rand(0.5, 2.5) + (px - cx) * 0.05,
          vy: -rand(1, 3.2) * Math.min(1.5, speed / 12),
          m: take, r: rand(0.8, 2), color: mode.pile,
        });
      }
    }
  }
}

// ---------- bucle ----------
function step(dt) {
  const melt = settings?.melt ? 0.00025 * dt : 0;

  for (const f of flakes) {
    const y0 = f.y;
    f.sway += f.swaySpd * dt;
    f.rot += f.rotSpd * dt;
    f.x += Math.sin(f.sway) * f.swayAmp * dt;
    f.y += f.vy * dt;
    const hit = findLanding(f.x, y0, f.y, f.sticky);
    if (hit) {
      // Las superficies estrechas (los pisos del árbol) reciben pocos copos: cada uno cuenta más
      const boost = Math.min(6, Math.max(1, 160 / hit.p.w));
      deposit(hit.p, hit.i, (mode.shape === 'dot' ? f.r * 3 : f.r * 1.6) * boost);
      Object.assign(f, newFlake());
    } else if (f.y > H + 10) {
      Object.assign(f, newFlake());
    }
    if (f.x < -30) f.x = W + 20; else if (f.x > W + 30) f.x = -20;
  }

  for (let k = debris.length - 1; k >= 0; k--) {
    const d = debris[k];
    const y0 = d.y;
    d.vy += GRAVITY * dt;
    d.vx *= 0.985;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    if (d.life !== undefined) {               // polvo: solo se desvanece
      if ((d.life -= dt) <= 0) debris.splice(k, 1);
      continue;
    }
    const hit = d.vy > 0 ? findLanding(d.x, y0, d.y, true) : null;
    if (hit) {
      deposit(hit.p, hit.i, d.m);
      debris.splice(k, 1);
      if (d.m > 3 && debris.length < 3000) {   // el trozo revienta en polvo
        for (let q = 0; q < 4; q++) {
          debris.push({ x: d.x, y: d.y - 1, vx: rand(-1.2, 1.2), vy: -rand(0.6, 1.8), m: 0, r: rand(0.6, 1.2), color: mode.pile, life: rand(18, 34) });
        }
      }
    }
    else if (d.y > H + 10 || d.x < -50 || d.x > W + 50) debris.splice(k, 1);
  }

  const all = ground ? [...piles.values(), ground] : [...piles.values()];
  for (const p of all) {
    slump(p);
    for (let i = 0; i < p.n; i++) {
      if (melt) p.h[i] = Math.max(0, p.h[i] - melt * (p === ground ? 0.6 : 1));
      const c = cap(p, i);
      if (p.h[i] > c) p.h[i] = c;
    }
    // lo que rebosa por los bordes de una ventana cae (en el árbol, no: son pisos estrechos)
    if (p !== ground && !p.decor) {
      for (const i of [0, p.n - 1]) {
        if (p.h[i] > 0.8 && p.exposed[i] && Math.random() < 0.02) {
          const m = p.h[i] * 0.6;
          p.h[i] -= m;
          debris.push({ x: p.x + (i === 0 ? -1 : p.w + 1), y: p.y - 1, vx: i === 0 ? -0.3 : 0.3, vy: 0, m, r: 1.5, color: mode.pile });
        }
      }
    }
  }
  decorStep(dt);
  pushWithCursor();
  prevCursor = cursor;
}

// sprite suave para los copos
const sprite = document.createElement('canvas');
sprite.width = sprite.height = 32;
{
  const g = sprite.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
}

function drawPile(p, baseY) {
  let any = false;
  for (let i = 0; i < p.n; i++) if (p.exposed[i] && p.h[i] > 0.3) { any = true; break; }
  if (!any) return;
  ctx.beginPath();
  ctx.moveTo(p.x, baseY);
  for (let i = 0; i < p.n; i++) {
    const h = p.exposed[i] ? p.h[i] : 0;
    ctx.lineTo(p.x + i * BIN + BIN / 2, baseY - h);
  }
  ctx.lineTo(p.x + p.w, baseY);
  ctx.closePath();
  ctx.fillStyle = mode.pile;
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = mode.edge;
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = (settings?.opacity ?? 100) / 100;

  decorDrawBack();
  for (const p of piles.values()) drawPile(p, p.y);
  if (ground) drawPile(ground, groundY);

  for (const d of debris) {
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const base = ctx.globalAlpha;
  for (const f of flakes) {
    ctx.globalAlpha = base * f.alpha;
    if (mode.shape === 'dot') {
      const s = f.r * 2.6;
      ctx.drawImage(sprite, f.x - s / 2, f.y - s / 2, s, s);
    } else {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.scale(1, Math.abs(Math.cos(f.rot * 1.7)) * 0.7 + 0.3); // gira en el aire
      ctx.fillStyle = f.color;
      ctx.beginPath();
      if (mode.shape === 'leaf') {
        ctx.ellipse(0, 0, f.r, f.r * 0.5, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(0, 0, f.r, f.r * 0.7, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = base;
  decorDrawFront();
  ctx.globalAlpha = 1;
}

function loop(now) {
  const dt = last ? Math.min(3, (now - last) / 16.667) : 1;
  last = now;
  step(dt);
  draw();
  raf = requestAnimationFrame(loop);
}

function start() {
  cancelAnimationFrame(raf);
  last = 0;
  if (!paused && settings) raf = requestAnimationFrame(loop);
}

function resize() {
  dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function clearAll() {
  piles.forEach((p) => p.h.fill(0));
  if (ground) ground.h.fill(0);
  debris = [];
}

// ---------- mensajes del proceso principal ----------
window.nevada.on('config', (cfg) => {
  const modeChanged = settings && cfg.settings.mode !== settings.mode;
  const decorChanged = !settings || !!cfg.settings.decor !== !!settings.decor;
  settings = cfg.settings;
  mode = MODES[settings.mode] || MODES.snow;
  origin = { x: cfg.bounds.x, y: cfg.bounds.y };
  const sizeChanged = W !== cfg.bounds.width || H !== cfg.bounds.height;
  W = cfg.bounds.width;
  H = cfg.bounds.height;
  groundY = cfg.workArea.y + cfg.workArea.height - cfg.bounds.y;
  if (sizeChanged) resize();
  if (!ground || sizeChanged) ground = makePile(0, groundY, W, GROUND_MAX);
  if (modeChanged) { clearAll(); flakes = []; }
  if (decorChanged || sizeChanged) decorLayout(cfg.primary !== false);
  syncFlakeCount();
  computeExposure();
  start();
});

window.nevada.on('windows', onWindows);
window.nevada.on('cursor', (p) => { cursor = p; });
window.nevada.on('command', (cmd) => { if (cmd === 'clear') clearAll(); });
window.nevada.on('pause', (v) => { paused = v; start(); });
window.addEventListener('resize', () => {
  W = window.innerWidth || W;
  H = window.innerHeight || H;
  resize();
});
