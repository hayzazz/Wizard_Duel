// Keyboard and touch. read() returns the movement vector plus any buttons pressed since last time.

const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const PRESS = { KeyJ: 'F', KeyK: 'I', KeyL: 'L', Space: 'C', Digit1: 'F', Digit2: 'I', Digit3: 'L', Enter: 'C' };

export class Input {
  constructor({ zone, base, knob, buttons }) {
    this.held = new Set();
    this.presses = [];
    this.stick = { x: 0, y: 0, id: null };
    this.enabled = false;
    this.onEscape = () => {};

    addEventListener('keydown', e => {
      if (e.code === 'Escape') { this.onEscape(); return; }
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
      if (MOVE[e.code]) { this.held.add(e.code); e.preventDefault(); }
      else if (PRESS[e.code]) { e.preventDefault(); if (!e.repeat) this.press(PRESS[e.code]); }
    });
    addEventListener('keyup', e => this.held.delete(e.code));
    addEventListener('blur', () => this.release());

    for (const b of buttons) {
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (!this.enabled) return;
        this.press(b.dataset.press);
        b.classList.add('down');
        navigator.vibrate?.(8);
      });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => b.classList.remove('down'));
    }

    // floating joystick: it appears wherever the thumb lands inside the zone
    const R = 52;
    let origin = null;
    const place = (el, x, y) => { el.style.left = x + 'px'; el.style.top = y + 'px'; };
    zone.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!this.enabled || this.stick.id !== null) return;
      this.stick.id = e.pointerId;
      zone.setPointerCapture?.(e.pointerId);
      origin = { x: e.clientX, y: e.clientY };
      const r = zone.getBoundingClientRect();
      base.classList.add('live');
      place(base, origin.x - r.left, origin.y - r.top);
      place(knob, R, R);
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.stick.id) return;
      let dx = e.clientX - origin.x, dy = e.clientY - origin.y;
      const d = Math.hypot(dx, dy);
      if (d > R) {                     // drag the base along behind a far-travelling thumb
        origin.x += dx * (1 - R / d); origin.y += dy * (1 - R / d);
        dx *= R / d; dy *= R / d;
        const r = zone.getBoundingClientRect();
        place(base, origin.x - r.left, origin.y - r.top);
      }
      this.stick.x = dx / R; this.stick.y = dy / R;
      place(knob, R + dx, R + dy);
    });
    const end = e => {
      if (e.pointerId !== this.stick.id) return;
      this.stick = { x: 0, y: 0, id: null };
      base.classList.remove('live');
      base.style.left = base.style.top = '';
      knob.style.left = knob.style.top = '';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
    this.endStick = () => end({ pointerId: this.stick.id });
    for (const el of [zone, ...buttons]) el.addEventListener('contextmenu', e => e.preventDefault());
  }

  press(p) { if (this.presses.length < 8) this.presses.push(p); }

  release() {
    this.held.clear();
    this.presses.length = 0;
    this.endStick?.();
  }

  read() {
    let mx = this.stick.x, my = this.stick.y;
    if (this.held.size) {
      let kx = 0, ky = 0;
      for (const code of this.held) { kx += MOVE[code][0]; ky += MOVE[code][1]; }
      kx = Math.sign(kx); ky = Math.sign(ky);
      const m = Math.hypot(kx, ky);
      if (m) { mx = kx / m; my = ky / m; }
    }
    return { mx, my, presses: this.presses.splice(0) };
  }
}
