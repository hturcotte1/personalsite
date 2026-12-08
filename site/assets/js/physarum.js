/*
 * physarum.js — a GPU slime mold.
 *
 * A WebGL2 implementation of Jeff Jones' agent model of Physarum polycephalum
 * ("Characteristics of pattern formation and evolution in approximations of
 * Physarum transport networks", Artificial Life, 2010).
 *
 * Each agent: sense ahead (left, centre, right), turn toward the strongest
 * scent, step forward, leave a trail. The trail diffuses and decays. That is
 * the whole organism. Everything else on this page is food, light or salt.
 *
 * Coordinates: everything inside the simulation is in "sim pixels", y-up.
 * The page talks to it in CSS pixels, y-down, relative to the viewport.
 */

const MAX_FOOD = 32;
const MAX_REPEL = 32;

const FULLSCREEN_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMMON = `
uniform int uRepelN;
uniform vec4 uRepel[${MAX_REPEL}];
uniform float uRepelPad;

float repelAt(vec2 p) {
  float r = 0.0;
  for (int i = 0; i < ${MAX_REPEL}; i++) {
    if (i >= uRepelN) break;
    vec4 b = uRepel[i];
    vec2 d = max(b.xy - p, p - b.zw);
    float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    r = max(r, 1.0 - smoothstep(0.0, uRepelPad, dist));
  }
  return r;
}
`;

const UPDATE_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uAgents;
uniform sampler2D uTrail;
uniform vec2 uSize;
uniform float uSA;      // sensor angle
uniform float uRA;      // rotation angle
uniform float uSO;      // sensor offset
uniform float uSS;      // step size
uniform float uFoodW;   // how much the food channel smells
uniform float uCrowd;   // preferred trail density; above it, crowding repels
uniform float uShift;   // scroll shift this step (sim px, y-up)
uniform float uFrozen;  // 1 = only apply the shift
uniform uint uFrame;
uniform vec4 uLight;    // x, y, radius, strength
${COMMON}
out vec4 outState;

uint pcg(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
float rand(uint a, uint b, uint c) {
  return float(pcg(a ^ pcg(b ^ pcg(c)))) * (1.0 / 4294967296.0);
}

float sense(vec2 p) {
  vec4 t = texture(uTrail, p / uSize);
  // Attraction rises with trail, peaks at uCrowd, then turns into avoidance.
  float v = t.r * (1.0 - t.r / (2.0 * uCrowd)) + uFoodW * t.g;
  v -= repelAt(p) * 1000.0;
  float l = 1.0 - smoothstep(0.0, uLight.z, length(p - uLight.xy));
  v -= l * uLight.w;
  return v;
}

void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uAgents, ij, 0);
  vec2 pos = a.xy;
  float ang = a.z;
  pos.y += uShift;
  if (uShift != 0.0 && (pos.y >= uSize.y || pos.y < 0.0)) {
    // Scrolled off one edge: scatter into the freshly exposed strip instead
    // of carrying the old shape around the torus.
    uint sx = uint(ij.x), sy = uint(ij.y);
    pos.x = rand(sx, sy, uFrame + 31u) * uSize.x;
    pos.y = mod(pos.y, uSize.y);
    ang = rand(sy, sx, uFrame + 77u) * 6.28318530718;
  }

  if (uFrozen < 0.5) {
    float F = sense(pos + uSO * vec2(cos(ang), sin(ang)));
    float L = sense(pos + uSO * vec2(cos(ang + uSA), sin(ang + uSA)));
    float R = sense(pos + uSO * vec2(cos(ang - uSA), sin(ang - uSA)));
    uint x = uint(ij.x), y = uint(ij.y);
    float r = rand(x, y, uFrame);
    if (F > L && F > R) {
      // keep going
    } else if (F < L && F < R) {
      ang += (r < 0.5 ? -uRA : uRA);
    } else if (L > R) {
      ang += uRA * (0.6 + 0.4 * r);
    } else if (R > L) {
      ang -= uRA * (0.6 + 0.4 * r);
    }
    ang += (rand(y, x, uFrame + 911u) - 0.5) * 0.12;
    pos += uSS * vec2(cos(ang), sin(ang));
  }

  pos = mod(pos, uSize);
  ang = mod(ang, 6.28318530718);
  outState = vec4(pos, ang, a.w);
}`;

const DEPOSIT_VS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uAgents;
uniform int uAW;
uniform vec2 uSize;
void main() {
  ivec2 ij = ivec2(gl_VertexID % uAW, gl_VertexID / uAW);
  vec4 a = texelFetch(uAgents, ij, 0);
  gl_Position = vec4(a.xy / uSize * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}`;

const DEPOSIT_FS = `#version 300 es
precision highp float;
uniform float uDeposit;
out vec4 o;
void main() { o = vec4(uDeposit, 0.0, 0.0, 0.0); }`;

const DIFFUSE_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uTrail;
uniform sampler2D uMask;
uniform vec2 uSize;
uniform vec2 uMaskSize;
uniform float uScroll;      // total applied scroll in sim px (for the mask)
uniform float uShift;       // shift this step
uniform float uDecay;
uniform float uDiffuse;
uniform float uFoodDecay;
uniform float uMaskStrength;
uniform float uFrozen;
uniform float uCap;
uniform int uFoodN;
uniform vec4 uFood[${MAX_FOOD}]; // x, y, radius, strength
${COMMON}
out vec4 o;

void main() {
  vec2 px = 1.0 / uSize;
  float srcY = gl_FragCoord.y - uShift;
  vec2 uv = vec2(gl_FragCoord.x, srcY) * px;
  // Freshly exposed territory starts empty.
  if (srcY < 0.0 || srcY > uSize.y) { o = vec4(0.0); return; }
  vec4 c = texture(uTrail, uv);
  if (uFrozen > 0.5) { o = c; return; }

  vec4 s = vec4(0.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++)
      s += texture(uTrail, uv + vec2(float(i), float(j)) * px);
  vec4 v = mix(c, s / 9.0, uDiffuse);
  v.r = min(v.r * uDecay, uCap);
  v.g *= uFoodDecay;

  float f = 0.0;
  for (int i = 0; i < ${MAX_FOOD}; i++) {
    if (i >= uFoodN) break;
    vec4 fd = uFood[i];
    float d = length(gl_FragCoord.xy - fd.xy);
    f += fd.w * (1.0 - smoothstep(fd.z * 0.35, fd.z, d));
  }
  vec2 muv = vec2(gl_FragCoord.x / uMaskSize.x, (uSize.y - gl_FragCoord.y + uScroll) / uMaskSize.y);
  if (muv.y >= 0.0 && muv.y <= 1.0) f += texture(uMask, muv).r * uMaskStrength;
  v.g += f;

  float r = repelAt(gl_FragCoord.xy);
  v *= 1.0 - r;
  o = v;
}`;

const RENDER_FS = `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uTrail;
uniform vec2 uRes;
uniform vec2 uSize;
uniform float uTime;
uniform float uExposure;
uniform float uFoodGlow;
uniform float uFade;
uniform float uGain;
uniform vec4 uLight;
uniform vec3 uBg;
out vec4 o;

vec3 palette(float t) {
  vec3 c1 = vec3(0.26, 0.13, 0.02);   // old amber
  vec3 c2 = vec3(0.96, 0.70, 0.12);   // physarum yellow
  vec3 c3 = vec3(1.00, 0.96, 0.80);   // cream
  vec3 c = mix(uBg, c1, smoothstep(0.0, 0.22, t));
  c = mix(c, c2, smoothstep(0.16, 0.72, t));
  c = mix(c, c3, smoothstep(0.78, 1.0, t));
  return c;
}

float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 t = texture(uTrail, uv);
  float m = (1.0 - exp(-max(t.r, 0.0) * uExposure)) * uGain;
  m = max(m - 0.06, 0.0) / 0.94;   // drop the faint haze; keep the veins
  vec3 col = palette(m);

  float f = 1.0 - exp(-max(t.g, 0.0) * 0.35);
  col += vec3(0.85, 0.45, 0.08) * f * uFoodGlow * uGain;

  vec2 sp = uv * uSize;
  float l = 1.0 - smoothstep(0.0, uLight.z * 1.6, length(sp - uLight.xy));
  col += vec3(1.0, 0.86, 0.6) * 0.035 * l * l * step(0.001, uLight.w);

  vec2 q = uv - 0.5;
  col = uBg + (col - uBg) * (1.0 - dot(q, q) * 0.55);
  col += (hash(gl_FragCoord.xy + fract(uTime * 0.37) * 517.0) - 0.5) * 0.022;
  col = mix(uBg, col, uFade);
  o = vec4(col, 1.0);
}`;

const COPY_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSrc;
uniform vec2 uDst;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy / uDst); }`;

const SCALE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uAgents;
uniform vec2 uScale;
out vec4 o;
void main() {
  vec4 a = texelFetch(uAgents, ivec2(gl_FragCoord.xy), 0);
  o = vec4(a.xy * uScale, a.zw);
}`;

export const WILD_TYPE = Object.freeze({
  sa: 0.785,         // sensor angle (rad) — 45°
  ra: 0.785,         // rotation angle (rad) — 45°
  so: 10,            // sensor offset (px)
  ss: 1.2,           // step size (px)
  deposit: 0.06,     // trail laid per agent per step
  decay: 0.9,
  diffuse: 0.6,
  cap: 40,           // hard ceiling (half-float safety)
  crowd: 1.0,        // preferred density: keeps the network from collapsing into a few tubes
  foodW: 1.0,
  foodDecay: 0.85,
});

function rand(a, b) { return a + Math.random() * (b - a); }

export class Physarum {
  static supported() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (!gl) return false;
      const ok = !!gl.getExtension('EXT_color_buffer_float');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return ok;
    } catch (e) {
      return false;
    }
  }

  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = Object.assign({
      maxSimPixels: 1.8e6,
      density: 0.24,
      minAgents: 40000,
      maxAgents: 640000,
      exposure: 1.1,
      lengthScale: 1,
      foodGlow: 0.85,
      maskStrength: 0.3,
      bg: [0.043, 0.039, 0.031],
    }, opts);
    this.params = Object.assign({}, WILD_TYPE);
    this.strain = 'P. polycephalum · wild type';
    this.frame = 0;
    this.time = 0;
    this.fade = 0;
    this.gain = 1;
    this.activeFraction = 1;
    this.foods = new Float32Array(MAX_FOOD * 4);
    this.foodN = 0;
    this.repels = new Float32Array(MAX_REPEL * 4);
    this.repelN = 0;
    this.repelPad = 14;
    this.light = new Float32Array([-9999, -9999, 1, 0]);
    this.appliedScroll = 0; // integer sim px
    this.pendingShift = 0;
    this.lost = false;

    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float unavailable');
    this.gl = gl;

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this._initGL();
      this.sim = null;
      if (this._last) this.resize(this._last.w, this._last.h, this._last.dpr, true);
      if (this.onRestore) this.onRestore();
    }, false);

    this._initGL();
  }

  _initGL() {
    const gl = this.gl;
    this.vao = gl.createVertexArray();
    this.progs = {
      update: this._program(FULLSCREEN_VS, UPDATE_FS),
      deposit: this._program(DEPOSIT_VS, DEPOSIT_FS),
      diffuse: this._program(FULLSCREEN_VS, DIFFUSE_FS),
      render: this._program(FULLSCREEN_VS, RENDER_FS),
      copy: this._program(FULLSCREEN_VS, COPY_FS),
      scale: this._program(FULLSCREEN_VS, SCALE_FS),
    };
    this.maskTex = this._texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, gl.CLAMP_TO_EDGE, new Uint8Array(4));
    this.maskSize = [1, 1];
  }

  _program(vsSrc, fsSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        throw new Error('Shader compile failed: ' + log);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link failed: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  _texture(w, h, internal, format, type, filter, wrap, data = null) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  _fbo(tex) {
    const gl = this.gl;
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete: ' + status);
    return f;
  }

  _target(tex) { return { tex, fbo: this._fbo(tex) }; }

  _trailTarget(w, h) {
    const gl = this.gl;
    const t = this._target(this._texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR, gl.REPEAT));
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }

  _agentTarget(w, h) {
    const gl = this.gl;
    return this._target(this._texture(w, h, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST, gl.CLAMP_TO_EDGE));
  }

  _dispose(target) {
    if (!target) return;
    const gl = this.gl;
    gl.deleteFramebuffer(target.fbo);
    gl.deleteTexture(target.tex);
  }

  /** Size everything to a CSS viewport. Preserves the organism across resizes. */
  resize(cssW, cssH, dpr = 1, force = false) {
    if (this.lost) return;
    const gl = this.gl;
    this._last = { w: cssW, h: cssH, dpr };
    const d = Math.min(dpr, 2);
    this.canvas.width = Math.max(1, Math.round(cssW * d));
    this.canvas.height = Math.max(1, Math.round(cssH * d));
    this.cssW = cssW;
    this.cssH = cssH;

    const scale = Math.min(1, Math.sqrt(this.opts.maxSimPixels / (cssW * cssH)));
    const W = Math.max(64, Math.round(cssW * scale));
    const H = Math.max(64, Math.round(cssH * scale));
    const old = this.sim;
    if (old && !force && old.W === W && old.H === H) return false;

    const sim = { W, H, scale: W / cssW, scaleY: H / cssH };
    sim.trail = [this._trailTarget(W, H), this._trailTarget(W, H)];

    if (old) {
      // Carry the organism over: stretch its trail and its agents.
      gl.bindVertexArray(this.vao);
      const { p, u } = this.progs.copy;
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sim.trail[0].fbo);
      gl.viewport(0, 0, W, H);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, old.trail[0].tex);
      gl.uniform1i(u.uSrc, 0);
      gl.uniform2f(u.uDst, W, H);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      sim.AW = old.AW; sim.AH = old.AH; sim.N = old.N;
      sim.agents = old.agents;
      const s = this.progs.scale;
      gl.useProgram(s.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sim.agents[1].fbo);
      gl.viewport(0, 0, sim.AW, sim.AH);
      gl.bindTexture(gl.TEXTURE_2D, sim.agents[0].tex);
      gl.uniform1i(s.u.uAgents, 0);
      gl.uniform2f(s.u.uScale, W / old.W, H / old.H);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      sim.agents.reverse();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this._dispose(old.trail[0]);
      this._dispose(old.trail[1]);
      this.sim = sim;
    } else {
      const want = Math.round(W * H * this.opts.density);
      const n = Math.max(this.opts.minAgents, Math.min(this.opts.maxAgents, want));
      sim.AW = 512;
      sim.AH = Math.ceil(n / sim.AW);
      sim.N = sim.AW * sim.AH;
      sim.agents = [this._agentTarget(sim.AW, sim.AH), this._agentTarget(sim.AW, sim.AH)];
      this.sim = sim;
      this.seed();
    }
    return true;
  }

  get agentCount() { return this.sim ? Math.round(this.sim.N * this.activeFraction) : 0; }

  /** Convert viewport CSS px (y-down) to sim px (y-up). */
  toSim(x, y) {
    const s = this.sim;
    return [x * s.scale, (this.cssH - y) * s.scaleY];
  }

  /**
   * Inoculate: scatter agents in a disc, all facing outward. If `points` is
   * given (a function returning [x, y] in viewport CSS px), most agents start
   * there instead, facing anywhere.
   */
  seed(cx, cy, radius, points = null, share = 0.8) {
    const s = this.sim;
    if (!s) return;
    const gl = this.gl;
    const [sx, sy] = cx == null ? [s.W / 2, s.H / 2] : this.toSim(cx, cy);
    const R = (radius == null ? Math.min(this.cssW, this.cssH) * 0.08 : radius) * s.scale;
    const data = new Float32Array(s.N * 4);
    for (let i = 0; i < s.N; i++) {
      const th = Math.random() * Math.PI * 2;
      let x, y, a;
      if (points && Math.random() < share) {
        const p = points();
        [x, y] = this.toSim(p[0], p[1]);
        a = th;
      } else {
        const r = R * Math.sqrt(Math.random());
        x = sx + Math.cos(th) * r;
        y = sy + Math.sin(th) * r;
        a = th + (Math.random() - 0.5) * 0.6;
      }
      data[i * 4] = (x % s.W + s.W) % s.W;
      data[i * 4 + 1] = (y % s.H + s.H) % s.H;
      data[i * 4 + 2] = a;
      data[i * 4 + 3] = Math.random();
    }
    gl.bindTexture(gl.TEXTURE_2D, s.agents[0].tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.AW, s.AH, gl.RGBA, gl.FLOAT, data);
    for (const t of s.trail) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.time = 0;
  }

  /** A 2D canvas, in document coordinates at sim scale, whose red channel is food. */
  setMask(maskCanvas) {
    if (this.lost) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, maskCanvas);
    this.maskSize = [maskCanvas.width, maskCanvas.height];
  }

  /** foods: [{x, y, r, s}] in viewport CSS px. */
  setFoods(list) {
    const s = this.sim;
    let n = 0;
    for (const f of list) {
      if (n >= MAX_FOOD) break;
      const [x, y] = this.toSim(f.x, f.y);
      this.foods.set([x, y, Math.max(1.5, f.r * s.scale), f.s], n * 4);
      n++;
    }
    this.foodN = n;
  }

  /** repels: [{left, top, right, bottom}] in viewport CSS px. */
  setRepels(list, pad = 14) {
    const s = this.sim;
    let n = 0;
    for (const r of list) {
      if (n >= MAX_REPEL) break;
      const [x0, y1] = this.toSim(r.left, r.top);
      const [x1, y0] = this.toSim(r.right, r.bottom);
      this.repels.set([x0, y0, x1, y1], n * 4);
      n++;
    }
    this.repelN = n;
    this.repelPad = pad * s.scale;
  }

  setLight(l) {
    if (!l) { this.light.set([-9999, -9999, 1, 0]); return; }
    const [x, y] = this.toSim(l.x, l.y);
    this.light.set([x, y, l.r * this.sim.scale, l.s]);
  }

  /** Tell the organism the page scrolled to scrollY (CSS px). */
  scrollTo(scrollY) {
    this.pendingShift = Math.round(scrollY * this.sim.scaleY) - this.appliedScroll;
  }

  syncScroll(scrollY) {
    this.appliedScroll = Math.round(scrollY * this.sim.scaleY);
    this.pendingShift = 0;
  }

  _uniformsCommon(u) {
    const gl = this.gl;
    if (u.uRepelN) gl.uniform1i(u.uRepelN, this.repelN);
    if (u.uRepel) gl.uniform4fv(u.uRepel, this.repels);
    if (u.uRepelPad) gl.uniform1f(u.uRepelPad, this.repelPad);
  }

  /** One tick of the organism. frozen = only apply scroll. */
  step(frozen = false) {
    if (this.lost || !this.sim) return;
    const gl = this.gl;
    const s = this.sim;
    const P = this.params;
    const shift = this.pendingShift;
    this.appliedScroll += shift;
    this.pendingShift = 0;
    if (frozen && shift === 0) return;
    const rows = Math.max(1, Math.round(s.AH * this.activeFraction));

    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);

    // 1. agents sense, turn, move
    {
      const { p, u } = this.progs.update;
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.agents[1].fbo);
      gl.viewport(0, 0, s.AW, frozen ? s.AH : rows);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.agents[0].tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, s.trail[0].tex);
      gl.uniform1i(u.uAgents, 0);
      gl.uniform1i(u.uTrail, 1);
      gl.uniform2f(u.uSize, s.W, s.H);
      gl.uniform1f(u.uSA, P.sa);
      gl.uniform1f(u.uRA, P.ra);
      gl.uniform1f(u.uSO, P.so * s.scale * this.opts.lengthScale);
      gl.uniform1f(u.uSS, P.ss * s.scale * this.opts.lengthScale);
      gl.uniform1f(u.uFoodW, P.foodW);
      gl.uniform1f(u.uCrowd, P.crowd);
      gl.uniform1f(u.uShift, shift);
      gl.uniform1f(u.uFrozen, frozen ? 1 : 0);
      gl.uniform1ui(u.uFrame, this.frame >>> 0);
      gl.uniform4fv(u.uLight, this.light);
      this._uniformsCommon(u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (rows < s.AH && !frozen) {
        // inactive agents still need to ride the scroll
        gl.uniform1f(u.uFrozen, 1);
        gl.viewport(0, rows, s.AW, s.AH - rows);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      s.agents.reverse();
    }

    // 2. agents deposit
    if (!frozen) {
      const { p, u } = this.progs.deposit;
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.trail[0].fbo);
      gl.viewport(0, 0, s.W, s.H);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.agents[0].tex);
      gl.uniform1i(u.uAgents, 0);
      gl.uniform1i(u.uAW, s.AW);
      gl.uniform2f(u.uSize, s.W, s.H);
      gl.uniform1f(u.uDeposit, P.deposit);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, s.AW * rows);
      gl.disable(gl.BLEND);
    }

    // 3. trail diffuses, decays, gets fed, gets salted
    {
      const { p, u } = this.progs.diffuse;
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.trail[1].fbo);
      gl.viewport(0, 0, s.W, s.H);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.trail[0].tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.uniform1i(u.uTrail, 0);
      gl.uniform1i(u.uMask, 1);
      gl.uniform2f(u.uSize, s.W, s.H);
      gl.uniform2f(u.uMaskSize, this.maskSize[0], this.maskSize[1]);
      gl.uniform1f(u.uScroll, this.appliedScroll);
      gl.uniform1f(u.uShift, shift);
      gl.uniform1f(u.uDecay, P.decay);
      gl.uniform1f(u.uDiffuse, P.diffuse);
      gl.uniform1f(u.uFoodDecay, P.foodDecay);
      gl.uniform1f(u.uMaskStrength, this.opts.maskStrength);
      gl.uniform1f(u.uFrozen, frozen ? 1 : 0);
      gl.uniform1f(u.uCap, P.cap);
      gl.uniform1i(u.uFoodN, this.foodN);
      gl.uniform4fv(u.uFood, this.foods);
      this._uniformsCommon(u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      s.trail.reverse();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!frozen) this.frame++;
  }

  render(dt = 0.016) {
    if (this.lost || !this.sim) return;
    const gl = this.gl;
    const s = this.sim;
    this.time += dt;
    const { p, u } = this.progs.render;
    gl.bindVertexArray(this.vao);
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.trail[0].tex);
    gl.uniform1i(u.uTrail, 0);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uSize, s.W, s.H);
    gl.uniform1f(u.uTime, this.time);
    gl.uniform1f(u.uExposure, this.opts.exposure);
    gl.uniform1f(u.uFoodGlow, this.opts.foodGlow);
    gl.uniform1f(u.uFade, this.fade);
    gl.uniform1f(u.uGain, this.gain);
    gl.uniform4fv(u.uLight, this.light);
    gl.uniform3fv(u.uBg, this.opts.bg);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Resolves once the GPU has caught up with everything issued so far. */
  settled() {
    const gl = this.gl;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return new Promise((resolve) => {
      const poll = () => {
        if (this.lost || !sync || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) {
          if (sync) gl.deleteSync(sync);
          resolve();
        } else {
          setTimeout(poll, 30);
        }
      };
      poll();
    });
  }

  /** Randomise the genome. Returns the new strain name. */
  mutate() {
    this.params = Object.assign({}, WILD_TYPE, {
      sa: rand(0.18, 1.25),
      ra: rand(0.12, 1.1),
      so: rand(5, 30),
      ss: rand(0.7, 2.0),
      decay: rand(0.86, 0.955),
      diffuse: rand(0.35, 0.8),
    });
    const id = Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, '0');
    this.strain = `mutant HT-${id}`;
    return this.strain;
  }

  wildType() {
    this.params = Object.assign({}, WILD_TYPE);
    this.strain = 'P. polycephalum · wild type';
    return this.strain;
  }
}
