// Menus and the heads-up display (plain DOM on top of the canvas).
import { SPELLS, SPELL_IDS, MAX_HP } from './config.js';
import { spellFor, cooldownOf } from './sim.js';

export const $ = sel => document.querySelector(sel);
export const $$ = sel => [...document.querySelectorAll(sel)];

// cell order in assets/icons.webp
const ICONS = [...SPELL_IDS, 'F', 'I', 'L'];
export function iconStyle(el, id) {
  const i = ICONS.indexOf(id);
  el.style.backgroundImage = 'url(assets/icons.webp)';
  el.style.backgroundSize = ICONS.length * 100 + '% 100%';
  el.style.backgroundPosition = (i / (ICONS.length - 1)) * 100 + '% 0';
}

const DESCRIBE = {
  fireball: 'A huge, fast fireball that bursts on your rival.',
  meteor: 'Falls where your rival is standing, one second after you cast. Watch for the red mark.',
  beam: 'Three seconds of laser from your staff that slowly pushes your rival back. Keep moving to steer it.',
  armor: 'Ice plates for 10 seconds that heal you 2% a second.',
  steam: 'A three second jet of steam. Light damage, a gentle push, and a slow that lingers for 2 seconds.',
  blizzard: 'A storm on your rival’s spot for 10 seconds. Slows both wizards, hurts only your rival.',
  zipzap: 'Dash half the arena. Cross your rival to shock and paralyse them.',
  thunderclap: 'Lightning strikes your own spot: huge if your rival is right there, lighter nearby.',
  icicles: 'Three charged icicles fired in a fan. A hit paralyses for half a second.',
  deafen: 'A rainbow shockwave across a quarter circle in front of you. Your rival cannot cast for 3 seconds.',
};

const pips = combo => [...combo].map(c => `<i class="pip ${c}"></i>`).join('');

export function screen(name) {
  for (const s of $$('.screen')) s.classList.toggle('on', s.id === 's-' + name);
  document.body.classList.toggle('in-screen', !!name);
}

export class Hud {
  constructor() {
    const bar = $('#spells');
    this.cells = {};
    for (const id of SPELL_IDS) {
      const el = document.createElement('button');
      el.className = 'spell';
      el.innerHTML = `<span class="art"><span class="cd"></span><b></b></span><span class="combo">${pips(SPELLS[id].combo)}</span>`;
      el.title = `${SPELLS[id].name} (${SPELLS[id].cd}s)`;
      iconStyle(el.querySelector('.art'), id);
      el.addEventListener('click', () => this.tip(SPELLS[id].name));
      bar.appendChild(el);
      this.cells[id] = { el, cd: el.querySelector('.cd'), text: el.querySelector('b'), last: '' };
    }
    for (const b of $$('#pad .orb')) iconStyle(b.querySelector('.ic'), b.dataset.press);
    const list = $('#book');
    for (const id of SPELL_IDS) {
      const S = SPELLS[id];
      const li = document.createElement('li');
      li.innerHTML = `<span class="art"></span><div><h3>${S.name} <span class="combo">${pips(S.combo)}</span></h3><p>${DESCRIBE[id]} <em>Cooldown ${S.cd}s.</em></p></div>`;
      iconStyle(li.querySelector('.art'), id);
      list.appendChild(li);
    }
    this.cache = {};
  }

  tip(text) {
    const t = $('#tip');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this.tipTimer);
    this.tipTimer = setTimeout(() => t.classList.remove('on'), 1600);
  }

  banner(text, ms = 0) {
    const b = $('#banner');
    if (this.cache.banner === text) return;
    this.cache.banner = text;
    b.textContent = text;
    b.classList.remove('pop');
    if (text) { void b.offsetWidth; b.classList.add('pop'); }
    clearTimeout(this.bannerTimer);
    if (ms) this.bannerTimer = setTimeout(() => this.banner(''), ms);
  }

  names(a, b) { $('#hp0 .name').textContent = a; $('#hp1 .name').textContent = b; }

  reset() {
    this.cache = {};
    clearTimeout(this.bannerTimer);
    $('#banner').textContent = '';
    for (const c of Object.values(this.cells)) c.last = '';
  }

  update(snap, me) {
    for (let i = 0; i < 2; i++) {
      const hp = Math.ceil(snap.w[i].hp);
      if (this.cache['hp' + i] !== hp) {
        this.cache['hp' + i] = hp;
        $(`#hp${i} .bar i`).style.width = (hp / MAX_HP) * 100 + '%';
        $(`#hp${i} b`).textContent = hp + '%';
      }
    }
    const w = snap.w[me];
    const ready = spellFor(w.orbs.split(''));
    for (const id of SPELL_IDS) {
      const cell = this.cells[id], S = SPELLS[id];
      const active = id === 'armor' && w.armor > 0 ? w.armor : w.chan?.s === id ? S.duration - w.chan.t : 0;
      const cd = cooldownOf(w, id);
      const key = `${active > 0 ? 'a' + Math.ceil(active) : cd > 0 ? Math.ceil(cd * 8) : ''}|${ready === id}|${w.silence > 0}`;
      if (cell.last === key) continue;
      cell.last = key;
      cell.el.classList.toggle('ready', ready === id);
      cell.el.classList.toggle('muted', w.silence > 0);
      cell.el.classList.toggle('active', active > 0);
      cell.cd.style.background = cd > 0 && !active ? `conic-gradient(transparent ${(1 - cd / S.cd) * 360}deg, rgba(10,6,20,.78) 0)` : 'none';
      cell.text.textContent = active > 0 ? Math.ceil(active) : cd > 0 ? Math.ceil(cd) : '';
    }
    if (this.cache.orbs !== w.orbs) {
      this.cache.orbs = w.orbs;
      $$('#orbslots i').forEach((el, k) => {
        const o = w.orbs[k];
        el.className = o ? 'full ' + o : '';
        if (o) iconStyle(el, o); else el.removeAttribute('style');
      });
    }
    const cast = $('#castBtn');
    const cd = ready ? cooldownOf(w, ready) : 0;
    const state = `${ready}|${Math.ceil(cd * 8)}|${Math.ceil(w.silence)}`;
    if (this.cache.cast !== state) {
      this.cache.cast = state;
      const art = cast.querySelector('.ic');
      if (ready) iconStyle(art, ready); else art.removeAttribute('style');
      cast.classList.toggle('armed', !!ready && cd <= 0);
      cast.classList.toggle('cooling', cd > 0);
      cast.querySelector('.cd').style.background = cd > 0 ? `conic-gradient(transparent ${(1 - cd / SPELLS[ready].cd) * 360}deg, rgba(10,6,20,.75) 0)` : 'none';
      cast.querySelector('small').textContent = cd > 0 ? Math.ceil(cd) : '';
      cast.querySelector('em').textContent = w.silence > 0 ? `Silenced ${Math.ceil(w.silence)}` : ready ? SPELLS[ready].name : 'Cast';
      cast.classList.toggle('muted', w.silence > 0);
    }
  }
}
