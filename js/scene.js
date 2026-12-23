// Turns a game snapshot (and the events since the last frame) into pictures.
import { GL } from './gl.js';
import { ARENA_R, SPELLS, ORB, PICKUP, MAX_HP } from './config.js';
import { dirOf, aimOf, DIR_STEP, TAU } from './sim.js';

const ELEV = 42 * Math.PI / 180;
export const SIN = Math.sin(ELEV), COS = Math.cos(ELEV);
const ELEMENT_TINT = { F: [1, 0.5, 0.2], I: [0.45, 0.8, 1], L: [1, 0.9, 0.35] };
const ORB_SPRITE = { F: 'orb_fire', I: 'orb_ice', L: 'orb_light' };
const SEG_LEN = 1.6;
const BIG = 0.885;          // drawn size of the wizards

export class Scene {
  constructor(canvas, overlay, assets, { lowRes = false } = {}) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.ctx = overlay.getContext('2d');
    this.g = new GL(canvas);
    this.assets = assets;
    this.meta = assets.meta;
    this.pages = assets.images.pages.map(img => this.g.texture(img, lowRes ? 0.5 : 1));
    this.arena = this.g.texture(assets.images.arena, lowRes ? 0.6 : 1);
    this.view = { ppu: 20, cx: 0, cy: 0 };
    this.dpr = 1;
    this.opts = { shake: true, numbers: true };
    this.reset();
  }

  reset() {
    this.fx = [];
    this.numbers = [];
    this.count = 0;
    this.time = 0;
    this.shake = 0;
    this.flash = 0;
    this.list = [];
  }

  // fit the arena into the stage rectangle (CSS pixels)
  resize(cssW, cssH, stage) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (const c of [this.canvas, this.overlay]) {
      c.width = Math.round(cssW * this.dpr); c.height = Math.round(cssH * this.dpr);
    }
    const tall = cssH > cssW;
    // Upright: the arena has one size and place for a given screen width, whatever the height or the controls.
    // k matches --k in css/style.css; 20.5 world units span 402 design points, centred 320 points down.
    const k = Math.min(cssW / 402, cssH / 700);
    const safeTop = parseFloat(getComputedStyle(document.getElementById('hud')).paddingTop) || 0;
    const ppu = tall ? k * 402 / (2 * ARENA_R + 1.5)
      : Math.min(stage.width / (2 * ARENA_R + 1.5), stage.height / (2 * ARENA_R * SIN + 1.8));
    this.fit = {
      ppu: ppu * this.dpr,
      cx: (stage.left + stage.width / 2) * this.dpr,
      cy: (tall ? safeTop + 320 * k
        : stage.top + Math.min(stage.height / 2 + 0.9 * ppu, (ARENA_R * SIN + 2.5) * ppu)) * this.dpr,
    };
    this.view = { ...this.fit };
  }

  sx(x) { return this.view.cx + x * this.view.ppu; }
  sy(y, z = 0) { return this.view.cy + (y * SIN - z * COS) * this.view.ppu; }

  sprite(name, frame, dir, x, y, z = 0, { scale = 1, alpha = 1, add = 0, recolor = 0, flash = 0, tint = null } = {}) {
    const s = this.meta.sprites[name];
    if (!s || alpha <= 0.01) return;
    frame = ((Math.floor(frame) % s.frames) + s.frames) % s.frames;
    const o = (frame * s.dirs + (s.dirs > 1 ? dir : 0)) * 7;
    const f = s.f;
    const k = this.view.ppu / s.ppu * scale;
    this.g.quad(this.pages[f[o]], f[o + 1], f[o + 2], f[o + 3], f[o + 4],
      this.sx(x) - f[o + 5] * k, this.sy(y, z) - f[o + 6] * k, f[o + 3] * k, f[o + 4] * k,
      tint ? tint[0] : 1, tint ? tint[1] : 1, tint ? tint[2] : 1, alpha, add, recolor, flash);
  }

  spawn(sprite, x, y, z, dur, opts = {}) {
    this.fx.push({ sprite, x, y, z, dur, t: 0, layer: 'mid', ...opts });
  }

  // ------------------------------------------------------------ events
  event(ev, snap) {
    const w = ev.p !== undefined ? snap.w[ev.p] : null;
    switch (ev.e) {
      case 'explode':
        this.spawn('explosion', ev.x, ev.y, 1.0, 0.65, { add: 0.15 });
        this.shake = Math.max(this.shake, 0.45); break;
      case 'meteorHit':
        this.spawn('explosion', ev.x, ev.y, 0.6, 0.7, { add: 0.15, scale: 0.95 });
        this.spawn('crater', ev.x, ev.y, 0, 4.5, { layer: 'ground', still: true, fade: 2, scale: SPELLS.meteor.radius / 2 });
        this.shake = Math.max(this.shake, 0.7); break;
      case 'shatter': this.spawn('shatter', ev.x, ev.y, 1.1, 0.4); break;
      case 'spark': this.spawn('spark', ev.x, ev.y, 1.1, 0.22, { scale: 0.6, add: 0.4 }); break;
      case 'fizzle':
        if (ev.k === 'fireball') this.spawn('explosion', ev.x, ev.y, 1.0, 0.5, { scale: 0.45, add: 0.15 });
        else if (ev.k === 'icicle') this.spawn('shatter', ev.x, ev.y, 1.1, 0.35, { scale: 0.6 });
        else this.spawn('spark', ev.x, ev.y, 1.1, 0.2, { scale: 0.4, add: 0.4 });
        break;
      case 'zip': {
        const dist = Math.hypot(ev.x2 - ev.x1, ev.y2 - ev.y1);
        const ux = (ev.x2 - ev.x1) / (dist || 1), uy = (ev.y2 - ev.y1) / (dist || 1);
        const n = Math.ceil(dist / SEG_LEN);
        for (let i = 0; i < n; i++) {
          const a = Math.min(dist, (i + 0.5) * SEG_LEN);
          this.spawn('zip_seg', ev.x1 + ux * a, ev.y1 + uy * a, 1.1, 0.38,
            { dir: ev.d, offset: i, add: 0.5, fadeAll: true, rate: 24 });
        }
        for (const [x, y] of [[ev.x1, ev.y1], [ev.x2, ev.y2]]) this.spawn('spark', x, y, 1.1, 0.3, { add: 0.4 });
        break;
      }
      case 'thunder':
        this.spawn('thunder_ground', ev.x, ev.y, 0, 0.75, { layer: 'ground', add: 0.25, scale: SPELLS.thunderclap.radius / 3 });
        this.spawn('thunder_bolt', ev.x, ev.y, 0, 0.5, { layer: 'top', add: 0.35, scale: 1.15 });
        this.spawn('spark', ev.x, ev.y, 0.5, 0.35, { scale: 1.6, add: 0.5 });
        this.shake = Math.max(this.shake, 0.8); this.flash = 0.45; break;
      case 'heal':
        if (!ev.dot) this.spawn('heal', 0, 0, 0, 0.8, { follow: ev.p, scale: ev.a >= 5 ? 1 : 0.65, add: 0.2 });
        this.number(w, '+' + ev.a, '#7dff9a', ev.dot ? 0.8 : 1); break;
      case 'pickup': this.spawn('spark', ev.x, ev.y, 0.8, 0.3, { add: 0.3 }); break;
      case 'spawn': this.spawn('spark', ev.x, ev.y, 0.8, 0.35, { add: 0.3 }); break;
      case 'dmg':
        this.number(w, '-' + ev.a, ev.p === this.me ? '#ff6b5e' : '#ffe27a', ev.dot ? 0.85 : 1.15);
        if (!ev.dot) this.spawn('spark', w.x, w.y, 1.3, 0.22, { add: 0.3, scale: 0.8 });
        break;
      case 'release':
        if (ev.s === 'armor') this.spawn('shatter', ev.x, ev.y, 1.3, 0.5, { scale: 1.3 });
        break;
      case 'armorEnd': this.spawn('shatter', w.x, w.y, 1.2, 0.5, { scale: 1.2 }); break;
      case 'deny': if (ev.p === this.me) this.number(w, '✕', '#c9c2d8', 0.9); break;
    }
  }

  number(w, text, color, size) {
    if (!this.opts.numbers || !w) return;
    const spread = [-0.9, 0.9, 0, -0.45, 0.45][this.count++ % 5];    // so two hits at once stay legible
    this.numbers.push({ x: w.x + spread, y: w.y, z: 3.6 + (this.count % 2) * 0.45, text, color, size, t: 0 });
  }

  // ------------------------------------------------------------ frame
  draw(snap, events, dt, me) {
    this.me = me;
    this.time += dt;
    const T = this.time;
    for (const e of events) this.event(e, snap);

    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash = Math.max(0, this.flash - dt * 2.6);
    const sh = this.opts.shake ? this.shake * this.shake * this.fit.ppu * 0.55 : 0;
    this.view = { ppu: this.fit.ppu, cx: this.fit.cx + (Math.random() - 0.5) * sh, cy: this.fit.cy + (Math.random() - 0.5) * sh };

    this.g.begin();
    this.drawArena();
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter(f => f.t < f.dur);

    this.drawGround(snap, T);
    this.list.length = 0;
    this.collectWizards(snap, T);
    this.collectThings(snap, T);
    this.collectFx(snap, 'mid');
    this.list.sort((a, b) => a.y - b.y);
    for (const item of this.list) item.draw();
    this.drawSky(snap, T);
    this.g.flush();
    this.drawOverlay(snap, dt);
  }

  drawArena() {
    const a = this.meta.arena, k = this.view.ppu / a.ppu;
    this.g.quad(this.arena, 0, 0, this.arena.w, this.arena.h,
      this.view.cx - a.ox * k, this.view.cy - a.oy * k, a.w * k, a.h * k, 1, 1, 1, 1, 0, 0, 0);
  }

  drawGround(snap, T) {
    this.collectFx(snap, 'ground', true);
    for (const z of snap.zones) {
      if (z.k === 'blizzard') {
        const S = SPELLS.blizzard;
        const a = Math.min(1, z.t / 0.4, (S.duration - z.t) / 0.6);
        this.sprite('blizz_ground', 0, 0, z.x, z.y, 0, { scale: S.radius / 4.25 * Math.min(1, 0.5 + z.t * 1.4), alpha: a * 0.68 });
      } else if (z.k === 'meteor') {
        const S = SPELLS.meteor, k = S.radius / 2;
        this.sprite('meteor_mark', T * 12, 0, z.x, z.y, 0, { scale: k * (1.12 - 0.12 * Math.min(1, z.t * 5)), alpha: 0.75 + 0.25 * Math.sin(T * 18) });
      }
    }
    for (let i = 0; i < 2; i++) {
      const w = snap.w[i];
      this.sprite('shadow', 0, 0, w.x, w.y, 0, { scale: 0.95, alpha: 0.5 });
      // team ring so each wizard is easy to pick out
      this.sprite('rune', 0, 0, w.x, w.y, 0, { scale: 0.52, alpha: w.hp > 0 ? 0.55 : 0, tint: i ? [1, 0.3, 0.3] : [0.35, 0.6, 1] });
      if (w.cast && w.hp > 0) {
        const c = ELEMENT_TINT[SPELLS[w.cast.s].combo[0]];
        const k = Math.min(1, w.cast.t / 0.2);
        this.sprite('rune', 0, 0, w.x, w.y, 0, { scale: 0.7 + 0.42 * k, alpha: 0.9 * (1 - w.cast.t / SPELLS[w.cast.s].anim * 0.6), tint: c, add: 0.7 });
      }
    }
    for (const h of snap.pickups) this.sprite('shadow', 0, 0, h.x, h.y, 0, { scale: 0.7, alpha: 0.4 });
    for (const p of snap.proj) this.sprite('shadow', 0, 0, p.x, p.y, 0, { scale: p.k === 'fireball' ? 1.3 : 0.45, alpha: 0.35 });
  }

  animOf(snap, i) {
    const w = snap.w[i], T = this.time;
    const n = name => this.meta.sprites['w_' + name].frames;
    if (w.hp <= 0) return ['death', Math.min(n('death') - 1, Math.floor(w.deadT / 1.1 * n('death')))];
    if (snap.over && snap.winner === i) return ['victory', Math.floor(T * 11) % n('victory')];
    if (w.chan) return [w.chan.s === 'beam' ? 'beamloop' : 'steamloop', Math.floor(T * 12) % 4];
    if (w.cast) return [w.cast.s, Math.min(n(w.cast.s) - 1, Math.floor(w.cast.t / SPELLS[w.cast.s].anim * n(w.cast.s)))];
    if (w.stun > 0) return ['hit', Math.floor(T * 14) % 2];
    if (w.hitT > 0) return ['hit', Math.min(2, Math.floor((0.32 - w.hitT) / 0.32 * 3))];
    if (w.moving) return ['walk', Math.floor(w.walk * 2.1) % n('walk')];
    return ['idle', Math.floor(T * 6 + i * 3) % n('idle')];
  }

  // where the staff crystal is, as an offset from the wizard's feet in screen pixels
  gem(anim, frame, dir) {
    const p = this.meta.gem[`${anim}_${frame}_${dir}`], a = this.meta.anchor;
    const k = this.view.ppu / this.meta.sprites['w_idle'].ppu;
    return p ? [(p[0] - a[0]) * k * BIG, (p[1] - a[1]) * k * BIG] : [0, -1.5 * this.view.ppu * BIG];
  }

  collectWizards(snap, T) {
    const L = this.list;
    for (let i = 0; i < 2; i++) {
      const w = snap.w[i], dir = dirOf(w.face);
      const [anim, frame] = this.animOf(snap, i);
      const tint = w.slowed ? [0.62, 0.84, 1.15] : null;
      const flash = w.hitT > 0.22 ? 0.55 : 0;
      w.orbs.split('').forEach((o, k) => {
        if (w.hp <= 0) return;
        const a = T * 2.3 + k * TAU / 3 + i * 1.3;
        const ox = w.x + Math.cos(a) * 1.05, oy = w.y + Math.sin(a) * 0.92;
        L.push({ y: oy, draw: () => this.sprite(ORB_SPRITE[o], T * 12 + k * 3, 0, ox, oy, 1.3 + 0.1 * Math.sin(T * 3 + k * 2), { add: 0.3 }) });
      });
      L.push({
        y: w.y, draw: () => {
          this.sprite('w_' + anim, frame, dir, w.x, w.y, 0, { scale: BIG, recolor: i, tint, flash });
          if (w.armor > 0 && w.hp > 0) {
            const S = SPELLS.armor, inT = Math.min(1, (S.duration - w.armor) / 0.25);
            const blink = w.armor < 1.5 ? 0.55 + 0.45 * Math.sin(T * 20) : 1;
            this.sprite('icearmor', T * 8, dir, w.x, w.y, 0, { scale: BIG * (0.8 + 0.2 * inT), alpha: 0.92 * blink });
          }
          if (w.stun > 0) this.sprite('paralyze', T * 20, 0, w.x, w.y, 1.1, { scale: BIG, add: 0.6 });
          if (w.silence > 0 && w.hp > 0) this.sprite('silenced', T * 10, 0, w.x, w.y, 4.25, { add: 0.25 });
        },
      });
      if (w.chan && w.hp > 0) this.collectChannel(snap, i, anim, frame, dir, T);
    }
  }

  collectChannel(snap, i, anim, frame, dir, T) {
    const w = snap.w[i], c = w.chan, a = aimOf(w.face), ux = Math.cos(a), uy = Math.sin(a);
    const S = SPELLS[c.s];
    const fade = Math.min(1, c.t / 0.15, (S.duration - c.t) / 0.25);
    if (c.s === 'steam') {
      const x = w.x + ux * 0.45, y = w.y + uy * 0.45;
      this.list.push({ y: w.y + uy * 3 + 0.2, draw: () => this.sprite('steam', T * 17, dir, x, y, 1.0, { scale: Math.min(1, 0.4 + c.t * 2.4), alpha: fade * 0.92 }) });
      return;
    }
    const START = 2.0, Z = 1.15;
    for (let s = START; s < c.len - 0.15; s += SEG_LEN) {
      const len = Math.min(SEG_LEN, c.len - s), mid = s + Math.max(len, SEG_LEN * 0.6) / 2;
      const x = w.x + ux * mid, y = w.y + uy * mid;
      this.list.push({ y, draw: () => this.sprite('beam_seg', T * 20, dir, x, y, Z, { alpha: fade, add: 0.45 }) });
    }
    const [gx, gy] = this.gem(anim, frame, dir);
    this.list.push({
      y: w.y + (uy > -0.2 ? 0.05 : -0.05), draw: () => {
        const k = this.view.ppu;
        this.sprite('beam_head', T * 16, 0, w.x + gx / k, w.y + (gy / k) / SIN, 0, { scale: 0.85 + 0.1 * Math.sin(T * 40), alpha: fade, add: 0.5 });
      },
    });
    const ex = w.x + ux * c.len, ey = w.y + uy * c.len;
    this.list.push({ y: ey + 0.3, draw: () => this.sprite('beam_head', T * 16 + 2, 0, ex, ey, Z, { scale: c.hit ? 1.45 : 0.9, alpha: fade, add: 0.5 }) });
  }

  collectThings(snap, T) {
    const L = this.list;
    for (const p of snap.proj) {
      const name = p.k === 'bolt' ? 'bolt_fire' : p.k;
      L.push({ y: p.y, draw: () => this.sprite(name, p.age * 15, p.d, p.x, p.y, 1.15, { add: p.k === 'icicle' ? 0.15 : 0.3, scale: p.k === 'fireball' ? 1.55 : 1 }) });
    }
    for (const h of snap.pickups) {
      if (h.life < 3 && Math.floor(T * 8) % 2) continue;
      L.push({ y: h.y, draw: () => this.sprite('heart', T * 10, 0, h.x, h.y, 0.85 + 0.16 * Math.sin(T * 3 + h.id)) });
    }
    for (const z of snap.zones) {
      if (z.k === 'deafen') {
        const S = SPELLS.deafen, reach = Math.max(0.8, Math.min(S.range, S.speed * z.t));
        const fade = Math.min(1, (S.range - reach) / 2 + 0.25);
        for (const [back, alpha] of [[0, 1], [1.5, 0.55]]) {          // the wave and its echo
          const r = reach - back;
          if (r > 0.5) L.push({ y: z.y + Math.sin(z.d * DIR_STEP) * r, draw: () => this.sprite('wave', T * 18, z.d, z.x, z.y, 0.8, { scale: r / 4.5, alpha: alpha * fade, add: 0.45 }) });
        }
        continue;
      }
      if (z.k !== 'meteor') continue;
      const S = SPELLS.meteor, p = (z.t - 0.3) / (S.delay - 0.3);
      if (p < 0) continue;
      const a = z.d * DIR_STEP, back = 4.5 * (1 - p);
      const x = z.x - Math.cos(a) * back, y = z.y - Math.sin(a) * back;
      L.push({ y: z.y + 0.1, draw: () => this.sprite('meteor', T * 14, z.d, x, y, 0.5 + 12 * (1 - p), { scale: 1.05, add: 0.1 }) });
    }
  }

  collectFx(snap, layer, immediate = false) {
    for (const f of this.fx) {
      if (f.layer !== layer) continue;
      const draw = () => {
        const s = this.meta.sprites[f.sprite];
        if (!s) return;
        const u = f.t / f.dur;
        let { x, y } = f;
        if (f.follow !== undefined) { x = snap.w[f.follow].x; y = snap.w[f.follow].y; }
        const frame = f.still ? 0 : f.rate ? f.t * f.rate + (f.offset || 0) : Math.min(s.frames - 1, u * s.frames);
        let alpha = 1;
        if (f.fade) alpha = Math.min(1, (f.dur - f.t) / f.fade);
        if (f.fadeAll) alpha = 1 - u * u;
        this.sprite(f.sprite, frame, f.dir || 0, x, y, f.z, { scale: f.scale || 1, add: f.add || 0, alpha });
      };
      if (immediate) draw();
      else this.list.push({ y: f.follow !== undefined ? snap.w[f.follow].y + 0.1 : f.y + 0.2, draw });
    }
  }

  drawSky(snap, T) {
    for (const z of snap.zones) {
      if (z.k !== 'blizzard') continue;
      const S = SPELLS.blizzard, a = Math.min(1, z.t / 0.5, (S.duration - z.t) / 0.8);
      this.sprite('blizz_storm', T * 15, 0, z.x, z.y, 0, { scale: S.radius / 4.25, alpha: a * 0.66 });
    }
    this.collectFx(snap, 'top', true);
  }

  drawOverlay(snap, dt) {
    const c = this.ctx, W = this.overlay.width, H = this.overlay.height, dpr = this.dpr, ppu = this.view.ppu;
    c.clearRect(0, 0, W, H);
    if (this.flash > 0 && this.opts.shake) {
      c.fillStyle = `rgba(255,244,190,${this.flash * 0.5})`;
      c.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 2; i++) {
      const w = snap.w[i];
      if (w.hp <= 0) continue;
      const bw = Math.max(34 * dpr, ppu * 2.1), bh = 5 * dpr;
      const x = this.sx(w.x) - bw / 2, y = this.sy(w.y, 3.75 * BIG);
      c.fillStyle = 'rgba(12,8,22,.78)';
      c.fillRect(x - dpr, y - dpr, bw + 2 * dpr, bh + 2 * dpr);
      c.fillStyle = i ? '#ff5468' : '#4d8dff';
      c.fillRect(x, y, bw * w.hp / MAX_HP, bh);
      if (i === this.me) {                      // marker over your own wizard
        c.beginPath();
        c.moveTo(x + bw / 2 - 5 * dpr, y - 9 * dpr);
        c.lineTo(x + bw / 2 + 5 * dpr, y - 9 * dpr);
        c.lineTo(x + bw / 2, y - 3 * dpr);
        c.fillStyle = '#fff6c9'; c.fill();
      }
    }
    c.textAlign = 'center';
    c.lineJoin = 'round';
    this.numbers = this.numbers.filter(n => (n.t += dt) < 0.9);
    for (const n of this.numbers) {
      c.globalAlpha = Math.min(1, (0.9 - n.t) * 3);
      const size = Math.round(13 * n.size * dpr);
      c.font = `800 ${size}px system-ui, sans-serif`;
      const x = this.sx(n.x), y = this.sy(n.y, n.z + n.t * 1.6);
      c.lineWidth = 3.5 * dpr; c.strokeStyle = 'rgba(20,10,30,.85)';
      c.strokeText(n.text, x, y);
      c.fillStyle = n.color; c.fillText(n.text, x, y);
    }
    c.globalAlpha = 1;
  }
}
