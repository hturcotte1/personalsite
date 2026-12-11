import { Physarum } from './physarum.js';

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const fontsReady = Promise.race([
  (document.fonts && document.fonts.ready) || Promise.resolve(),
  new Promise((r) => setTimeout(r, 2500)),
]);

/* ───────────────────────── small things ───────────────────────── */

function extras() {
  $$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });

  // Physarum goes dormant when conditions are bad. A hidden tab is bad conditions.
  const title = document.title;
  document.addEventListener('visibilitychange', () => {
    document.title = document.hidden ? `${title} · dormant` : title;
  });

  // For the engineers who open devtools.
  console.log(
    '%cHenry Turcotte%c — I like building things.\n\n%cHello, engineer. You opened the console, which makes you exactly the kind of person Zelcast likes to meet.\n%c→ https://zelcast.com · we’re hiring.\n\n%cThe slime mold is at window.physarum. Try physarum.mutate().',
    'color:#f5b91e;font-weight:bold', 'color:#a9a08a', 'color:#ece5d5', 'color:#f5b91e', 'color:#8c8473'
  );
}

/* ───────────────────────── the organism ───────────────────────── */

function grow() {
  const canvas = $('#dish');
  const name = $('[data-grow]');
  const prose = $('.prose');
  if (!canvas || !name || !Physarum.supported()) return false;

  const small = Math.min(innerWidth, innerHeight) < 600;
  let sim;
  try {
    sim = new Physarum(canvas, {
      density: 0.2,
      maxAgents: small ? 160000 : 360000,
      maxSimPixels: 1.4e6,
      lengthScale: small ? 0.72 : 0.9,
      maskStrength: small ? 0.58 : 0.55,
    });
  } catch (err) {
    console.warn('[physarum] falling back to plain type:', err);
    return false;
  }

  const state = {
    paused: false,
    visible: true,
    oats: [],
    letters: null,
    pointer: null,
    acc: 0,
    last: performance.now(),
    ema: 16,
    frames: 0,
    lastAdapt: 0,
    pregrow: 0,
  };

  const box = () => canvas.getBoundingClientRect();

  /* the letters become food */
  function buildMask() {
    const s = sim.sim;
    if (!s) return;
    const cr = box();
    const c = document.createElement('canvas');
    c.width = s.W;
    c.height = s.H;
    const ctx = c.getContext('2d');
    const cs = getComputedStyle(name);
    const px = parseFloat(cs.fontSize) * s.scale;
    ctx.font = `${cs.fontWeight} ${px}px ${cs.fontFamily}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(parseFloat(cs.letterSpacing) || 0) * s.scale}px`;
    const centred = cs.textAlign === 'center';
    ctx.textAlign = centred ? 'center' : 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    for (const line of $$('.line', name)) {
      const r = line.getBoundingClientRect();
      const m = ctx.measureText(line.textContent);
      const asc = m.fontBoundingBoxAscent || px * 0.95;
      const desc = m.fontBoundingBoxDescent || px * 0.25;
      const top = (r.top - cr.top) * s.scaleY;
      const baseline = top + (r.height * s.scaleY - (asc + desc)) / 2 + asc;
      const x = ((centred ? r.left + r.width / 2 : r.left) - cr.left) * s.scale;
      ctx.fillText(line.textContent, x, baseline);
    }
    sim.setMask(c);

    // Remember where the letters are, so the organism can start inside them.
    const img = ctx.getImageData(0, 0, s.W, s.H).data;
    const pts = [];
    for (let y = 0; y < s.H; y += 2) {
      for (let x = 0; x < s.W; x += 2) {
        if (img[(y * s.W + x) * 4] > 160) pts.push(x / s.scale, y / s.scaleY);
      }
    }
    state.letters = pts.length ? new Float32Array(pts) : null;
  }

  function resize() {
    const changed = sim.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio || 1);
    buildMask();
    return changed;
  }

  function inoculate() {
    const L = state.letters;
    const cr = box();
    const nr = name.getBoundingClientRect();
    const points = L ? () => {
      const k = (Math.random() * (L.length / 2)) | 0;
      return [L[k * 2] + Math.random() * 2, L[k * 2 + 1] + Math.random() * 2];
    } : null;
    sim.seed(nr.left - cr.left + nr.width / 2, nr.top - cr.top + nr.height / 2, nr.height * 0.3, points, 0.92);
  }

  /* oats and light, in canvas coordinates */
  function feedTheOrganism(now) {
    const list = [];
    for (const o of state.oats) {
      const s = 0.9 * Math.max(0, 1 - (now - o.t) / 25000);
      if (s > 0) list.push({ x: o.x, y: o.y, r: 10, s });
    }
    state.oats = state.oats.filter((o) => now - o.t < 25000);
    sim.setFoods(list);
    const cr = box();
    // The words below are salt: the organism keeps off them.
    const pr = prose ? prose.getBoundingClientRect() : null;
    sim.setRepels(pr ? [{ left: pr.left - cr.left, right: pr.right - cr.left, top: pr.top - cr.top, bottom: pr.bottom - cr.top }] : [], 22);
    const p = state.pointer;
    sim.setLight(p ? { x: p.x - cr.left, y: p.y - cr.top, r: 64, s: 4 } : null);
  }

  function feed(clientX, clientY) {
    const cr = box();
    const x = clientX - cr.left;
    const y = clientY - cr.top;
    if (x < 0 || y < 0 || x > cr.width || y > cr.height) return;
    state.oats.push({ x, y, t: performance.now() });
    if (state.oats.length > 10) state.oats.shift();
    if (!reducedMotion.matches) {
      const o = document.createElement('span');
      o.className = 'oat';
      o.style.left = `${clientX + scrollX}px`;
      o.style.top = `${clientY + scrollY}px`;
      document.body.appendChild(o);
      setTimeout(() => o.remove(), 1400);
    }
  }

  addEventListener('pointermove', (e) => {
    state.pointer = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { state.pointer = null; });
  addEventListener('blur', () => { state.pointer = null; });
  document.addEventListener('click', (e) => {
    if (e.target.closest('a, button')) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed) return;
    feed(e.clientX, e.clientY);
  });

  let resizeTimer;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 150);
  });

  // Rest when nobody is looking.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { state.visible = e.isIntersecting; }).observe(canvas);
  }

  /* the loop */
  const STEPS_PER_SECOND = 100;
  function tick(now) {
    const dt = Math.min(0.1, Math.max(0, (now - state.last) / 1000));
    state.last = now;
    if (!sim.lost && state.visible) {
      feedTheOrganism(now);
      if (state.pregrow) {
        const n = Math.min(state.pregrow, 40);
        for (let i = 0; i < n; i++) sim.step(false);
        state.pregrow -= n;
        if (!state.pregrow) { sim.render(0); sim.settled().then(() => root.classList.add('sim-on')); }
      } else if (!state.paused) {
        state.acc += dt * STEPS_PER_SECOND;
        const n = Math.min(3, Math.floor(state.acc));
        state.acc = Math.min(state.acc - n, 3);
        for (let i = 0; i < n; i++) sim.step(false);
      }
      sim.fade = 1;
      sim.render(dt);
      adapt(now, dt);
    }
    requestAnimationFrame(tick);
  }

  // If the device struggles, quietly thin the colony.
  function adapt(now, dt) {
    if (state.paused || state.pregrow) return;
    state.frames++;
    state.ema += (dt * 1000 - state.ema) * 0.05;
    if (state.frames < 90 || now - state.lastAdapt < 2000) return;
    if (state.ema > 40 && sim.activeFraction > 0.3) {
      sim.activeFraction = Math.max(0.3, sim.activeFraction * 0.75);
      state.lastAdapt = now;
    }
  }

  sim.onRestore = () => { buildMask(); inoculate(); };

  /* go: once the type is in, the solid name dissolves into the living one */
  resize();
  fontsReady.then(() => {
    resize();
    inoculate();
    if (reducedMotion.matches) {
      // Grow a still life out of sight, then hold.
      state.paused = true;
      state.pregrow = 700;
    } else {
      for (let i = 0; i < 30; i++) sim.step(false);
      sim.render(0);
      sim.settled().then(() => root.classList.add('sim-on'));
    }
    requestAnimationFrame((t) => { state.last = t; tick(t); });
  });

  window.physarum = {
    get params() { return sim.params; },
    get agents() { return sim.agentCount; },
    mutate: () => sim.mutate(),
    wildType: () => sim.wildType(),
    reset: () => { sim.wildType(); inoculate(); },
    pause: () => { state.paused = true; },
    play: () => { state.paused = false; },
    feed,
    /** fast-forward n steps (used to render the preview image) */
    grow: (n = 600) => { feedTheOrganism(performance.now()); for (let i = 0; i < n; i++) sim.step(false); sim.render(0); },
    sim,
  };
  return true;
}

extras();
if (!grow()) root.classList.add('no-sim');
