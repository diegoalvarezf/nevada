/*!
 * snow.js — nieve que cae y se acumula encima de elementos de tu web.
 * Uso:
 *   <script src="snow.js" defer
 *           data-targets=".card, header, .btn"   (dónde se acumula; opcional)
 *           data-flakes="120"                     (cantidad; opcional)
 *           data-toggle="true"></script>          (botón ❄️ para apagarla; opcional)
 * O desde JS:  Snow.start({ targets: '.card', flakes: 120 }); Snow.stop();
 * Respeta prefers-reduced-motion y recuerda la elección del usuario (localStorage).
 */
(() => {
  const script = document.currentScript;
  const KEY = 'snow-enabled';
  const BIN = 3;          // ancho (px) de cada columna del montón
  const MAX_PILE = 14;    // altura máxima del montón (px)
  const MELT = 0.0004;    // px que se derriten por frame

  let canvas, ctx, raf, flakes = [], piles = new Map(), opts, dpr = 1, W = 0, H = 0;

  const rand = (a, b) => a + Math.random() * (b - a);

  function newFlake(top = false) {
    const r = rand(1, 3.2);
    return { x: rand(0, W), y: top ? rand(-H, 0) : rand(-20, -5), r,
             vy: r * 0.35 + rand(0.2, 0.6), sticky: Math.random() < 0.45, sway: rand(0, Math.PI * 2), swaySpd: rand(0.005, 0.02) };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function pileFor(el, width) {
    let p = piles.get(el);
    const n = Math.ceil(width / BIN);
    if (!p || p.length !== n) { p = new Float32Array(n); piles.set(el, p); }
    return p;
  }

  function targets() {
    if (!opts.targets) return [];
    return [...document.querySelectorAll(opts.targets)]
      .map(el => ({ el, r: el.getBoundingClientRect() }))
      .filter(t => t.r.width > 20 && t.r.bottom > 0 && t.r.top < H);
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    const ts = targets();

    // Montones: derretir, suavizar y dibujar
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.shadowColor = 'rgba(0,0,0,0.12)'; ctx.shadowBlur = 3;
    for (const { el, r } of ts) {
      const p = pileFor(el, r.width);
      for (let i = 0; i < p.length; i++) {
        const l = p[i - 1] ?? p[i], rr = p[i + 1] ?? p[i];
        p[i] = Math.max(0, p[i] * 0.7 + (l + rr) * 0.15 - MELT);
      }
      ctx.beginPath();
      ctx.moveTo(r.left, r.top);
      for (let i = 0; i < p.length; i++) ctx.lineTo(r.left + i * BIN + BIN / 2, r.top - p[i]);
      ctx.lineTo(r.right, r.top);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // Copos
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    for (const f of flakes) {
      f.sway += f.swaySpd;
      f.x += Math.sin(f.sway) * 0.4;
      f.y += f.vy;
      let landed = false;
      for (const { el, r } of ts) {
        if (f.x > r.left && f.x < r.right && f.y >= r.top - 8 && f.y <= r.top + 2) {
          const p = pileFor(el, r.width);
          const i = Math.floor((f.x - r.left) / BIN);
          if (f.y >= r.top - p[i] && f.sticky) {
            // reparte el copo entre columnas vecinas; los bordes acumulan menos
            for (let k = -2; k <= 2; k++) {
              const j = i + k;
              if (j < 0 || j >= p.length) continue;
              const edge = Math.min(1, Math.min(j, p.length - 1 - j) / 8 + 0.15);
              p[j] = Math.min(MAX_PILE * edge, p[j] + f.r * (k === 0 ? 1.4 : 0.7));
            }
            landed = true; break;
          }
        }
      }
      if (landed || f.y > H + 5) Object.assign(f, newFlake());
      if (f.x < -5) f.x = W + 5; else if (f.x > W + 5) f.x = -5;
      ctx.moveTo(f.x + f.r, f.y);
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    }
    ctx.fill();
    raf = requestAnimationFrame(frame);
  }

  function start(o = {}) {
    stop();
    opts = { flakes: 120, targets: '', ...o };
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483646' });
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
    flakes = Array.from({ length: opts.flakes }, () => newFlake(true));
    addEventListener('resize', resize);
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    canvas?.remove(); canvas = null; piles.clear();
  }

  // Pausa cuando la pestaña no está visible
  document.addEventListener('visibilitychange', () => {
    if (!canvas) return;
    if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(frame);
  });

  function addToggle(cfg) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '❄️';
    Object.assign(b.style, {
      position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483647',
      width: '44px', height: '44px', borderRadius: '50%', border: '1px solid rgba(255,255,255,.3)',
      background: 'rgba(20,30,50,.6)', backdropFilter: 'blur(6px)', fontSize: '20px', cursor: 'pointer',
    });
    const sync = on => { b.setAttribute('aria-pressed', on); b.title = b.ariaLabel = on ? 'Quitar nieve' : 'Poner nieve'; b.style.opacity = on ? 1 : .55; };
    b.onclick = () => {
      const on = !canvas;
      on ? start(cfg) : stop();
      localStorage.setItem(KEY, on ? '1' : '0');
      sync(on);
    };
    document.body.appendChild(b);
    return sync;
  }

  window.Snow = { start, stop };

  // Autoarranque si se carga con data-atributos
  if (script && script.dataset) {
    const cfg = { targets: script.dataset.targets || '', flakes: +script.dataset.flakes || 120 };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saved = localStorage.getItem(KEY);
    const on = saved ? saved === '1' : !reduced;
    const boot = () => {
      const sync = script.dataset.toggle !== 'false' ? addToggle(cfg) : null;
      if (on) start(cfg);
      sync?.(on);
    };
    document.readyState === 'loading' ? addEventListener('DOMContentLoaded', boot) : boot();
  }
})();
