import { Physarum } from './physarum.js';

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/* ───────────────────────── small things ───────────────────────── */

const toastEl = $('.toast');
let toastTimer;
function toast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function extras() {
  $$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });

  // copy email
  $$('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch { /* ignore */ }
        ta.remove();
      }
      btn.textContent = 'copied';
      toast('Email copied to clipboard');
      setTimeout(() => { btn.textContent = 'copy'; }, 1600);
    });
  });

  // the new idea: germinating forever, asymptotically
  const germ = $('[data-germ]');
  const fill = $('.incubator .fill');
  if (germ) {
    const t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      const pct = 99.9 * (1 - Math.exp(-t / 150));
      germ.textContent = pct.toFixed(1);
      if (fill) fill.style.width = pct + '%';
    };
    tick();
    setInterval(tick, 400);
  }
  const red = $('[data-redacted]');
  if (red) {
    const original = red.innerHTML;
    const lines = ['Not yet.', 'Soon. Really.', 'Still incubating.', 'Patience is a virtue.', 'Okay, you’re persistent. Email me.'];
    let i = 0;
    red.addEventListener('click', () => {
      if (red.classList.contains('revealed')) {
        red.classList.remove('revealed');
        red.innerHTML = original;
        return;
      }
      red.classList.add('revealed');
      red.textContent = lines[Math.min(i++, lines.length - 1)];
    });
  }

  // Physarum goes dormant when conditions are bad. A hidden tab is bad conditions.
  const title = document.title;
  document.addEventListener('visibilitychange', () => {
    document.title = document.hidden ? `${title} · dormant` : title;
  });

  // For the engineers who open devtools.
  const y = 'color:#f5b91e';
  const d = 'color:#7a7262';
  console.log(
    `%c
      ●───────●
     ╱ ╲     ╱ ╲
    ●───●───●───●     %cHenry Turcotte%c
     ╲ ╱     ╲ ╱      %cI like building things.%c
      ●───────●
`, y, 'color:#efe8d8;font-weight:bold', y, d, y);
  console.log(
    '%cHello, engineer. You opened the console, which makes you exactly the kind of person Zelcast likes to meet.\n%c→ https://zelcast.com · we’re hiring.\n\n%cThe organism is at window.physarum. Try physarum.mutate(), physarum.params, or physarum.feed(x, y).',
    'color:#efe8d8', 'color:#f5b91e', 'color:#7a7262'
  );
}

/* ───────────────────────── the organism ───────────────────────── */

function grow() {
  const canvas = $('#dish');
  if (!canvas || !Physarum.supported()) return false;

  const coarse = matchMedia('(pointer: coarse)').matches;
  let sim;
  try {
    const small = Math.min(innerWidth, innerHeight) < 600;
    sim = new Physarum(canvas, {
      lengthScale: small ? 0.72 : 1,
      maskStrength: small ? 0.34 : 0.3,
      density: coarse ? 0.22 : 0.24,
      maxAgents: coarse ? 260000 : 640000,
      maxSimPixels: coarse ? 1.0e6 : 1.8e6,
    });
  } catch (err) {
    console.warn('[physarum] falling back to a still life:', err);
    return false;
  }

  const lab = $('.lab');
  const pauseBtn = $('[data-act="pause"]');
  const agentsEl = $('[data-agents]');
  const clockEl = $('[data-clock]');
  const strainEls = $$('[data-strain]');

  const state = {
    paused: false,
    foods: [],
    repels: [],
    oats: [],
    pointer: null,
    simTime: 0,
    acc: 0,
    last: performance.now(),
    ema: 16,
    lastAdapt: performance.now(),
    lastReadout: 0,
    frames: 0,
    pregrow: 0,
    vh: innerHeight,
  };

  function size() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    return { w, h };
  }

  /* layout → organism */
  function measure() {
    const sy = scrollY;
    state.vh = innerHeight;
    state.foods = $$('[data-food]').map((el) => {
      const r = el.getBoundingClientRect();
      const fixed = !!el.closest('.lab');
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 + (fixed ? 0 : sy), fixed, hero: !!el.closest('.hero') };
    }).filter((f) => Number.isFinite(f.x));
    state.repels = $$('[data-repel]').map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top + sy, bottom: r.bottom + sy, w: r.width };
    }).filter((r) => r.w > 0);
    buildMask();
  }

  function buildMask() {
    const h1 = $('[data-grow]');
    const s = sim.sim;
    if (!h1 || !s) return;
    const lines = $$('.line', h1);
    if (!lines.length) return;
    const sy = scrollY;
    const last = lines[lines.length - 1].getBoundingClientRect();
    const W = s.W;
    const H = Math.max(2, Math.ceil((last.bottom + sy) * s.scaleY) + 8);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    const cs = getComputedStyle(h1);
    const px = parseFloat(cs.fontSize) * s.scale;
    ctx.font = `${cs.fontWeight} ${px}px ${cs.fontFamily}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(parseFloat(cs.letterSpacing) || 0) * s.scale}px`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    for (const line of lines) {
      const r = line.getBoundingClientRect();
      const m = ctx.measureText(line.textContent);
      const asc = m.fontBoundingBoxAscent || px * 0.95;
      const desc = m.fontBoundingBoxDescent || px * 0.25;
      const boxH = r.height * s.scaleY;
      const top = (r.top + sy) * s.scaleY;
      const baseline = top + (boxH - (asc + desc)) / 2 + asc;
      ctx.fillText(line.textContent, (r.left + r.width / 2) * s.scale, baseline);
    }
    sim.setMask(c);

    // Remember where the letters are, so the organism can start inside them.
    const img = ctx.getImageData(0, 0, W, H).data;
    const pts = [];
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        if (img[(y * W + x) * 4] > 160) pts.push(x / s.scale, y / s.scaleY);
      }
    }
    state.letters = pts.length ? new Float32Array(pts) : null;
  }

  let measureQueued = false;
  function queueMeasure() {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => { measureQueued = false; measure(); });
  }

  function resize() {
    const { w, h } = size();
    const changed = sim.resize(w, h, devicePixelRatio || 1);
    if (changed) sim.syncScroll(scrollY);
    measure();
  }

  function heroCenter() {
    const h1 = $('[data-grow]');
    if (!h1) return null;
    const r = h1.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function inoculate() {
    const c = heroCenter();
    const { w, h } = size();
    let points = null;
    const L = state.letters;
    if (c && L) {
      const sy = scrollY;
      const n = L.length / 2;
      points = () => {
        const k = (Math.random() * n) | 0;
        return [L[k * 2] + Math.random() * 2, L[k * 2 + 1] + Math.random() * 2 - sy];
      };
    }
    const o = c || { x: w / 2, y: h / 2 };
    sim.seed(o.x, o.y, Math.min(w, h) * (w < 700 ? 0.1 : 0.07), points, 0.75);
    state.simTime = 0;
  }

  /* inputs → organism, every frame */
  function feedTheOrganism(now) {
    const sy = scrollY;
    const vh = state.vh;
    const list = [];
    for (const o of state.oats) {
      const age = (now - o.t) / 1000;
      const s = 0.9 * Math.max(0, 1 - age / 30);
      if (s <= 0) continue;
      const y = o.y - sy;
      if (y < -120 || y > vh + 120) continue;
      list.push({ x: o.x, y, r: 11, s });
    }
    state.oats = state.oats.filter((o) => now - o.t < 30000);
    for (const f of state.foods) {
      const y = f.fixed ? f.y : f.y - sy;
      if (y < -160 || y > vh + 160) continue;
      list.push({ x: f.x, y, r: 12, s: 0.45 });
    }
    sim.setFoods(list);

    const reps = [];
    for (const r of state.repels) {
      const top = r.top - sy;
      const bottom = r.bottom - sy;
      if (bottom < -40 || top > vh + 40) continue;
      reps.push({ left: r.left, right: r.right, top, bottom });
    }
    sim.setRepels(reps, 14);

    sim.setLight(state.pointer ? { x: state.pointer.x, y: state.pointer.y, r: 70, s: 4 } : null);
    sim.scrollTo(sy);
  }

  function feed(x, y, ripple = true) {
    state.oats.push({ x, y: y + scrollY, t: performance.now() });
    if (state.oats.length > 14) state.oats.shift();
    if (ripple && !reducedMotion.matches) {
      const o = document.createElement('span');
      o.className = 'oat';
      o.style.left = `${x + scrollX}px`;
      o.style.top = `${y + scrollY}px`;
      document.body.appendChild(o);
      setTimeout(() => o.remove(), 1500);
    }
  }

  /* controls */
  function setPaused(p) {
    state.paused = p;
    if (pauseBtn) {
      pauseBtn.textContent = p ? 'Play' : 'Pause';
      pauseBtn.setAttribute('aria-pressed', String(p));
    }
    lab?.classList.toggle('paused', p);
  }
  function setStrain(name) { strainEls.forEach((el) => { el.textContent = name; }); }
  function mutate() {
    const name = sim.mutate();
    setStrain(name);
    toast(`Mutated → ${name}`);
  }
  function reset() {
    setStrain(sim.wildType());
    inoculate();
    toast('Reinoculated with wild type');
  }

  lab?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'pause') setPaused(!state.paused);
    if (act === 'mutate') mutate();
    if (act === 'reset') reset();
  });

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k === 'p') setPaused(!state.paused);
    else if (k === 'm') mutate();
    else if (k === 'r') reset();
  });

  addEventListener('pointermove', (e) => {
    state.pointer = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { state.pointer = null; });
  document.documentElement.addEventListener('mouseleave', () => { state.pointer = null; });
  addEventListener('blur', () => { state.pointer = null; });

  document.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, textarea, select, label, [data-repel], .lab')) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed) return;
    feed(e.clientX, e.clientY);
  });

  let resizeTimer;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });
  if ('ResizeObserver' in window) new ResizeObserver(queueMeasure).observe(document.body);

  const updateTop = () => root.classList.toggle('at-top', scrollY < innerHeight * 0.35);
  addEventListener('scroll', updateTop, { passive: true });
  updateTop();

  sim.onRestore = () => { measure(); inoculate(); };

  /* the loop */
  const STEPS_PER_SECOND = 120;
  function tick(now) {
    const dt = Math.min(0.1, Math.max(0, (now - state.last) / 1000));
    state.last = now;
    if (!sim.lost) {
      feedTheOrganism(now);
      if (state.pregrow) {
        if (state.pregrow > 0) {
          const n = Math.min(state.pregrow, 45);
          for (let i = 0; i < n; i++) sim.step(false);
          state.pregrow -= n;
          if (!state.pregrow) root.classList.add('sim-on');
        }
        sim.fade = 0;
      } else if (!state.paused) {
        state.acc += dt * STEPS_PER_SECOND;
        let n = Math.min(3, Math.floor(state.acc));
        state.acc = Math.min(state.acc - n, 3);
        if (n === 0 && sim.pendingShift) n = 1;
        for (let i = 0; i < n; i++) sim.step(false);
        state.simTime += dt;
      } else if (sim.pendingShift) {
        sim.step(true);
      }
      if (!state.pregrow) sim.fade = Math.min(1, sim.fade + dt * 1.5);
      // Full glow in the hero; quieter behind the reading.
      const k = Math.min(1, Math.max(0, (scrollY - innerHeight * 0.25) / (innerHeight * 0.6)));
      sim.gain = 1 - 0.38 * k * k * (3 - 2 * k);
      sim.render(dt);
      adapt(now, dt);
      if (now - state.lastReadout > 250) {
        state.lastReadout = now;
        if (agentsEl) agentsEl.textContent = sim.agentCount.toLocaleString('en-US');
        const t = Math.floor(state.simTime);
        if (clockEl) clockEl.textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      }
    }
    requestAnimationFrame(tick);
  }

  // If the device struggles, quietly thin the colony.
  function adapt(now, dt) {
    if (state.paused || document.hidden) return;
    state.frames++;
    state.ema += (dt * 1000 - state.ema) * 0.05;
    if (state.frames < 90 || now - state.lastAdapt < 2000) return;
    if (state.ema > 40 && sim.activeFraction > 0.3) {
      sim.activeFraction = Math.max(0.3, sim.activeFraction * 0.75);
      state.lastAdapt = now;
    }
  }

  /* go */
  resize();
  inoculate();
  // With reduced motion, the plain name stays up until the still life is ready.
  if (!reducedMotion.matches) root.classList.add('sim-on');

  const ready = (document.fonts && document.fonts.ready) || Promise.resolve();
  Promise.race([ready, new Promise((r) => setTimeout(r, 2500))]).then(() => {
    measure();
    inoculate();
  });

  if (reducedMotion.matches) {
    // Grow it out of sight, a little per frame, then hold still. Play is one click away.
    setPaused(true);
    state.pregrow = -1;
    Promise.race([ready, new Promise((r) => setTimeout(r, 2500))]).then(() => { state.pregrow = 900; });
  }

  requestAnimationFrame((t) => { state.last = t; tick(t); });

  window.physarum = {
    get params() { return sim.params; },
    get strain() { return sim.strain; },
    get agents() { return sim.agentCount; },
    mutate,
    reset,
    pause: () => setPaused(true),
    play: () => setPaused(false),
    feed: (x, y) => feed(x, y),
    /** fast-forward n steps (used to grow the preview image) */
    grow: (n = 600) => { feedTheOrganism(performance.now()); for (let i = 0; i < n; i++) sim.step(false); sim.render(0); },
    sim,
  };
  return true;
}

extras();
if (!grow()) root.classList.add('no-sim');
