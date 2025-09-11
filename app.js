/**
 * Boids Sky Flock — Craig Reynolds Flocking Sandbox & Herding Game
 * Zero-dependency ES6 implementation using HTML5 Canvas & Web Audio API.
 */

// ---------------------------------------------------------------------------
// Vector Math Helpers
// ---------------------------------------------------------------------------
const Vec = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
  scale: (v, s) => ({ x: v.x * s, y: v.y * s }),
  mag: (v) => Math.hypot(v.x, v.y),
  distSq: (a, b) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return dx * dx + dy * dy;
  },
  normalize: (v) => {
    const m = Math.hypot(v.x, v.y);
    return m > 1e-6 ? { x: v.x / m, y: v.y / m } : { x: 0, y: 0 };
  },
  limit: (v, max) => {
    const mSq = v.x * v.x + v.y * v.y;
    if (mSq > max * max) {
      const m = Math.sqrt(mSq);
      return { x: (v.x / m) * max, y: (v.y / m) * max };
    }
    return { x: v.x, y: v.y };
  },
};

// ---------------------------------------------------------------------------
// Synthesized Web Audio Engine (Zero External Assets)
// ---------------------------------------------------------------------------
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playGateChime(combo = 1) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const freq = pentatonic[Math.min(combo - 1, pentatonic.length - 1)];
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playWindDrop() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playHawkAlert() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}

// ---------------------------------------------------------------------------
// Simulation Entities
// ---------------------------------------------------------------------------
class Boid {
  constructor(x, y, id) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.2 + Math.random() * 1.4;
    this.id = id;
    this.pos = { x, y };
    this.vel = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
    this.acc = { x: 0, y: 0 };
    this.wingPhase = Math.random() * Math.PI * 2;
    this.gateCooldown = 0;

    // Last-frame steering components for vector overlay visualization
    this.debugForces = {
      sep: { x: 0, y: 0 },
      ali: { x: 0, y: 0 },
      coh: { x: 0, y: 0 },
    };
  }
}

class WindAttractor {
  constructor(x, y, auto = false) {
    this.pos = { x, y };
    this.life = auto ? 1.8 : 7.5;
    this.maxLife = this.life;
    this.radius = auto ? 190 : 150;
    this.strength = auto ? 0.24 : 0.28;
    this.auto = auto;
    this.spin = 0;
  }
}

class Hawk {
  constructor(x, y, autonomous = false) {
    this.pos = { x, y };
    const angle = Math.random() * Math.PI * 2;
    this.vel = { x: Math.cos(angle) * 2.6, y: Math.sin(angle) * 2.6 };
    this.life = autonomous ? Infinity : 12.0;
    this.maxLife = this.life;
    this.autonomous = autonomous;
    this.fearRadius = 115;
  }
}

class SkyGate {
  constructor(x, y) {
    this.pos = { x, y };
    this.radius = 38;
    this.quota = 12;
    this.progress = 0;
    this.pulse = 0;
    this.angle = Math.random() * Math.PI * 2;
  }
}

// ---------------------------------------------------------------------------
// Main Application Controller
// ---------------------------------------------------------------------------
class BoidsSkyFlockApp {
  constructor() {
    this.canvas = document.getElementById('sky-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.sound = new SoundEngine();

    // Simulation state
    this.width = 900;
    this.height = 560;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.params = {
      separation: 1.45,
      alignment: 1.05,
      cohesion: 1.0,
      perception: 68,
      flockSize: 75,
      maxSpeed: 3.9,
      minSpeed: 1.8,
      maxForce: 0.14,
    };

    this.mode = 'herding'; // 'sandbox' | 'herding' | 'hawk-storm'
    this.activeTool = 'wind'; // 'wind' | 'hawk'
    this.paused = false;
    this.showVectors = false;
    this.autoSolve = false;

    this.boids = [];
    this.winds = [];
    this.hawks = [];
    this.particles = [];
    this.gate = null;

    this.score = 0;
    this.gatesCleared = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.autoTimer = 0;

    // Telemetry
    this.fps = 60;
    this._frameCount = 0;
    this._fpsTimer = performance.now();
    this._lastTime = performance.now();

    this._bindDOM();
    this._resizeCanvas();
    this.resetSimulation();
    this._startLoop();
  }

  _bindDOM() {
    // Resize observer for crisp HiDPI canvas
    window.addEventListener('resize', () => this._resizeCanvas());

    // Canvas interactions
    this.canvas.addEventListener('pointerdown', (e) => this._handleCanvasPointer(e));
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Mode buttons
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setMode(btn.dataset.mode));
    });

    // Tool buttons
    document.getElementById('tool-wind').addEventListener('click', () => this.setTool('wind'));
    document.getElementById('tool-hawk').addEventListener('click', () => this.setTool('hawk'));
    document.getElementById('btn-clear-forces').addEventListener('click', () => {
      this.winds = [];
      this.hawks = this.hawks.filter((h) => h.autonomous);
    });

    // Transport controls
    document.getElementById('btn-play-pause').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-step').addEventListener('click', () => this.stepOnce());
    document.getElementById('btn-autosolve').addEventListener('click', () => this.toggleAutoSolve());
    document.getElementById('btn-reset').addEventListener('click', () => this.resetSimulation());
    document.getElementById('btn-mute').addEventListener('click', () => this.toggleMute());

    document.getElementById('toggle-vectors').addEventListener('change', (e) => {
      this.showVectors = e.target.checked;
    });

    // Sliders
    const bindSlider = (id, key, formatter) => {
      const el = document.getElementById(`slider-${id}`);
      const valEl = document.getElementById(`val-${id}`);
      el.addEventListener('input', () => {
        const val = parseFloat(el.value);
        this.params[key] = val;
        valEl.textContent = formatter(val);
        if (key === 'flockSize') {
          this._syncFlockSize();
        }
      });
    };

    bindSlider('separation', 'separation', (v) => v.toFixed(2));
    bindSlider('alignment', 'alignment', (v) => v.toFixed(2));
    bindSlider('cohesion', 'cohesion', (v) => v.toFixed(2));
    bindSlider('perception', 'perception', (v) => `${Math.round(v)} px`);
    bindSlider('flock-size', 'flockSize', (v) => `${Math.round(v)}`);

    document.getElementById('btn-preset-balanced').addEventListener('click', () => {
      const defaults = { separation: 1.45, alignment: 1.05, cohesion: 1.0, perception: 68 };
      Object.assign(this.params, defaults);
      document.getElementById('slider-separation').value = defaults.separation;
      document.getElementById('val-separation').textContent = defaults.separation.toFixed(2);
      document.getElementById('slider-alignment').value = defaults.alignment;
      document.getElementById('val-alignment').textContent = defaults.alignment.toFixed(2);
      document.getElementById('slider-cohesion').value = defaults.cohesion;
      document.getElementById('val-cohesion').textContent = defaults.cohesion.toFixed(2);
      document.getElementById('slider-perception').value = defaults.perception;
      document.getElementById('val-perception').textContent = `${defaults.perception} px`;
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        this.togglePause();
      } else if (key === 's') {
        this.stepOnce();
      } else if (key === 'v') {
        this.showVectors = !this.showVectors;
        document.getElementById('toggle-vectors').checked = this.showVectors;
      } else if (key === 'a') {
        this.toggleAutoSolve();
      } else if (key === 'r') {
        this.resetSimulation();
      } else if (key === 'm') {
        this.toggleMute();
      } else if (key === '1') {
        this.setMode('sandbox');
      } else if (key === '2') {
        this.setMode('herding');
      } else if (key === '3') {
        this.setMode('hawk-storm');
      }
    });
  }

  _resizeCanvas() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _handleCanvasPointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const spawnHawk = e.button === 2 || e.shiftKey || (e.button === 0 && this.activeTool === 'hawk');
    if (spawnHawk) {
      this.hawks.push(new Hawk(x, y, false));
      this.sound.playHawkAlert();
      this._spawnBurst(x, y, '#e11d48', 10);
    } else if (e.button === 0) {
      this.winds.push(new WindAttractor(x, y, false));
      this.sound.playWindDrop();
      this._spawnBurst(x, y, '#0284c7', 8);
    }
  }

  setMode(mode) {
    this.mode = mode;
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('bg-white', active);
      btn.classList.toggle('text-[#0f766e]', active);
      btn.classList.toggle('shadow-xs', active);
      btn.classList.toggle('text-slate-600', !active);
    });
    this.resetSimulation();
  }

  setTool(tool) {
    this.activeTool = tool;
    const windBtn = document.getElementById('tool-wind');
    const hawkBtn = document.getElementById('tool-hawk');
    if (tool === 'wind') {
      windBtn.className = 'tool-btn nordic-btn rounded-lg bg-[#0f766e] px-2.5 py-1 text-xs font-semibold text-white';
      hawkBtn.className = 'tool-btn nordic-btn rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100';
    } else {
      hawkBtn.className = 'tool-btn nordic-btn rounded-lg bg-[#e11d48] px-2.5 py-1 text-xs font-semibold text-white';
      windBtn.className = 'tool-btn nordic-btn rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100';
    }
  }

  togglePause() {
    this.paused = !this.paused;
    document.getElementById('play-icon').textContent = this.paused ? '▶' : '⏸';
    document.getElementById('play-label').textContent = this.paused ? 'Play' : 'Pause';
    document.getElementById('btn-step').disabled = !this.paused;
    document.getElementById('status-dot').className = this.paused
      ? 'h-2 w-2 rounded-full bg-amber-500'
      : 'h-2 w-2 rounded-full bg-emerald-500';
    document.getElementById('status-text').textContent = this.paused
      ? 'Paused · Press Step (S) to advance 1 frame'
      : 'Flocking active · Click to place Wind, Right-click for Hawk';
  }

  stepOnce() {
    if (!this.paused) return;
    this._update(1 / 60);
    this._render();
  }

  toggleAutoSolve() {
    this.autoSolve = !this.autoSolve;
    const btn = document.getElementById('btn-autosolve');
    if (this.autoSolve) {
      btn.classList.add('bg-[#0f766e]', 'text-white');
      btn.classList.remove('bg-[#0f766e]/10', 'text-[#0f766e]');
      btn.textContent = '✨ Auto-Solving';
    } else {
      btn.classList.remove('bg-[#0f766e]', 'text-white');
      btn.classList.add('bg-[#0f766e]/10', 'text-[#0f766e]');
      btn.textContent = '✨ Auto-Solve';
    }
  }

  toggleMute() {
    this.sound.muted = !this.sound.muted;
    document.getElementById('mute-icon').textContent = this.sound.muted ? '🔇' : '🔊';
    document.getElementById('mute-label').textContent = this.sound.muted ? 'Muted' : 'Sound On';
  }

  resetSimulation() {
    this.boids = [];
    this.winds = [];
    this.hawks = [];
    this.particles = [];
    this.score = 0;
    this.gatesCleared = 0;
    this.combo = 1;
    this.comboTimer = 0;

    this._syncFlockSize();

    if (this.mode !== 'sandbox') {
      this._spawnGate();
    } else {
      this.gate = null;
    }

    if (this.mode === 'hawk-storm') {
      this.hawks.push(new Hawk(this.width * 0.2, this.height * 0.25, true));
    }

    this._updateHUD(0, 0);
  }

  _syncFlockSize() {
    const target = Math.round(this.params.flockSize);
    while (this.boids.length < target) {
      const margin = 70;
      const x = margin + Math.random() * Math.max(80, this.width - margin * 2);
      const y = margin + Math.random() * Math.max(80, this.height - margin * 2);
      this.boids.push(new Boid(x, y, this.boids.length));
    }
    if (this.boids.length > target) {
      this.boids.length = target;
    }
    document.getElementById('flock-count-badge').textContent = `${target} boids`;
  }

  _spawnGate() {
    const pad = 95;
    const x = pad + Math.random() * Math.max(100, this.width - pad * 2);
    const y = pad + Math.random() * Math.max(100, this.height - pad * 2);
    this.gate = new SkyGate(x, y);
  }

  _spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 2.4;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        color,
        size: 2 + Math.random() * 2.2,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Core Craig Reynolds Boids Algorithm + Herding Forces
  // -------------------------------------------------------------------------
  _update(dt) {
    const stepScale = Math.min(dt * 60, 2.0);
    const pRadius = this.params.perception;
    const pRadiusSq = pRadius * pRadius;
    const sepRadius = pRadius * 0.45;
    const sepRadiusSq = sepRadius * sepRadius;

    // Auto-Solve: place gentle guiding wind attractors toward the active gate
    if (this.autoSolve && this.gate) {
      this.autoTimer += dt;
      if (this.autoTimer >= 0.45) {
        this.autoTimer = 0;
        const center = this._getFlockCenter();
        const toGate = Vec.sub(this.gate.pos, center);
        const dist = Vec.mag(toGate);
        if (dist > 25) {
          const dir = Vec.normalize(toGate);
          const wx = Math.max(40, Math.min(this.width - 40, center.x + dir.x * Math.min(130, dist * 0.7)));
          const wy = Math.max(40, Math.min(this.height - 40, center.y + dir.y * Math.min(130, dist * 0.7)));
          this.winds.push(new WindAttractor(wx, wy, true));
        }
      }
    }

    // Update winds
    for (let i = this.winds.length - 1; i >= 0; i--) {
      this.winds[i].life -= dt;
      this.winds[i].spin += dt * 2.8;
      if (this.winds[i].life <= 0) {
        this.winds.splice(i, 1);
      }
    }

    // Update hawks
    for (let i = this.hawks.length - 1; i >= 0; i--) {
      const h = this.hawks[i];
      if (!h.autonomous) {
        h.life -= dt;
        if (h.life <= 0) {
          this.hawks.splice(i, 1);
          continue;
        }
      } else if (this.boids.length > 0) {
        // Autonomous hawk chases flock center with smooth turning
        const center = this._getFlockCenter();
        const desired = Vec.scale(Vec.normalize(Vec.sub(center, h.pos)), 2.85);
        const steer = Vec.limit(Vec.sub(desired, h.vel), 0.06);
        h.vel = Vec.limit(Vec.add(h.vel, Vec.scale(steer, stepScale)), 2.95);
      }
      h.pos.x += h.vel.x * stepScale;
      h.pos.y += h.vel.y * stepScale;
      this._bounceSoft(h, 45, 0.25);
    }

    // Compute Reynolds steering for each boid
    let totalSpeed = 0;
    let sumVx = 0;
    let sumVy = 0;

    for (let i = 0; i < this.boids.length; i++) {
      const b = this.boids[i];
      let sepX = 0, sepY = 0, sepCount = 0;
      let aliX = 0, aliY = 0, aliCount = 0;
      let cohX = 0, cohY = 0, cohCount = 0;

      for (let j = 0; j < this.boids.length; j++) {
        if (i === j) continue;
        const other = this.boids[j];
        const dx = other.pos.x - b.pos.x;
        const dy = other.pos.y - b.pos.y;
        const dSq = dx * dx + dy * dy;

        if (dSq < pRadiusSq && dSq > 1e-6) {
          // Alignment & Cohesion accumulation
          aliX += other.vel.x;
          aliY += other.vel.y;
          aliCount++;

          cohX += other.pos.x;
          cohY += other.pos.y;
          cohCount++;

          // Separation accumulation (tighter radius, inverse-distance weighted)
          if (dSq < sepRadiusSq) {
            const dist = Math.sqrt(dSq);
            sepX -= (dx / dist) / dist;
            sepY -= (dy / dist) / dist;
            sepCount++;
          }
        }
      }

      let steerSep = { x: 0, y: 0 };
      let steerAli = { x: 0, y: 0 };
      let steerCoh = { x: 0, y: 0 };

      if (sepCount > 0) {
        const desired = Vec.scale(Vec.normalize({ x: sepX / sepCount, y: sepY / sepCount }), this.params.maxSpeed);
        steerSep = Vec.limit(Vec.sub(desired, b.vel), this.params.maxForce);
      }
      if (aliCount > 0) {
        const desired = Vec.scale(Vec.normalize({ x: aliX / aliCount, y: aliY / aliCount }), this.params.maxSpeed);
        steerAli = Vec.limit(Vec.sub(desired, b.vel), this.params.maxForce);
      }
      if (cohCount > 0) {
        const center = { x: cohX / cohCount, y: cohY / cohCount };
        const desired = Vec.scale(Vec.normalize(Vec.sub(center, b.pos)), this.params.maxSpeed);
        steerCoh = Vec.limit(Vec.sub(desired, b.vel), this.params.maxForce);
      }

      b.debugForces.sep = Vec.scale(steerSep, this.params.separation);
      b.debugForces.ali = Vec.scale(steerAli, this.params.alignment);
      b.debugForces.coh = Vec.scale(steerCoh, this.params.cohesion);

      b.acc.x = b.debugForces.sep.x + b.debugForces.ali.x + b.debugForces.coh.x;
      b.acc.y = b.debugForces.sep.y + b.debugForces.ali.y + b.debugForces.coh.y;

      // Wind attractors
      for (const w of this.winds) {
        const dSq = Vec.distSq(b.pos, w.pos);
        if (dSq < w.radius * w.radius && dSq > 9) {
          const dist = Math.sqrt(dSq);
          const falloff = 1 - dist / w.radius;
          const pull = Vec.scale(Vec.normalize(Vec.sub(w.pos, b.pos)), w.strength * falloff);
          b.acc.x += pull.x;
          b.acc.y += pull.y;
        }
      }

      // Hawk predator evasion
      for (const h of this.hawks) {
        const dSq = Vec.distSq(b.pos, h.pos);
        if (dSq < h.fearRadius * h.fearRadius && dSq > 1) {
          const dist = Math.sqrt(dSq);
          const panic = (1 - dist / h.fearRadius) * 0.65;
          const flee = Vec.scale(Vec.normalize(Vec.sub(b.pos, h.pos)), panic);
          b.acc.x += flee.x;
          b.acc.y += flee.y;
        }
      }

      // Soft boundary steering keeps flock inside sky arena
      const margin = 52;
      const turnForce = 0.22;
      if (b.pos.x < margin) b.acc.x += turnForce;
      if (b.pos.x > this.width - margin) b.acc.x -= turnForce;
      if (b.pos.y < margin) b.acc.y += turnForce;
      if (b.pos.y > this.height - margin) b.acc.y -= turnForce;

      // Integrate velocity & position
      b.vel.x += b.acc.x * stepScale;
      b.vel.y += b.acc.y * stepScale;

      const spd = Vec.mag(b.vel);
      if (spd > this.params.maxSpeed) {
        b.vel = Vec.scale(Vec.normalize(b.vel), this.params.maxSpeed);
      } else if (spd < this.params.minSpeed && spd > 1e-5) {
        b.vel = Vec.scale(Vec.normalize(b.vel), this.params.minSpeed);
      }

      b.pos.x += b.vel.x * stepScale;
      b.pos.y += b.vel.y * stepScale;
      b.wingPhase += dt * (7 + spd * 2.2);

      if (b.gateCooldown > 0) b.gateCooldown -= dt;

      // Sky-Gate scoring check
      if (this.gate && b.gateCooldown <= 0) {
        if (Vec.distSq(b.pos, this.gate.pos) < this.gate.radius * this.gate.radius) {
          b.gateCooldown = 1.6;
          this.gate.progress++;
          this.score += 10 * this.combo;
          this.comboTimer = 2.6;
          this.sound.playGateChime(this.combo);
          this._spawnBurst(this.gate.pos.x, this.gate.pos.y, '#0f766e', 6);

          if (this.gate.progress >= this.gate.quota) {
            this.gatesCleared++;
            this.combo = Math.min(6, this.combo + 1);
            this._spawnBurst(this.gate.pos.x, this.gate.pos.y, '#d97706', 18);
            this._spawnGate();
          }
        }
      }

      const finalSpd = Vec.mag(b.vel);
      totalSpeed += finalSpd;
      if (finalSpd > 1e-5) {
        sumVx += b.vel.x / finalSpd;
        sumVy += b.vel.y / finalSpd;
      }
    }

    if (this.gate) {
      this.gate.pulse += dt * 3.2;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * stepScale;
      pt.y += pt.vy * stepScale;
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    const n = Math.max(1, this.boids.length);
    const order = Math.hypot(sumVx / n, sumVy / n);
    const avgSpeed = totalSpeed / n;
    this._updateHUD(order, avgSpeed);
  }

  _bounceSoft(entity, margin, turn) {
    if (entity.pos.x < margin) entity.vel.x += turn;
    if (entity.pos.x > this.width - margin) entity.vel.x -= turn;
    if (entity.pos.y < margin) entity.vel.y += turn;
    if (entity.pos.y > this.height - margin) entity.vel.y -= turn;
  }

  _getFlockCenter() {
    if (this.boids.length === 0) return { x: this.width / 2, y: this.height / 2 };
    let x = 0, y = 0;
    for (const b of this.boids) {
      x += b.pos.x;
      y += b.pos.y;
    }
    return { x: x / this.boids.length, y: y / this.boids.length };
  }

  _updateHUD(order, avgSpeed) {
    document.getElementById('hud-score').textContent = this.score.toLocaleString();
    document.getElementById('hud-gates').textContent = this.gatesCleared;
    document.getElementById('hud-order').textContent = order.toFixed(2);
    document.getElementById('hud-speed').textContent = avgSpeed.toFixed(1);
    document.getElementById('hud-fps').textContent = this.fps;
  }

  // -------------------------------------------------------------------------
  // Canvas Rendering (Nordic Minimal Aesthetic)
  // -------------------------------------------------------------------------
  _render() {
    const ctx = this.ctx;

    // Subtle Nordic sky gradient
    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, '#e0f2fe');
    grad.addColorStop(0.55, '#f1f5f9');
    grad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const grid = 48;
    ctx.beginPath();
    for (let x = grid; x < this.width; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = grid; y < this.height; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Draw Sky-Gate
    if (this.gate) {
      this._drawGate(ctx, this.gate);
    }

    // Draw Wind Attractors
    for (const w of this.winds) {
      const alpha = Math.min(1, w.life / w.maxLife);
      ctx.save();
      ctx.translate(w.pos.x, w.pos.y);
      ctx.rotate(w.spin);
      ctx.strokeStyle = w.auto
        ? `rgba(15, 118, 110, ${0.26 * alpha})`
        : `rgba(2, 132, 199, ${0.42 * alpha})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, 22 + Math.sin(w.spin * 1.5) * 3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = w.auto
        ? `rgba(15, 118, 110, ${0.55 * alpha})`
        : `rgba(2, 132, 199, ${0.75 * alpha})`;
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Boids & optional vectors
    for (let i = 0; i < this.boids.length; i++) {
      const b = this.boids[i];
      if (this.showVectors) {
        this._drawVectors(ctx, b, i === 0);
      }
      this._drawBoid(ctx, b);
    }

    // Draw Hawks
    for (const h of this.hawks) {
      this._drawHawk(ctx, h);
    }

    // Draw Particles
    for (const pt of this.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawGate(ctx, g) {
    const pulseR = g.radius + Math.sin(g.pulse) * 3.5;
    const progressRatio = Math.min(1, g.progress / g.quota);

    ctx.save();
    ctx.translate(g.pos.x, g.pos.y);

    // Outer glow
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, pulseR + 18);
    glow.addColorStop(0, 'rgba(217, 119, 6, 0.20)');
    glow.addColorStop(1, 'rgba(217, 119, 6, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR + 18, 0, Math.PI * 2);
    ctx.fill();

    // Base ring
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Progress arc
    if (progressRatio > 0) {
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, -Math.PI / 2, -Math.PI / 2 + progressRatio * Math.PI * 2);
      ctx.stroke();
    }

    // Quota label
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${g.progress}/${g.quota}`, 0, 0);

    ctx.restore();
  }

  _drawBoid(ctx, b) {
    const angle = Math.atan2(b.vel.y, b.vel.x);
    const wingSpan = 5.4 + Math.sin(b.wingPhase) * 1.4;

    ctx.save();
    ctx.translate(b.pos.x, b.pos.y);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -wingSpan);
    ctx.lineTo(-3.2, 0);
    ctx.lineTo(-6, wingSpan);
    ctx.closePath();

    ctx.fillStyle = b.gateCooldown > 0.8 ? '#d97706' : '#0f766e';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  _drawHawk(ctx, h) {
    const angle = Math.atan2(h.vel.y, h.vel.x);
    ctx.save();
    ctx.translate(h.pos.x, h.pos.y);

    // Fear radius ring
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, h.fearRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-9, -10);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.fillStyle = '#e11d48';
    ctx.fill();
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  _drawVectors(ctx, b, showPerceptionRing) {
    if (showPerceptionRing) {
      ctx.strokeStyle = 'rgba(15, 118, 110, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.pos.x, b.pos.y, this.params.perception, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Velocity vector (slate)
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(b.pos.x, b.pos.y);
    ctx.lineTo(b.pos.x + b.vel.x * 6, b.pos.y + b.vel.y * 6);
    ctx.stroke();

    // Force vectors on leader boid (i === 0) for clarity
    if (showPerceptionRing) {
      const drawForce = (vec, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(b.pos.x, b.pos.y);
        ctx.lineTo(b.pos.x + vec.x * 160, b.pos.y + vec.y * 160);
        ctx.stroke();
      };
      drawForce(b.debugForces.sep, '#e11d48');
      drawForce(b.debugForces.ali, '#0284c7');
      drawForce(b.debugForces.coh, '#0f766e');
    }
  }

  _startLoop() {
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this._lastTime) / 1000);
      this._lastTime = now;

      this._frameCount++;
      if (now - this._fpsTimer >= 500) {
        this.fps = Math.round((this._frameCount * 1000) / (now - this._fpsTimer));
        this._frameCount = 0;
        this._fpsTimer = now;
      }

      if (!this.paused) {
        this._update(dt);
      }
      this._render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new BoidsSkyFlockApp();
});
