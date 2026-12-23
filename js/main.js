// Game flow: menus, the fixed-step loop, and the four ways to play.
import { Sim, moveWizard, speedScaleOf, separate } from './sim.js';
import { Bot } from './bot.js';
import { Scene } from './scene.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Link, PROTOCOL, cleanCode } from './net.js';
import { Hud, screen, $, $$ } from './ui.js';
import { TURN_RATE, BEAM_TURN_RATE } from './config.js';

const STEP = 1 / 60;
const DEFAULTS = { volume: 0.6, shake: true, numbers: true, lefty: false, quality: 'auto', level: 'normal' };
let settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem('wizard-duel') || '{}')); } catch { /* private mode */ }
const save = () => { try { localStorage.setItem('wizard-duel', JSON.stringify(settings)); } catch { /* ignore */ } };

const audio = new Audio();
audio.volume = settings.volume;
let scene, input, hud;

// ------------------------------------------------------------------ state
const G = {
  mode: 'menu',          // menu | single | practice | host | guest
  sim: null, bots: [], me: 0, paused: false,
  events: [], acc: 0, last: performance.now(), lastDraw: performance.now(),
  link: null, seq: 0, outbox: [], sendT: 0,
  remote: { mx: 0, my: 0, presses: [], seq: 0 },
  snaps: [], lastSnap: 0, pred: null, hist: new Map(),
  resultAt: 0, resultShown: false, countShown: 0, rematch: [false, false],
  dummyMoves: false,
};
window.__wizard = G;      // handy in the browser console

// ------------------------------------------------------------------ assets
function loadImage(url) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('Could not load ' + url));
    img.src = url;
  });
}

async function loadAssets() {
  const res = await fetch('assets/atlas.json');
  if (!res.ok) throw new Error('Could not load assets/atlas.json');
  const meta = await res.json();
  let done = 0;
  const files = [...meta.pages, meta.arena.file, 'icons.webp'];
  const tick = img => { $('#loadbar i').style.width = (++done / files.length) * 100 + '%'; return img; };
  const images = await Promise.all(files.map(f => loadImage('assets/' + f).then(tick)));
  return { meta, images: { pages: images.slice(0, meta.pages.length), arena: images[meta.pages.length] } };
}

// ------------------------------------------------------------------ layout
function resize() {
  if (!scene) return;
  const inGame = !$('#hud').classList.contains('hidden');
  const stage = inGame ? $('#stage').getBoundingClientRect() : { left: 0, top: innerHeight * 0.18, width: innerWidth, height: innerHeight * 0.64 };
  scene.resize(innerWidth, innerHeight, stage);
}

// ------------------------------------------------------------------ modes
function newSim(opts) {
  G.sim = new Sim(opts);
  G.events.length = 0; G.outbox.length = 0; G.acc = 0;
  G.resultAt = 0; G.resultShown = false; G.countShown = 0; G.rematch = [false, false];
  scene.reset(); hud.reset(); audio.stopAll();
}

function enterGame() {
  screen(null);
  $('#hud').classList.remove('hidden');
  $('#practicebar').classList.toggle('hidden', G.mode !== 'practice');
  input.release();
  input.enabled = true;
  G.paused = false;
  requestAnimationFrame(resize);
}

function startSingle() {
  G.mode = 'single'; G.me = 0;
  newSim({});
  G.bots = [null, new Bot(settings.level, 1)];
  hud.names('You', { easy: 'Apprentice', normal: 'Adept', hard: 'Archmage' }[settings.level]);
  enterGame();
}

function startPractice() {
  G.mode = 'practice'; G.me = 0;
  newSim({ practice: true });
  hud.names('You', 'Dummy');
  updatePracticeButtons();
  enterGame();
}

function updatePracticeButtons() {
  $('#pCooldown').textContent = 'Cooldowns: ' + (G.sim.noCooldowns ? 'off' : 'on');
  $('#pDummy').textContent = 'Dummy: ' + (G.dummyMoves ? 'moving' : 'still');
}

function toMenu(message) {
  G.link?.close(); G.link = null;
  G.mode = 'menu'; G.me = -1;
  newSim({ countdown: 0 });
  G.bots = [new Bot('normal', 0), new Bot('normal', 1)];
  input.enabled = false; input.release();
  $('#hud').classList.add('hidden');
  if (message) { $('#noticeText').textContent = message; screen('notice'); } else screen('title');
  requestAnimationFrame(resize);
}

// ------------------------------------------------------------------ multiplayer
function hostGame() {
  G.link?.close();
  $('#code').textContent = '·····';
  $('#hostStatus').textContent = 'Getting a room code…';
  $('#share').disabled = true;
  screen('host');
  G.link = new Link({
    onCode: code => {
      G.code = code;
      $('#code').textContent = code;
      $('#hostStatus').textContent = 'Waiting for your rival. Keep this screen open.';
      $('#share').disabled = false;
    },
    onConnect: () => { $('#hostStatus').textContent = 'Rival found…'; },
    onMessage: onHostMessage,
    onClose: () => toMenu('Your rival disconnected.'),
    onError: text => toMenu(text),
  });
  G.link.host();
}

function startHostMatch() {
  G.mode = 'host'; G.me = 0;
  newSim({});
  G.remote = { mx: 0, my: 0, presses: [], seq: 0 };
  hud.names('You', 'Rival');
  G.link.send({ t: 'start', m: ++G.matchNo });
  enterGame();
}

function onHostMessage(msg) {
  if (msg.t === 'hi') {
    if (msg.v !== PROTOCOL) { G.link.send({ t: 'version' }); toMenu('Your rival has a different version of the game. Both reload the page and try again.'); return; }
    G.matchNo = 0;
    startHostMatch();
  } else if (msg.t === 'i') {
    const r = G.remote;
    if (Array.isArray(msg.p)) r.presses.push(...msg.p.filter(p => 'FILC'.includes(p)).slice(0, 8));
    if (msg.n > r.seq) {
      r.seq = msg.n;
      const mx = Number(msg.mx) || 0, my = Number(msg.my) || 0, m = Math.max(1, Math.hypot(mx, my));
      r.mx = mx / m; r.my = my / m;
    }
  } else if (msg.t === 'rematch') { G.rematch[1] = true; tryRematch(); }
}

function joinGame(code) {
  code = cleanCode(code);
  if (code.length !== 5) { $('#joinStatus').textContent = 'Codes are 5 letters and numbers.'; return; }
  G.link?.close();
  $('#joinStatus').textContent = 'Connecting…';
  G.link = new Link({
    onCode: () => {},
    onConnect: () => { $('#joinStatus').textContent = 'Connected. Starting…'; G.link.send({ t: 'hi', v: PROTOCOL }); },
    onMessage: onGuestMessage,
    onClose: () => toMenu('The host disconnected.'),
    onError: text => toMenu(text),
  });
  G.link.join(code);
}

function onGuestMessage(msg) {
  if (msg.t === 'start') {
    G.mode = 'guest'; G.me = 1;
    G.matchNo = msg.m;
    G.sim = null;
    G.snaps = []; G.lastSnap = 0; G.hist.clear(); G.pred = null; G.events.length = 0;
    G.resultAt = 0; G.resultShown = false; G.countShown = 0; G.rematch = [false, false];
    scene.reset(); hud.reset(); audio.stopAll();
    hud.names('Rival', 'You');
    enterGame();
  } else if (msg.t === 's' && G.mode === 'guest' && msg.m === G.matchNo) {
    if (Array.isArray(msg.ev)) G.events.push(...msg.ev);
    if (msg.n <= G.lastSnap) return;           // arrived out of order
    G.lastSnap = msg.n;
    G.snaps.push({ at: performance.now() / 1000, s: msg.s });
    if (G.snaps.length > 12) G.snaps.shift();
    reconcile(msg.s.w[1], msg.ack);
  } else if (msg.t === 'full') toMenu('That game already has two players.');
  else if (msg.t === 'version') toMenu('The host has a different version of the game. Both reload the page and try again.');
}

// The guest moves its own wizard immediately and nudges it towards the host's answer.
function reconcile(host, ack) {
  if (!G.pred) { G.pred = { x: host.x, y: host.y, face: host.face }; return; }
  const h = G.hist.get(ack);
  if (!h) return;
  const ex = host.x - h.x, ey = host.y - h.y;
  const k = Math.hypot(ex, ey) > 2.2 ? 1 : 0.18;    // a big gap is a dash or a teleport: snap
  G.pred.x += ex * k; G.pred.y += ey * k;
  for (const [n, p] of G.hist) {
    if (n <= ack) G.hist.delete(n);
    else { p.x += ex * k; p.y += ey * k; }
  }
  if (k === 1) { G.pred.face = host.face; G.hist.clear(); }
}

function guestFrame(dt) {
  if (!G.snaps.length) return null;
  const now = performance.now() / 1000;
  const newest = G.snaps[G.snaps.length - 1];
  const w = newest.s.w[1];

  // send input (immediately for button presses, otherwise 30 times a second)
  const inp = input.enabled ? input.read() : { mx: 0, my: 0, presses: [] };
  G.sendT += dt;
  if (inp.presses.length || G.sendT >= 1 / 30) {
    G.sendT = 0;
    const n = ++G.seq;
    G.link.send({ t: 'i', n, mx: +inp.mx.toFixed(3), my: +inp.my.toFixed(3), p: inp.presses });
    if (G.pred) G.hist.set(n, { x: G.pred.x, y: G.pred.y });
    if (G.hist.size > 90) G.hist.delete(G.hist.keys().next().value);
  }
  if (G.pred && !newest.s.over && newest.s.count <= 0 && w.hp > 0) {
    const me = { ...w, orbs: w.orbs.split('') };
    moveWizard(G.pred, inp.mx, inp.my, dt, speedScaleOf(me), w.chan?.s === 'beam' ? BEAM_TURN_RATE : TURN_RATE);
    if (newest.s.w[0].hp > 0) separate(G.pred, newest.s.w[0]);
  }

  // everyone else is shown slightly in the past, blended between two updates
  const t = now - 0.075;
  let a = G.snaps[0], b = newest;
  for (let i = G.snaps.length - 1; i > 0; i--) {
    if (G.snaps[i - 1].at <= t) { a = G.snaps[i - 1]; b = G.snaps[i]; break; }
  }
  const k = Math.max(0, Math.min(1, (t - a.at) / Math.max(0.001, b.at - a.at)));
  const mix = (p, q) => (Math.hypot(q.x - p.x, q.y - p.y) > 3 ? q : { ...q, x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
  const view = { ...newest.s };
  view.w = [mix(a.s.w[0], b.s.w[0]), { ...w }];
  view.w[0] = { ...newest.s.w[0], x: view.w[0].x, y: view.w[0].y };
  const old = new Map(a.s.proj.map(p => [p.id, p]));
  view.proj = b.s.proj.map(p => (old.has(p.id) ? mix(old.get(p.id), p) : p));
  if (G.pred && w.hp > 0 && !newest.s.over) {
    view.w[1].x = G.pred.x; view.w[1].y = G.pred.y; view.w[1].face = G.pred.face;
    view.w[1].moving = Math.hypot(inp.mx, inp.my) > 0.14 && w.stun <= 0 && newest.s.count <= 0;
    G.walk = (G.walk || 0) + (view.w[1].moving ? dt * 4.6 : 0);
    view.w[1].walk = G.walk;
  }
  return view;
}

function tryRematch() {
  if (G.mode === 'host' && G.rematch[0] && G.rematch[1]) startHostMatch();
}

// ------------------------------------------------------------------ loop
function dummyInput() {
  if (!G.dummyMoves) return { mx: 0, my: 0, presses: [] };
  const w = G.sim.w[1], t = G.sim.t;
  const tx = 3.5 * Math.cos(t * 0.55), ty = 4.5 * Math.sin(t * 0.9);
  const dx = tx - w.x, dy = ty - w.y, m = Math.hypot(dx, dy) || 1;
  return { mx: (dx / m) * 0.55, my: (dy / m) * 0.55, presses: [] };
}

function stepSim() {
  const sim = G.sim;
  let a, b;
  if (G.mode === 'menu') { a = G.bots[0].input(sim, STEP); b = G.bots[1].input(sim, STEP); }
  else {
    a = input.read();
    if (G.mode === 'single') b = G.bots[1].input(sim, STEP);
    else if (G.mode === 'practice') b = dummyInput();
    else b = { mx: G.remote.mx, my: G.remote.my, presses: G.remote.presses.splice(0) };
  }
  sim.step(STEP, [a, b]);
  if (sim.events.length) {
    const ev = sim.events.splice(0);
    G.events.push(...ev);
    if (G.mode === 'host') G.outbox.push(...ev);
  }
  if (G.mode === 'menu' && sim.over) {
    G.resultAt += STEP;
    if (G.resultAt > 4) { newSim({ countdown: 0 }); G.bots = [new Bot('normal', 0), new Bot('normal', 1)]; }
  }
}

function tick() {
  const now = performance.now();
  const dt = Math.min(0.25, (now - G.last) / 1000);
  G.last = now;
  if (!G.sim || G.paused) return;
  G.acc += dt;
  while (G.acc >= STEP) { G.acc -= STEP; stepSim(); }
  if (G.mode === 'host' && G.link) {
    G.sendT += dt;
    if (G.sendT >= 1 / 30) {
      G.sendT = 0;
      G.link.send({ t: 's', m: G.matchNo, n: ++G.seq, s: G.sim.snapshot(), ev: G.outbox.splice(0), ack: G.remote.seq });
    }
  }
}

function frame() {
  requestAnimationFrame(frame);
  if (G.hold) { G.lastDraw = G.last = performance.now(); return; }     // frozen by a test
  const now = performance.now();
  const dt = Math.min(0.1, (now - G.lastDraw) / 1000);
  G.lastDraw = now;
  tick();
  render(dt);
}

// used by tests/: run the game forward by an exact amount and draw it
G.advance = seconds => { for (let k = Math.round(seconds / STEP); k > 0; k--) { stepSim(); render(STEP); } };

function render(dt) {
  let view;
  if (G.mode === 'guest') view = guestFrame(dt);
  else view = G.sim?.snapshot();
  if (!view) return;
  const events = G.events.splice(0);
  scene.draw(view, events, G.paused ? 0 : dt, G.me);
  if (G.mode === 'menu') return;

  for (const e of events) {
    audio.event(e, G.me);
    if (e.e === 'go') hud.banner('Fight!', 800);
    if (e.e === 'over') G.resultAt = performance.now() + 1900;
  }
  for (let i = 0; i < 2; i++) {
    const c = view.w[i].chan;
    if (c && !G.paused) audio.loop('ch' + i, c.s); else audio.stop('ch' + i);
  }
  hud.update(view, G.me);
  if (view.count > 0) {
    const n = Math.ceil(view.count);
    hud.banner(String(n));
    if (G.countShown !== n) { G.countShown = n; audio.play('count'); }
  }
  if (view.over && !G.resultShown && G.resultAt && performance.now() > G.resultAt) {
    G.resultShown = true;
    input.enabled = false; input.release();
    $('#resultTitle').textContent = view.winner === 2 ? 'Draw!' : view.winner === G.me ? 'Victory!' : 'Defeated';
    $('#rematch').disabled = false;
    $('#rematch').textContent = 'Rematch';
    screen('result');
  }
  const ping = G.mode === 'guest' && G.link ? Math.round(G.link.rtt) + ' ms' : '';
  if ($('#ping').textContent !== ping) $('#ping').textContent = ping;
}

// ------------------------------------------------------------------ wiring
function setPaused(on) {
  if (!['single', 'practice', 'host', 'guest'].includes(G.mode) || G.resultShown) return;
  const freeze = G.mode === 'single' || G.mode === 'practice';
  G.paused = on && freeze;
  input.enabled = !on; input.release();
  $('#pauseNote').textContent = freeze ? 'Paused' : 'The duel carries on while this is open';
  G.menuOpen = on;
  screen(on ? 'pause' : null);
  if (on) audio.stopAll();
  G.last = performance.now();
}

function applySettings() {
  audio.setVolume(settings.volume);
  if (scene) scene.opts = { shake: settings.shake, numbers: settings.numbers };
  document.body.classList.toggle('lefty', settings.lefty);
  $('#volume').value = Math.round(settings.volume * 100);
  $('#shake').checked = settings.shake;
  $('#numbers').checked = settings.numbers;
  $('#lefty').checked = settings.lefty;
  $('#quality').value = settings.quality;
}

function wire() {
  input = new Input({ zone: $('#joyzone'), base: $('#joybase'), knob: $('#joyknob'), buttons: $$('#pad button') });
  input.onEscape = () => setPaused(!G.menuOpen);
  for (const ev of ['pointerdown', 'touchend', 'click']) addEventListener(ev, () => audio.unlock(), true);   // iOS wants a finished tap
  addEventListener('keydown', () => audio.unlock(), true);
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 250));
  document.addEventListener('gesturestart', e => e.preventDefault());

  // keep hosting when the tab is in the background (timers in a worker are not throttled as hard)
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }));
    new Worker(url).onmessage = () => { if (document.hidden && G.mode === 'host') tick(); };
  } catch { /* the game still works */ }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (G.mode === 'single' || G.mode === 'practice') && !G.menuOpen) setPaused(true);
    if (!document.hidden) { input.release(); if (G.link) G.link.last = performance.now(); }
  });

  const back = () => screen(G.menuOpen ? 'pause' : 'title');
  const on = (sel, fn) => $$(sel).forEach(el => el.addEventListener('click', e => { audio.unlock(); audio.play('click'); fn(el, e); }));
  on('[data-go]', el => screen(el.dataset.go));
  on('[data-back]', back);
  on('[data-level]', el => { settings.level = el.dataset.level; save(); startSingle(); });
  on('#goPractice', startPractice);
  on('#host', hostGame);
  on('#join', () => joinGame($('#codeInput').value));
  on('.cancel', () => toMenu());
  on('#menuBtn', () => setPaused(true));
  on('#resume', () => { G.menuOpen = false; setPaused(false); });
  on('#quit', () => { G.menuOpen = false; toMenu(); });
  on('#resultMenu', () => toMenu());
  on('#rematch', el => {
    if (G.mode === 'single') startSingle();
    else {
      el.disabled = true; el.textContent = 'Waiting for your rival…';
      if (G.mode === 'host') { G.rematch[0] = true; tryRematch(); } else G.link?.send({ t: 'rematch' });
    }
  });
  on('#pCooldown', () => {
    G.sim.noCooldowns = !G.sim.noCooldowns;
    if (G.sim.noCooldowns) for (const k in G.sim.w[0].cd) G.sim.w[0].cd[k] = 0;
    updatePracticeButtons();
  });
  on('#pDummy', () => { G.dummyMoves = !G.dummyMoves; updatePracticeButtons(); });
  on('#pBook', () => { setPaused(true); screen('book'); });
  on('#share', async el => {
    const url = `${location.origin}${location.pathname}?join=${G.code}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Wizard Duel', text: 'Duel me! Code ' + G.code, url });
      else { await navigator.clipboard.writeText(url); el.textContent = 'Link copied'; setTimeout(() => { el.textContent = 'Share invite link'; }, 1800); }
    } catch { $('#hostStatus').textContent = url; }
  });
  $('#codeInput').addEventListener('input', e => { e.target.value = cleanCode(e.target.value); });
  $('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinGame(e.target.value); });

  const bind = (id, key, read) => $(id).addEventListener('input', e => { settings[key] = read(e.target); save(); applySettings(); });
  bind('#volume', 'volume', el => el.value / 100);
  bind('#shake', 'shake', el => el.checked);
  bind('#numbers', 'numbers', el => el.checked);
  bind('#lefty', 'lefty', el => el.checked);
  bind('#quality', 'quality', el => el.value);
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
}

async function boot() {
  window.__booted = true;
  wire();
  applySettings();
  screen('loading');
  try {
    const assets = await loadAssets();
    const low = settings.quality === 'low' || (settings.quality === 'auto' && (navigator.deviceMemory || 8) <= 3);
    scene = new Scene($('#gl'), $('#overlay'), assets, { lowRes: low });
    hud = new Hud();
  } catch (err) {
    console.error(err);
    $('#loadText').textContent = location.protocol === 'file:'
      ? 'Open this through a web server (GitHub Pages, or “python3 -m http.server”), not as a file.'
      : 'Could not start: ' + err.message;
    return;
  }
  $('#gl').addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  applySettings();
  toMenu();
  const code = cleanCode(new URLSearchParams(location.search).get('join'));
  if (code) { $('#codeInput').value = code; screen('join'); }
  requestAnimationFrame(frame);
}

boot();
