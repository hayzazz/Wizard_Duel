// The computer opponent. It plays through the same inputs as a person.
import { ARENA_R, SPELLS, SPELL_IDS } from './config.js';
import { spellFor, aimOf } from './sim.js';

const LEVELS = {
  easy: { think: 0.5, press: 0.42, aimError: 0.30, dodge: 0.25, rest: 1.8, lead: 0 },
  normal: { think: 0.28, press: 0.24, aimError: 0.13, dodge: 0.6, rest: 0.8, lead: 0.5 },
  hard: { think: 0.14, press: 0.12, aimError: 0.03, dodge: 0.92, rest: 0.15, lead: 1 },
};
const AIMED = new Set(['fireball', 'beam', 'steam', 'zipzap', 'icicles', 'deafen']);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Bot {
  constructor(level = 'normal', index = 1, random = Math.random) {
    this.L = LEVELS[level] || LEVELS.normal;
    this.i = index;
    this.random = random;
    this.plan = null;
    this.pressT = 0.8;
    this.restT = 1.2;
    this.thinkT = 0;
    this.strafe = 1;
    this.aimT = 0;
    this.err = 0;
    this.move = { x: 0, y: 0 };
    this.dodging = new Map();
    this.prevFoe = null;
    this.vel = { x: 0, y: 0 };
  }

  // orb presses needed to reach a combo, given that the oldest orb drops first
  pressesFor(orbs, combo) {
    for (let drop = 0; drop <= orbs.length; drop++) {
      const need = [...combo];
      const keep = orbs.slice(drop);
      if (keep.every(o => { const k = need.indexOf(o); if (k < 0) return false; need.splice(k, 1); return true; })) {
        if (keep.length + need.length === 3 && orbs.length + need.length - 3 <= drop) return need;
      }
    }
    return [...combo];
  }

  choose(sim, d) {
    const me = sim.w[this.i], foe = sim.w[1 - this.i];
    const weight = {
      fireball: d > 3 ? 3 : 1.2, meteor: 2.4, beam: d < 11 ? 2.6 : 1, icicles: d < 9 ? 3 : 1.2,
      blizzard: sim.zones.some(z => z.k === 'blizzard' && z.o === this.i) ? 0.2 : 2,
      steam: d < 5.5 ? 3.5 : 0.15, thunderclap: d < 3 ? 5 : 0.05,
      zipzap: d > 2 && d < 8.5 ? 2.2 : 0.6,
      deafen: d < 6.5 ? 3 : 0.1,
      armor: me.armor > 0 ? 0 : me.hp < 75 ? 4 : 0.8,
    };
    if (foe.stun > 0) { weight.thunderclap *= 3; weight.meteor *= 2; }
    const ready = SPELL_IDS.filter(id => me.cd[id] <= 0.6 && !sim.w[this.i].chan && !(id === 'armor' && me.armor > 0));
    let total = 0;
    for (const id of ready) total += weight[id];
    let r = this.random() * total;
    for (const id of ready) { r -= weight[id]; if (r <= 0) return id; }
    return null;
  }

  input(sim, dt) {
    const me = sim.w[this.i], foe = sim.w[1 - this.i], L = this.L;
    const presses = [];
    if (sim.over || me.hp <= 0) return { mx: 0, my: 0, presses };
    if (this.prevFoe && dt > 0) {
      this.vel.x += ((foe.x - this.prevFoe.x) / dt - this.vel.x) * 0.15;
      this.vel.y += ((foe.y - this.prevFoe.y) / dt - this.vel.y) * 0.15;
    }
    this.prevFoe = { x: foe.x, y: foe.y };
    const dx = foe.x - me.x, dy = foe.y - me.y, d = Math.hypot(dx, dy) || 0.01;

    this.restT -= dt;
    this.pressT -= dt;
    if (!this.plan && this.restT <= 0 && !me.cast && !me.chan) {
      const s = this.choose(sim, d);
      if (s) { this.plan = s; this.aimT = 0; this.err = (this.random() * 2 - 1) * L.aimError; }
      else this.restT = 0.3;
    }

    // collect the orbs
    if (this.plan && this.pressT <= 0 && spellFor(me.orbs) !== this.plan && sim.count <= 0) {
      const need = this.pressesFor(me.orbs, SPELLS[this.plan].combo);
      if (need.length) { presses.push(need[0]); this.pressT = L.press * (0.7 + this.random() * 0.6); }
    }

    // where to walk
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = L.think;
      if (this.random() < 0.12) this.strafe *= -1;
      const want = me.hp < 35 ? 8.5 : me.orbs.includes('F') ? 6.5 : 5.5;
      const toward = Math.max(-1, Math.min(1, (d - want) / 3));
      let mx = (dx / d) * toward - (dy / d) * 0.85 * this.strafe;
      let my = (dy / d) * toward + (dx / d) * 0.85 * this.strafe;
      const heart = sim.pickups[0];
      if (heart && me.hp < 82 && Math.hypot(heart.x - me.x, heart.y - me.y) < d + 2) {
        mx = heart.x - me.x; my = heart.y - me.y;
      }
      const r = Math.hypot(me.x, me.y);
      if (r > ARENA_R - 2) { mx -= (me.x / r) * 1.4; my -= (me.y / r) * 1.4; this.strafe *= this.random() < 0.3 ? -1 : 1; }
      const m = Math.hypot(mx, my) || 1;
      this.move = { x: mx / m, y: my / m };
    }
    let { x: mx, y: my } = this.move;

    // get out of danger
    for (const z of sim.zones) {
      if (z.o === this.i || z.k === 'deafen') continue;
      const radius = SPELLS[z.k].radius;
      const zx = me.x - z.x, zy = me.y - z.y, zd = Math.hypot(zx, zy);
      if (zd < radius + 0.8 && this.notices(z.id)) {
        if (zd < 0.2) { mx = -z.x || 1; my = -z.y; } else { mx = zx / zd; my = zy / zd; }
      }
    }
    for (const p of sim.proj) {
      if (p.o === this.i || p.k === 'bolt') continue;
      const rx = me.x - p.x, ry = me.y - p.y, sp = Math.hypot(p.vx, p.vy);
      const along = (rx * p.vx + ry * p.vy) / sp, side = (rx * p.vy - ry * p.vx) / sp;
      if (along > 0 && along < 7 && Math.abs(side) < 1.8 && this.notices(p.id)) {
        const s = side >= 0 ? 1 : -1;
        mx = (p.vy / sp) * s; my = (-p.vx / sp) * s;
      }
    }

    // turn to aim, then cast
    const aimAt = speed => {
      const lead = speed ? (d / speed + 0.3) * L.lead : 0;
      return Math.atan2(foe.y + this.vel.y * lead - me.y, foe.x + this.vel.x * lead - me.x) + this.err;
    };
    if (me.chan) {
      const a = aimAt(0);
      const k = d > 4 || me.chan.s === 'steam' ? 0.75 : 0.2;
      mx = Math.cos(a) * k; my = Math.sin(a) * k;
    } else if (this.plan && !me.cast && spellFor(me.orbs) === this.plan && me.cd[this.plan] <= 0 && me.silence <= 0 && sim.count <= 0) {
      const id = this.plan;
      let fire = false;
      if (AIMED.has(id)) {
        const a = aimAt(id === 'fireball' || id === 'icicles' ? SPELLS[id].speed : 0);
        this.aimT += dt;
        const k = id === 'steam' && d > 4 ? 1 : 0.3;
        mx = Math.cos(a) * k; my = Math.sin(a) * k;
        const ok = Math.abs(wrap(aimOf(me.face) - a)) < 0.21 && this.aimT > L.think;
        const inRange = id !== 'steam' || d < SPELLS.steam.range - 0.5;
        fire = (ok && inRange) || this.aimT > 2.2;
      } else if (id === 'thunderclap') {
        this.aimT += dt;
        mx = dx / d; my = dy / d;
        fire = d < SPELLS.thunderclap.radius * 0.8;
        if (this.aimT > 2.5) this.plan = null;
      } else fire = true;
      if (fire) {
        presses.push('C');
        this.plan = null;
        this.restT = L.rest * (0.6 + this.random());
      }
    }
    if (this.plan && me.cd[this.plan] > 1) this.plan = null;
    return { mx, my, presses };
  }

  notices(id) {
    if (!this.dodging.has(id)) this.dodging.set(id, this.random() < this.L.dodge);
    if (this.dodging.size > 60) this.dodging.delete(this.dodging.keys().next().value);
    return this.dodging.get(id);
  }
}
