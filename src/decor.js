// Nevada — decoración navideña (opcional, apagada por defecto).
// Un árbol pixelado con luces plantado en la nieve de abajo, cuyos pisos acumulan
// nieve como una ventana más, y el trineo de Papá Noel cruzando de vez en cuando
// y soltando nieve que cae y se acumula.
// Se carga antes que overlay.js y usa su estado (W, H, groundY, piles, debris…).
'use strict';

const DECOR_PX = 6; // tamaño del "píxel" del árbol
const SLEIGH_PX = 4; // y del trineo

// g = rama, t = tronco, * = estrella
const TREE = [
  '     *     ',
  '    ggg    ',
  '   ggggg   ',
  '    ggg    ',
  '   ggggg   ',
  '  ggggggg  ',
  '   ggggg   ',
  '  ggggggg  ',
  ' ggggggggg ',
  'ggggggggggg',
  '    ttt    ',
  '    ttt    ',
];
const TREE_TIERS = [1, 3, 6]; // filas cuyo borde de arriba recoge nieve

// Mirando a la izquierda: renos delante, trineo detrás
const SLEIGH = [
  '..............rr...',
  '.............rrrr..',
  '.............kwww..',
  '.............wwww..',
  '..........RRRRRRR..',
  '..........RRRRRRRR.',
  '...........RRRRRR..',
  '..........y.....y..',
  '.........yyyyyyyyyy',
];
const DEER = [
  'b.b......',
  '.b.......',
  '.bb......',
  'nbb......',
  '..bbbbbb.',
  '..bbbbbbb',
  '..b.b.b.b',
  '..b.b.b.b',
];
const PALETTE = {
  g: '#1f7a3d', t: '#6b3f1d', '*': '#ffd84a',
  r: '#d8343a', R: '#c0282d', w: '#f5f5f5', k: '#f2c19b', y: '#e6b13a',
  b: '#8a5a2b', n: '#ff3a3a',
};
const LIGHT_COLORS = ['#ff4d4d', '#ffd84a', '#4dd2ff', '#ff7ad9', '#7dff6b'];

const decor = {
  tree: null,      // { x, y, lights: [{cx, cy, c}] }
  sleigh: null,    // { x, t } mientras cruza
  nextSleigh: 0,   // ms (performance.now) del próximo cruce
  clock: 0,
};

function decorOn() {
  return !!settings?.decor;
}

// Coloca el árbol (a la derecha, sobre la nieve de abajo) y crea sus superficies.
function decorLayout(isPrimary) {
  decorClear();
  if (!decorOn() || !isPrimary) return;
  const w = TREE[0].length * DECOR_PX;
  const h = TREE.length * DECOR_PX;
  const x = Math.round(W - 150 - w);
  const y = Math.round(groundY - h);
  const lights = [];
  TREE.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === 'g' && r > 1 && Math.random() < 0.22) {
      lights.push({ cx: c, cy: r, c: LIGHT_COLORS[lights.length % LIGHT_COLORS.length], phase: Math.random() * 6 });
    }
  }));
  decor.tree = { x, y, lights };
  // Cada piso es un montón como el de una ventana: acumula, se aparta con el ratón y se derrite
  TREE_TIERS.forEach((r, k) => {
    const row = TREE[r];
    const first = row.indexOf('g');
    const width = row.lastIndexOf('g') - first + 1;
    // Un poco más ancho que el piso, para que la nieve asome por los lados de las ramas
    const p = makePile(x + first * DECOR_PX - 4, y + r * DECOR_PX, width * DECOR_PX + 8, 4.5);
    p.decor = true;
    piles.set(`decor:tree:${k}`, p);
  });
  if (!decor.nextSleigh) decor.nextSleigh = performance.now() + 8000; // el primero, enseguida
}

function decorClear() {
  for (const id of [...piles.keys()]) if (String(id).startsWith('decor:')) piles.delete(id);
  decor.tree = null;
}

// Superficies de la decoración donde puede caer algo (además de las ventanas).
function decorLanding(x, y0, y1) {
  if (!decor.tree) return null;
  for (const [id, p] of piles) {
    if (!String(id).startsWith('decor:')) continue;
    if (x < p.x || x >= p.x + p.w) continue;
    const i = Math.floor((x - p.x) / BIN);
    if (i < 0 || i >= p.n) continue;
    const s = p.y - p.h[i];
    if (y1 >= s && y0 <= s + 3) return { p, i };
  }
  return null;
}

function decorStep(dt) {
  decor.clock += dt;
  if (!decorOn()) { decor.sleigh = null; return; }
  const now = performance.now();
  // El árbol está "fuera", delante de todo: aunque una ventana le quite los copos,
  // se va cubriendo poco a poco con su propia nevada (solo en modo nieve)
  if (decor.tree && mode === MODES.snow) {
    for (const [id, p] of piles) {
      if (String(id).startsWith('decor:')) deposit(p, (Math.random() * p.n) | 0, 0.03 * dt);
    }
  }
  if (!decor.sleigh && decor.nextSleigh && now >= decor.nextSleigh) {
    decor.sleigh = { x: W + 40, t: 0 };
  }
  const s = decor.sleigh;
  if (!s) return;
  s.t += dt;
  s.x -= 2.4 * dt;
  // Va soltando nieve por detrás, que cae y se acumula donde aterriza
  if (Math.random() < 0.18 * dt && debris.length < 3000) {
    const sy = sleighY(s);
    debris.push({
      x: sleighX(s) + SLEIGH[0].length * SLEIGH_PX * 0.75, y: sy + SLEIGH.length * SLEIGH_PX,
      vx: rand(0.2, 0.9), vy: rand(0, 0.6), m: rand(1.2, 2.4), r: rand(1, 1.8), color: mode.pile,
    });
  }
  if (s.x < -(SLEIGH[0].length + DEER[0].length * 2 + 8) * SLEIGH_PX) {
    decor.sleigh = null;
    decor.nextSleigh = now + rand(180, 360) * 1000; // cada 3-6 minutos
  }
}

function sleighY(s) {
  return H * 0.14 + Math.sin(s.t * 0.05) * 10;
}

// Posiciones en x: primer reno, segundo reno y trineo
function deer2X(s) {
  return s.x + (DEER[0].length + 2) * SLEIGH_PX;
}
function sleighX(s) {
  return deer2X(s) + (DEER[0].length - 3) * SLEIGH_PX;
}

function drawSprite(rows, x, y, px, colorOf) {
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const color = colorOf(row[c], c, r);
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + c * px), Math.round(y + r * px), px, px);
    }
  });
}

// Se dibuja antes que los montones, para que la nieve quede encima del árbol.
function decorDrawBack() {
  const tr = decor.tree;
  if (!tr) return;
  drawSprite(TREE, tr.x, tr.y, DECOR_PX, (ch) => PALETTE[ch]);
  // Luces que parpadean despacio
  for (const l of tr.lights) {
    const on = Math.sin(decor.clock * 0.06 + l.phase) > -0.2;
    if (!on) continue;
    ctx.fillStyle = l.c;
    const s = DECOR_PX - 2;
    ctx.fillRect(tr.x + l.cx * DECOR_PX + 1, tr.y + l.cy * DECOR_PX + 1, s, s);
  }
  // Brillo de la estrella
  const glow = 0.25 + 0.15 * Math.sin(decor.clock * 0.08);
  const sx = tr.x + TREE[0].indexOf('*') * DECOR_PX + DECOR_PX / 2;
  const sy = tr.y + DECOR_PX / 2;
  ctx.fillStyle = `rgba(255, 216, 74, ${glow})`;
  ctx.fillRect(sx - DECOR_PX * 1.5, sy - DECOR_PX * 0.5, DECOR_PX * 3, DECOR_PX);
  ctx.fillRect(sx - DECOR_PX * 0.5, sy - DECOR_PX * 1.5, DECOR_PX, DECOR_PX * 3);
}

// El trineo va por delante de todo.
function decorDrawFront() {
  const s = decor.sleigh;
  if (!s) return;
  const px = SLEIGH_PX;
  const y = sleighY(s);
  const legs = Math.floor(s.t / 8) % 2; // patas que trotan
  const deerColor = (ch, c, r) => {
    if (r >= 6 && ((c + legs) % 2 === 0)) return null;
    return PALETTE[ch];
  };
  const deer1 = s.x;
  const deer2 = deer2X(s);
  const sx = sleighX(s);
  drawSprite(DEER, deer1, y + 4, px, deerColor);
  drawSprite(DEER, deer2, y + 2, px, deerColor);
  // Riendas
  ctx.strokeStyle = '#e6b13a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(deer1 + 4 * px, y + 4 + 5 * px);
  ctx.lineTo(sx + 10 * px, y + 5 * px);
  ctx.stroke();
  drawSprite(SLEIGH, sx, y, px, (ch) => PALETTE[ch]);
}
