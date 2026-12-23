// Peer-to-peer link using PeerJS (vendor/peerjs.min.js). Its free cloud service only introduces the
// two browsers to each other; the game data then travels directly between them.
import { ICE_SERVERS } from './config.js';

export const PROTOCOL = 1;
const PREFIX = 'wizard-duel-1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const cleanCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function makeCode() {
  const r = crypto.getRandomValues(new Uint32Array(5));
  return [...r].map(v => ALPHABET[v % ALPHABET.length]).join('');
}

function options() {
  const o = { debug: 1 };
  // for local testing only: ?server=localhost:9000 uses your own PeerServer
  const server = new URLSearchParams(location.search).get('server');
  if (server && ['localhost', '127.0.0.1'].includes(location.hostname)) {
    const [host, port] = server.split(':');
    Object.assign(o, { host, port: Number(port), path: '/', secure: false });
  }
  if (ICE_SERVERS) o.config = { iceServers: ICE_SERVERS };
  return o;
}

export class Link {
  // handlers: onCode(code), onConnect(), onMessage(msg), onClose(), onError(text)
  constructor(handlers) {
    this.h = handlers;
    this.peer = null;
    this.conn = null;
    this.closed = false;
    this.rtt = 0;
    this.timer = null;
  }

  ready() {
    if (typeof window.Peer !== 'function') { this.h.onError('The networking library did not load. Reload the page.'); return false; }
    if (!window.RTCPeerConnection) { this.h.onError('This browser does not support peer-to-peer connections.'); return false; }
    return true;
  }

  host(attempt = 0) {
    if (!this.ready()) return;
    const code = makeCode();
    const peer = this.peer = new window.Peer(PREFIX + code, options());
    let opened = false;
    peer.on('open', () => { if (!opened) { opened = true; this.h.onCode(code); } });
    peer.on('connection', conn => {
      if (this.conn && this.conn.open) {
        conn.on('open', () => { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); });
        return;
      }
      this.adopt(conn);
    });
    // phones drop the matchmaking socket when you switch apps to send the code
    peer.on('disconnected', () => { if (!this.closed && !peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 800); });
    peer.on('error', err => {
      if (this.closed) return;
      if (err.type === 'unavailable-id' && !opened && attempt < 3) { peer.destroy(); this.host(attempt + 1); }
      else if (!this.conn?.open) this.h.onError(describe(err));
    });
  }

  join(code) {
    if (!this.ready()) return;
    const peer = this.peer = new window.Peer(options());
    peer.on('open', () => {
      if (this.conn) return;
      this.adopt(peer.connect(PREFIX + code, { reliable: false, serialization: 'json' }));
      this.joinTimer = setTimeout(() => {
        if (!this.conn?.open) this.h.onError('Could not reach that game. Check the code, or try another network (switch Wi-Fi/mobile data).');
      }, 20000);
    });
    peer.on('error', err => { if (!this.closed && !this.conn?.open) this.h.onError(describe(err)); });
  }

  adopt(conn) {
    this.conn = conn;
    conn.on('open', () => {
      clearTimeout(this.joinTimer);
      this.last = performance.now();
      this.timer = setInterval(() => {
        this.send({ t: 'ping', at: performance.now() });
        if (performance.now() - this.last > 12000 && !document.hidden) this.lost();
      }, 1000);
      this.h.onConnect();
    });
    conn.on('data', msg => {
      if (this.conn !== conn || !msg || typeof msg !== 'object') return;
      this.last = performance.now();
      if (msg.t === 'ping') this.send({ t: 'pong', at: msg.at });
      else if (msg.t === 'pong') this.rtt = performance.now() - msg.at;
      else this.h.onMessage(msg);
    });
    conn.on('close', () => { if (this.conn === conn) this.lost(); });
    conn.on('error', () => { if (this.conn === conn && !conn.open) this.lost(); });
  }

  lost() {
    if (this.closed) return;
    this.close();
    this.h.onClose();
  }

  send(msg) { if (this.conn?.open) this.conn.send(msg); }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.joinTimer);
    try { this.conn?.close(); } catch { /* already gone */ }
    const peer = this.peer;
    setTimeout(() => peer?.destroy(), 200);
  }
}

function describe(err) {
  switch (err.type) {
    case 'peer-unavailable': return 'No game with that code. Ask the host to check it and keep their screen open.';
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed':
      return 'Could not reach the matchmaking service. Check your connection and try again.';
    case 'browser-incompatible': return 'This browser does not support peer-to-peer connections.';
    default: return 'Connection problem: ' + err.type;
  }
}
