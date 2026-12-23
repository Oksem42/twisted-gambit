(function () {
const E = globalThis.TGEngine;
const { pieceSVG, tokenSVG } = globalThis.TGPieces;
const I = globalThis.TGIcons;
const Bot = globalThis.TGBot;
const Jules = globalThis.TGJules;
const Bot2 = globalThis.TGBot2;
const Mini = globalThis.TGMini;
const Acc = globalThis.TGAccounts;
const Ach = globalThis.TGAch;
const Fly = globalThis.TGFly;
const FlyUI = globalThis.TGFlyUI;
const BOTS = {
  v1: { engine: Bot, name: Bot.NAME, tag: 'A friendly sparring partner', icon: I.robot },
  v2: { engine: Bot2, name: Bot2.NAME, tag: 'Medium: punishes mistakes, and makes a few', icon: I.robot },
  jules: { engine: Jules, name: Jules.NAME, tag: 'Best chess player of all time', icon: I.crown },
  fly: { engine: Fly, get name() { return Fly.NAME; }, get tag() { return Fly.lessons() ? `${Fly.stage()}: ${Fly.lessons()} lesson${Fly.lessons() === 1 ? '' : 's'} so far. You are its teacher` : 'A brain modelled on a real fly’s, and it knows nothing yet. You teach it'; }, icon: I.fly },
};
const { W, B, other, PIECE_NAME } = E;
const COLOR = { w: 'White', b: 'Black' };

// Each twist is its own game mode.
const MODES = [
  { key: 'hiddenQueen', name: 'Secret Queen', icon: I.queen, tag: 'A pawn that’s secretly a queen',
    desc: 'You keep your normal queen and get a second, secret queen disguised as one of your pawns. It stays a "pawn" as long as it moves like one, and is revealed the moment it makes a queen move.' },
  { key: 'traitor', name: 'Traitor', icon: I.traitor, tag: 'Steal one enemy move',
    desc: 'Secretly mark one enemy piece. Once per game, take control of it for a single move, even to capture its own teammates.' },
  { key: 'objective', name: 'Hidden Objective', icon: I.objective, tag: 'Win with a secret goal',
    desc: 'Each player draws a secret goal. Complete it, or checkmate the king, to win.' },
  { key: 'swap', name: 'Secret Swap', icon: I.swap, tag: 'Two pieces trade identities',
    desc: 'Once per game, swap the identities of two of your pieces. To your opponent they keep their old look.' },
  { key: 'mines', name: 'Landmine', icon: I.mine, tag: 'Hidden mines in enemy land',
    desc: "Each player secretly plants 2 mines in the opponent's half. Any enemy piece except the king that lands on one is blown up." },
  { key: 'prophecy', name: 'Prophecy', icon: I.prophecy, tag: 'Predict their move, move twice',
    desc: "After your move, secretly predict your opponent's reply. If they play exactly that, you get a double move. Recharges 5 turns after each use." },
  { key: 'shifter', name: 'Shapeshifter', icon: I.shifter, tag: 'Becomes what it captures',
    desc: 'Secretly pick one of your pieces. Each time it captures, it becomes the piece it captured, but keeps its old look.' },
  { key: 'gambler', name: "Gambler's Gambit", icon: I.wheel, tag: 'Every capture spins a wheel',
    desc: 'Every capture spins a wheel, and better pieces get bigger slices. Whoever it lands on takes the other. Only the king always wins. Earn coins and buy new pieces in the shop.' },
  { key: 'history', name: 'Historical Chess', icon: I.helmet, tag: 'Lead a real historical army',
    desc: 'Each player picks one of 3 historical armies, from the Roman Legion to the Mongol Horde. Every army has its own special pieces, with their own moves.' },
  { key: 'coach', name: 'Fly Coach', icon: I.fly, tag: 'Your fly plays, you coach',
    desc: 'Your fly plays the game and you are its coach. Before it starts, pick its opening, strategy, playstyle and favourite move. During the game, shout orders like "Attack!" or tap one of your pieces to tell it what to move. Online games count on the fly leaderboard.' },
  { key: 'shuffle', name: 'Shuffle', icon: I.shuffle, tag: 'A new mode every game, picked for you',
    desc: 'Every game is a different mode, picked at random. When a game ends, the next one starts by itself after a few seconds. Press Stop to take a break.' },
  { key: 'powers', name: '"Regular chess"', icon: I.bolt, tag: 'chess but normal',
    desc: 'chess but normal' },
];
const modeInfo = (k) => MODES.find((m) => m.key === k) || MODES[0];
const PLAIN = { key: 'plain', name: 'Plain chess', icon: I.board || I.book };
const nowMode = () => (ui.plain ? PLAIN : modeInfo(ui.gameMode)); // the mode of the game on the board

const $ = (id) => document.getElementById(id);
const boardEl = $('board'), panel = $('panel'), overlay = $('overlay'), modal = $('modal'), ghost = $('drag-ghost');
const boardModal = $('board-modal');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('tg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tg.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

let G = E.newGame({});
const ui = {
  phase: 'menu', // menu | secret | play | over
  viewer: W, flipped: false, selected: null, moves: [], tool: null, swapFirst: null, fresh: null, flash: '',
  setupQueue: [], gameMode: store.get('mode', 'hiddenQueen'),
  localNames: store.get('names', { w: 'White', b: 'Black' }), myName: store.get('myName', ''),
  names: { w: 'White', b: 'Black' }, privacy: store.get('privacy', true),
  sound: store.get('sound', true), showResult: false,
  clock: { w: 0, b: 0, running: null, since: 0 },
  // online
  premoves: [], preSel: false,
  online: false, net: null, ready: { w: false, b: false }, drawOffered: false, lobbyOpen: false,
};
if (!MODES.some((m) => m.key === ui.gameMode)) ui.gameMode = 'hiddenQueen';
ui.plan = { opening: 'none', strategy: 'none', style: 'none', fav: 'none', ...store.get('plan', {}) }; // the coach's last game plan
/** Fly Coach: your fly makes your moves and you coach it (against a bot, or another coach's fly online). */
function isCoach() { return !!(G && G.twists && G.twists.coach) && (ui.online || !!ui.bot); }
/** Shuffle: each game gets a random mode (never the same twice in a row), and the next game starts by itself. */
function pickMode(ctx) {
  const ok = (k) => k !== 'shuffle' && !(k === 'coach' && (ctx === 'local' || ctx === 'fly')); // Fly Coach needs a fly on each side
  if (ui.nextMode && ok(ui.nextMode)) { const m = ui.nextMode; ui.nextMode = null; return m; }
  let pool = MODES.map((m) => m.key).filter(ok);
  if (pool.length > 1) pool = pool.filter((k) => k !== ui.gameMode);
  return pool[Math.floor(Math.random() * pool.length)];
}
function resolveMode(mode, ctx) {
  ui.shuffle = mode === 'shuffle';
  return ui.shuffle ? pickMode(ctx) : mode;
}
const nm = (c) => esc(ui.names[c] || COLOR[c]);
const isOmni = () => ui.phase === 'menu' || ui.phase === 'over';
const me = () => ui.viewer;

// ---------------------------------------------------------------- sound (tiny synthesized clicks)
let actx = null;
function sound(kind) {
  if (!ui.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const tones = { move: [[330, 140, 0]], capture: [[240, 80, 0], [180, 70, 0.05]], end: [[523, 523, 0], [659, 659, 0.12], [784, 784, 0.24]], reveal: [[440, 880, 0]], boom: [[160, 40, 0], [110, 30, 0.05], [70, 25, 0.1]], check: [[660, 660, 0], [880, 880, 0.08]], spin: [[520, 700, 0], [620, 820, 0.09], [720, 940, 0.18]] }[kind];
    for (const [f0, f1, delay] of tones) {
      const t = actx.currentTime + delay;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = kind === 'end' ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + 0.09);
      g.gain.setValueAtTime(kind === 'end' ? 0.18 : 0.4, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'end' ? 0.3 : 0.12));
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + 0.32);
    }
  } catch { /* audio unavailable */ }
}

// ---------------------------------------------------------------- clocks: 10 minutes each, counting down
// ui.clock[c] holds the time each player has USED; the display shows what's left.
const TIME_CONTROL = 10 * 60 * 1000;
const LOW_TIME = 20 * 1000;
function tick() {
  const c = ui.clock;
  if (!c.running) return;
  const now = performance.now();
  c[c.running] = Math.min(TIME_CONTROL, c[c.running] + (now - c.since));
  c.since = now;
}
const untimed = () => !!ui.bot && (ui.bot.id === 'fly' || isCoach()); // no clock against the Fly or when coaching against a bot
function startClock(color) { if (untimed()) return stopClock(); tick(); ui.clock.running = color; ui.clock.since = performance.now(); }
function stopClock() { tick(); ui.clock.running = null; }
const timeLeft = (c) => Math.max(0, TIME_CONTROL - ui.clock[c]);
function fmtLeft(c) {
  if (untimed()) return '∞';
  const ms = timeLeft(c);
  if (ms < LOW_TIME) return `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`; // tenths, like chess.com
  const sec = Math.ceil(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
function updateClocks() {
  document.querySelectorAll('.clock[data-c]').forEach((el) => {
    const c = el.dataset.c;
    el.querySelector('.ct').textContent = fmtLeft(c);
    el.classList.toggle('active', ui.clock.running === c);
    el.classList.toggle('low', timeLeft(c) < LOW_TIME && ui.phase !== 'menu');
  });
}
function checkFlag() {
  const c = ui.clock.running;
  if (!c || ui.phase !== 'play' || G.result || timeLeft(c) > 0) return;
  // Online, each browser only calls time on its own clock; the other side hears about it.
  if (ui.online && c !== ui.viewer) return;
  E.timeout(G, c);
  sendAct({ kind: 'timeout', color: c });
  gameOver();
}
setInterval(() => { tick(); updateClocks(); checkFlag(); }, 100);

// ---------------------------------------------------------------- online
// Games connect through Supabase Realtime (js/relay.js), like Charmed Hold'em, so they work on any network.
// If Supabase can't be reached, they fall back to PeerJS, which connects the two browsers directly.
const NET_PREFIX = 'twisted-gambit-v1-';
const Relay = globalThis.TGRelay;
const relayOn = () => !!(Relay && Relay.available());
const netAvailable = () => relayOn() || typeof window.Peer === 'function';
function makeCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}
function netTeardown() {
  ui.flashLobby = '';
  forgetActive();
  clearTimeout(reconnectTimer);
  const n = ui.net;
  ui.net = null;
  ui.online = false;
  if (!n) return;
  clearTimeout(n.timer);
  if (n.mm) n.mm.cancel();
  try { if (n.conn) n.conn.close(); } catch { /* ignore */ }
  try { if (n.peer) n.peer.destroy(); } catch { /* ignore */ }
}
function netHost(mode, code = makeCode()) {
  if (!relayOn()) return peerHost(mode, code);
  netTeardown();
  const n = ui.net = { role: 'host', code, myColor: W, status: 'connecting', mode, oppName: null, error: '', via: 'relay' };
  Relay.host(code).then((h) => {
    if (ui.net !== n) return h.destroy();
    n.peer = h;
    n.status = 'waiting';
    h.on('connection', (conn) => acceptConn(n, conn));
    refresh();
  }).catch((e) => {
    if (ui.net !== n) return;
    if (e.message === 'taken') return netHost(mode); // code already in use: pick another
    peerHost(mode, code);
  });
}
function peerHost(mode, code = makeCode()) {
  netTeardown();
  const n = ui.net = { role: 'host', code, myColor: W, status: 'connecting', mode, oppName: null, error: '', via: 'peer' };
  if (typeof window.Peer !== 'function') { n.status = 'error'; n.error = 'Could not reach the game server. Check your internet connection.'; return refresh(); }
  const peer = n.peer = new window.Peer(NET_PREFIX + n.code);
  peer.on('open', () => { if (ui.net === n) { n.status = 'waiting'; refresh(); } });
  peer.on('connection', (conn) => acceptConn(n, conn));
  peer.on('error', (err) => netError(n, err));
}
function acceptConn(n, conn) {
  if (ui.net !== n || (ui.online && n.status !== 'reconnecting') || (n.conn && n.conn.open)) {
    conn.on('open', () => { conn.send({ t: 'busy' }); setTimeout(() => conn.close(), 300); });
    return;
  }
  bindConn(n, conn);
}

// ---- Random matchmaking, no server of our own: each mode has numbered "waiting spots" (well-known
// peer IDs). Claim the first free spot and wait there, or connect to whoever is already waiting.
const QUICK_SLOTS = 12;
const slotId = (mode, slot) => `${NET_PREFIX}q-${mode}-${slot}`;
function quickWait(mode, slot = 0) {
  netTeardown();
  const n = ui.net = { role: 'host', quick: true, code: `Q${slot + 1}`, myColor: W, status: 'searching', mode, slot, oppName: null, error: '' };
  if (slot >= QUICK_SLOTS) {
    n.status = 'error';
    n.error = 'Matchmaking is full right now. Try again in a minute, or invite a friend with a link.';
    return refresh();
  }
  n.onEarlyClose = () => { n.conn = null; n.status = 'waiting'; refresh(); }; // opponent left before starting: keep waiting
  const peer = n.peer = new window.Peer(slotId(mode, slot));
  peer.on('open', () => { if (ui.net === n) { n.status = 'waiting'; refresh(); } });
  peer.on('connection', (conn) => acceptConn(n, conn));
  peer.on('error', (err) => {
    if (ui.net !== n) return;
    if (err.type === 'unavailable-id') return quickJoin(mode, slot); // someone is waiting in this spot
    netError(n, err);
  });
}
function quickJoin(mode, slot) {
  netTeardown();
  const n = ui.net = { role: 'guest', quick: true, code: `Q${slot + 1}`, myColor: B, status: 'searching', mode, slot, oppName: null, error: '' };
  const next = () => { if (ui.net === n && !ui.online) quickWait(mode, slot + 1); };
  n.onEarlyClose = next;
  n.timer = setTimeout(next, 8000); // the spot's owner didn't answer in time
  const peer = n.peer = new window.Peer();
  peer.on('open', () => {
    if (ui.net !== n) return;
    bindConn(n, peer.connect(slotId(mode, slot), { reliable: true, serialization: 'json' }));
  });
  peer.on('error', (err) => {
    if (ui.net !== n) return;
    if (err.type === 'peer-unavailable') return quickWait(mode, slot); // they just left: take the spot
    netError(n, err);
  });
}
// ---- Random matchmaking through the relay: wait in the mode's lobby and pair with the next searcher.
function quickSearch(mode) {
  if (!relayOn()) return quickWait(mode);
  netTeardown();
  const n = ui.net = { role: 'guest', quick: true, code: '', myColor: B, status: 'searching', mode, oppName: null, error: '', via: 'relay' };
  n.mm = Relay.matchmake(mode, ({ role, code }) => {
    if (ui.net !== n) return;
    n.mm = null;
    if (role === 'host') quickRelayHost(mode, code); else quickRelayJoin(mode, code);
  }, () => { if (ui.net === n) quickWait(mode); });
}
function quickRelayHost(mode, code) {
  netTeardown();
  const n = ui.net = { role: 'host', quick: true, code, myColor: W, status: 'searching', mode, oppName: null, error: '', via: 'relay' };
  const retry = () => { if (ui.net === n && !ui.online) quickSearch(mode); };
  n.timer = setTimeout(retry, 15000); // the partner never showed up: back to the lobby
  n.onEarlyClose = retry;
  Relay.host(code).then((h) => {
    if (ui.net !== n) return h.destroy();
    n.peer = h;
    h.on('connection', (conn) => { clearTimeout(n.timer); acceptConn(n, conn); });
  }).catch(retry);
}
function quickRelayJoin(mode, code) {
  netTeardown();
  const n = ui.net = { role: 'guest', quick: true, code, myColor: B, status: 'searching', mode, oppName: null, error: '', via: 'relay' };
  const retry = () => { if (ui.net === n && !ui.online) quickSearch(mode); };
  n.onEarlyClose = retry;
  Relay.join(code).then((conn) => {
    if (ui.net !== n) return conn.close();
    n.peer = { destroy: () => conn.close() };
    bindConn(n, conn);
  }).catch(retry);
}

function netJoin(code) {
  code = code.trim().toUpperCase();
  if (!relayOn()) return peerJoin(code);
  netTeardown();
  const n = ui.net = { role: 'guest', code, myColor: B, status: 'connecting', oppName: null, error: '', via: 'relay' };
  Relay.join(code).then((conn) => {
    if (ui.net !== n) return conn.close();
    n.peer = { destroy: () => conn.close() };
    bindConn(n, conn);
  }).catch((e) => {
    if (ui.net !== n) return;
    if (e.message === 'full') { n.status = 'error'; n.error = 'That game already has two players.'; return refresh(); }
    peerJoin(code); // the host may be on a direct connection instead
  });
}
function peerJoin(code) {
  netTeardown();
  const n = ui.net = { role: 'guest', code: code.trim().toUpperCase(), myColor: B, status: 'connecting', oppName: null, error: '', via: 'peer' };
  if (typeof window.Peer !== 'function') { n.status = 'error'; n.error = 'Could not reach the game server. Check your internet connection.'; return refresh(); }
  const peer = n.peer = new window.Peer();
  peer.on('open', () => {
    if (ui.net !== n) return;
    bindConn(n, peer.connect(NET_PREFIX + n.code, { reliable: true, serialization: 'json' }));
  });
  peer.on('error', (err) => netError(n, err));
}
function bindConn(n, conn) {
  n.conn = conn;
  conn.on('open', () => {
    if (ui.net !== n) return;
    n.status = 'connected';
    send({ t: 'hello', name: onlineName(n.role === 'host' ? 'Host' : 'Guest'), uid: Acc.me() ? Acc.me().id : null, resume: ui.online && G.gid ? G.gid : undefined });
    refresh();
  });
  conn.on('data', (data) => { if (ui.net === n) onNet(typeof data === 'string' ? JSON.parse(data) : data); });
  conn.on('close', () => {
    if (ui.net !== n) return;
    if (n.onEarlyClose && !ui.online) return n.onEarlyClose();
    if (ui.online && (ui.phase === 'play' || ui.phase === 'secret') && n.via === 'relay') return beginReconnect(n); // try to get the game back
    n.status = 'closed'; stopClock(); refresh();
  });
}
function netError(n, err) {
  if (ui.net !== n) return;
  if (err.type === 'unavailable-id' && n.role === 'host') return peerHost(n.mode);
  n.status = 'error';
  n.error = {
    'peer-unavailable': 'No game found with that code. Check the code and make sure your friend is still waiting.',
    network: 'Could not reach the matchmaking server. Check your internet connection.',
    'server-error': 'The matchmaking server had a problem. Try again in a moment.',
    'browser-incompatible': 'This browser does not support online play.',
  }[err.type] || `Connection problem (${err.type || err.message}).`;
  refresh();
}
function send(msg) {
  const c = ui.net && ui.net.conn;
  if (c && c.open) c.send(msg);
}
const sendAct = (a) => { if (ui.online) send({ t: 'act', a }); };

function onNet(m) {
  const n = ui.net;
  if (m.t === 'busy') { if (n.onEarlyClose && !ui.online) n.onEarlyClose(); return; }
  if (m.t === 'hello' && ui.online) { // someone came back mid-game: only the same game may continue
    if (!m.resume || m.resume !== G.gid) { try { n.conn.close(); } catch { /* gone */ } return; }
    send({ t: 'sync', G, clock: { w: ui.clock.w, b: ui.clock.b }, ready: ui.ready });
    return;
  }
  if (m.t === 'sync' && ui.online && m.G && m.G.gid === G.gid) return finishReconnect(m);
  if (m.t === 'hello') {
    if (Acc.me() && typeof m.uid === 'string' && blockedIds.has(m.uid)) { // matched with someone you blocked: find someone else
      try { n.conn.close(); } catch { /* gone */ }
      return;
    }
    n.oppName = String(m.name || 'Opponent').slice(0, 16);
    n.oppUid = typeof m.uid === 'string' ? m.uid : null;
    if (n.role === 'host') startOnlineGame(n.mode);
    return refresh();
  }
  if (m.t === 'start' && n.role === 'guest') { ui.shuffle = !!m.shuffle; n.myColor = m.hostColor ? other(m.hostColor) : B; return beginOnline(m.mode, m.G, m.names, m.uids); }
  if (m.t === 'act') applyRemote(m.a);
}

function startOnlineGame(mode) {
  const n = ui.net;
  mode = resolveMode(mode, 'online');
  const g = E.newGame({ [mode]: true });
  g.gid = makeCode() + makeCode(); // tells this game's messages apart from the last one's
  n.myColor = Math.random() < 0.5 ? W : B; // colours are random
  const names = { [n.myColor]: onlineName('Host'), [other(n.myColor)]: n.oppName || 'Guest' };
  const uids = { [n.myColor]: Acc.me() ? Acc.me().id : null, [other(n.myColor)]: n.oppUid || null };
  send({ t: 'start', mode, G: g, names, hostColor: n.myColor, uids, shuffle: ui.shuffle });
  beginOnline(mode, g, names, uids);
}

/** The name shown online: your account name when signed in. */
function onlineName(fallback) { return Acc.me() ? Acc.me().display : ui.myName || fallback; }

function beginOnline(mode, g, names, uids = {}) {
  showGame();
  if (ui.net) { clearTimeout(ui.net.timer); ui.net.onEarlyClose = null; }
  G = g;
  ui.online = true;
  ui.bot = null;
  ui.lobbyOpen = false;
  closeModal();
  cancelSpin();
  resetTransient();
  overlay.classList.add('hidden');
  ui.gameMode = mode;
  ui.names = names;
  ui.viewer = ui.net.myColor;
  ui.clock = { w: 0, b: 0, running: null, since: 0 };
  ui.ready = { w: false, b: false };
  ui.uids = uids || {}; ui.rate = {}; ui.rated = null;
  if (mode === 'coach') { ui.coachOf = { ...names }; ui.names = { ...names, [ui.viewer]: Fly.NAME }; Fly.newGame(); }
  for (const c of [W, B]) { // show both players' ratings for this mode (for Fly Coach: their flies' ratings)
    if (ui.uids[c]) (mode === 'coach' ? Acc.flyRatingOf(ui.uids[c]) : Acc.ratingOf(ui.uids[c], mode)).then((r) => { if (G === g && r != null) { ui.rate[c] = r; render(); } });
  }
  Object.assign(ui, { selected: null, moves: [], tool: null, swapFirst: null, fresh: null, flash: '', flipped: false, showResult: false, drawOffered: false, premoves: [], preSel: false });
  const steps = setupSteps();
  ui.setupQueue = steps.length ? [{ color: ui.viewer, steps, started: true }] : [];
  ui.phase = 'secret';
  if (!steps.length) markReady();
  render();
}

function markReady() {
  ui.setupQueue = [];
  ui.ready[me()] = true;
  sendAct({ kind: 'ready', color: me(), gid: G.gid });
  checkReady();
}
// If a "ready" message gets lost, both players would wait forever: keep repeating it until the game starts.
setInterval(() => {
  if (ui.online && ui.phase === 'secret' && ui.ready[me()] && !ui.ready[other(me())]) sendAct({ kind: 'ready', color: me(), gid: G.gid });
}, 2000);
function checkReady() {
  if (ui.phase === 'secret' && ui.ready.w && ui.ready.b) {
    ui.phase = 'play';
    startClock(G.turn);
    coachTurn();
  }
  render();
}

function applyRemote(a) {
  if (ui.spinning) { ui.netQueue.push(a); return; } // wait until the wheel on screen has finished
  if (ui.predict && a.kind !== 'drawOffer') { G = ui.predict.realG; ui.predict = null; ui.tool = null; } // drop an unfinished prophecy
  try {
    switch (a.kind) {
      case 'setHQ': E.setHiddenQueen(G, a.color, a.sq); break;
      case 'setTraitor': E.setTraitor(G, a.color, a.sq); break;
      case 'setMines': E.setMines(G, a.color, a.squares); break;
      case 'setShifter': E.setShifter(G, a.color, a.sq); break;
      case 'setArmy': // any army: the opponent may have used the dev panel
        ui.badArmy = !E.setArmy(G, a.color, a.id, true);
        break;
      case 'setHeart': E.setHeart(G, a.color, a.sq); break;
      case 'coachFly': // the other coach's fly
        if (a.fly && typeof a.fly.name === 'string' && a.color !== ui.viewer) { ui.oppFly = { name: a.fly.name.slice(0, 16) || 'The Fly', look: a.fly.look && typeof a.fly.look === 'object' ? a.fly.look : {} }; ui.names[a.color] = ui.oppFly.name; }
        break;
      case 'shuffleNext': // the host picked the next mode, or one of you pressed Stop
        if (a.stop) { clearTimeout(autoTimer); ui.auto = null; } else if (a.mode && MODES.some((m) => m.key === a.mode)) ui.auto = { mode: a.mode, at: performance.now() + AUTO_MS, guest: true };
        break;
      case 'revealPlan': if (a.plan && typeof a.plan === 'object') ui.oppPlan = a.plan; break;
      case 'ready':
        if (a.gid && G.gid && a.gid !== G.gid) return; // from the previous game
        if (ui.badArmy) return;
        ui.ready[a.color] = true; return checkReady();
      case 'move': {
        if (a.t != null) ui.clock[G.turn] = Math.min(TIME_CONTROL, a.t);
        const go = () => {
          const before = capturesNow();
          const armyFx = armyFxFor(a.move);
          try { E.makeMove(G, a.move); } catch (e) { ui.flash = `Sync problem: ${e.message}`; return render(); }
          sound(G.lastExplosion != null ? 'boom' : G.check ? 'check' : capturesNow() > before ? 'capture' : 'move');
          ui.fresh = null;
          ui.anim = slidesFor(a.move);
          moveFx(a.move, false);
          launchArmyFx(armyFx);
          afterAction();
        };
        const spin = G.twists.gambler ? E.previewSpin(G, a.move) : null;
        return spin && spin.odds < 1 ? showSpin(spin, go) : go();
      }
      case 'power':
        if (a.t != null) ui.clock[G.turn] = Math.min(TIME_CONTROL, a.t);
        return afterPower(runPower(a.slot, a.args));
      case 'freePush': E.freePush(G, a.from, a.to); stageFx({ kind: 'piston', args: { from: a.from, to: a.to } }, [{ from: a.from, to: a.to }], []); sound('move'); break;
      case 'mgLeave':
        if (ui.mg) forceMinigame(a.color);
        return;
      case 'mgScore':
        if (ui.mg && !ui.mg.closing) { ui.mg.scores[a.color] = a.score; ui.mg.handle.remote(a.color, a.score, true); finishMinigameUI(); }
        return;
      case 'claimExtra': E.claimExtra(G, a.color, a.id, !!a.dev); break; // dev: from the dev panel
      case 'mgProg': if (ui.mg && !ui.mg.closing) ui.mg.handle.remote(a.color, a.score, false); return;
      case 'buy':
        if (a.t != null) ui.clock[G.turn] = Math.min(TIME_CONTROL, a.t);
        E.buyPiece(G, a.piece, a.sq); sound('reveal'); ui.fresh = a.sq; return afterAction();
      case 'swap':
        if (a.t != null) ui.clock[G.turn] = Math.min(TIME_CONTROL, a.t);
        E.doSwap(G, a.a, a.b); sound('reveal'); return afterAction();
      case 'resign': E.resign(G, a.color); return gameOver();
      case 'timeout': if (!G.result) { ui.clock[a.color] = TIME_CONTROL; E.timeout(G, a.color); } return gameOver();
      case 'drawOffer': ui.drawOffered = true; sound('reveal'); break;
      case 'drawReply':
        if (a.accept) { E.agreeDraw(G); return gameOver(); }
        ui.flash = 'Your draw offer was declined.';
        break;
      case 'rematch':
        if (ui.net && ui.net.role === 'host') return startOnlineGame(ui.shuffle ? 'shuffle' : ui.gameMode);
        break;
    }
  } catch (e) {
    ui.flash = `Sync problem: ${e.message}`;
  }
  render();
}

// ---------------------------------------------------------------- reconnecting
// While an online game runs, it's saved in this browser. If the connection drops, the guest keeps trying to rejoin
// and the host keeps its channel open for 2 minutes; after a reload, a Rejoin prompt brings the game back.
// When both are back, each sends its copy of the game and both continue from the one that's further along.
const RECONNECT_MS = 120000, ACTIVE_MAX_AGE = 10 * 60 * 1000;
let reconnectTimer = null, lastSaved = '';
function saveActive() {
  const n = ui.net;
  if (!ui.online || !n || n.via !== 'relay' || !(ui.phase === 'play' || ui.phase === 'secret') || !G.gid || (G.result)) return;
  const key = `${G.gid}:${G.ply}:${G.history.length}:${ui.phase}:${n.status}`;
  if (key === lastSaved) return;
  lastSaved = key;
  tick();
  store.set('active', {
    code: n.code, role: n.role, myColor: n.myColor, mode: ui.gameMode, oppName: n.oppName, oppUid: n.oppUid || null,
    names: ui.names, uids: ui.uids || {}, G, clock: { w: ui.clock.w, b: ui.clock.b }, ready: ui.ready, phase: ui.phase, savedAt: Date.now(),
  });
}
function forgetActive() { lastSaved = ''; store.set('active', null); }
function beginReconnect(n) {
  n.status = 'reconnecting';
  n.conn = null;
  n.reconnectUntil = Date.now() + RECONNECT_MS;
  stopClock();
  clearTimeout(reconnectTimer);
  render();
  const giveUp = () => { if (ui.net === n && n.status === 'reconnecting') { n.status = 'closed'; forgetActive(); refresh(); } };
  if (n.role === 'host') { reconnectTimer = setTimeout(giveUp, RECONNECT_MS); return; } // the host waits for the guest to come back
  const retry = () => {
    if (ui.net !== n || n.status !== 'reconnecting') return;
    if (Date.now() > n.reconnectUntil) return giveUp();
    Relay.join(n.code).then((conn) => {
      if (ui.net !== n || n.status !== 'reconnecting') return conn.close();
      n.peer = { destroy: () => conn.close() };
      bindConn(n, conn);
    }).catch(() => { reconnectTimer = setTimeout(retry, 3000); });
  };
  reconnectTimer = setTimeout(retry, 1500);
}
/** Both sides are back: continue from whichever copy of the game is further along. */
function finishReconnect(m) {
  const n = ui.net;
  const theirs = m.G, ahead = theirs.ply > G.ply || (theirs.ply === G.ply && theirs.history.length > G.history.length);
  if (ahead) { G = theirs; ui.clock.w = m.clock.w; ui.clock.b = m.clock.b; if (m.ready) ui.ready = { ...ui.ready, ...m.ready }; }
  clearTimeout(reconnectTimer);
  n.status = 'connected';
  // The same minigame is still going here: a short drop doesn't restart it. Send a finished score again, in case it got lost.
  const mg = ui.mg && !ui.mg.closing && G.minigame && G.minigame.seed === ui.mg.seed ? ui.mg : null;
  if (mg) ui.mg = null;
  cancelSpin();
  if (mg) { ui.mg = mg; mg.game = G; $('mg').classList.remove('hidden'); if (mg.scores[ui.viewer] != null) sendAct({ kind: 'mgScore', color: ui.viewer, score: mg.scores[ui.viewer] }); stopClock(); return render(); }
  if (G.result) return gameOver();
  if (ui.phase === 'secret') checkReady();
  if (ui.phase === 'play') { startClock(G.turn); coachTurn(); }
  render();
  if (G.minigame && !ui.mg) startMinigameUI();
}
/** After a reload: put the saved game back on the board and reconnect. */
function resumeOnline(s) {
  showGame();
  closeModal();
  cancelSpin();
  resetTransient();
  G = s.G;
  Object.assign(ui, {
    online: true, bot: null, gameMode: s.mode, names: s.names, uids: s.uids || {}, rate: {}, viewer: s.myColor,
    clock: { w: s.clock.w, b: s.clock.b, running: null, since: 0 }, ready: s.ready || { w: true, b: true }, phase: s.phase, setupQueue: [],
    selected: null, moves: [], tool: null, swapFirst: null, fresh: null, flash: '', flipped: false, showResult: false, drawOffered: false, premoves: [], preSel: false,
  });
  if (ui.phase === 'secret' && !ui.ready[ui.viewer]) { const steps = setupSteps(); ui.setupQueue = steps.length ? [{ color: ui.viewer, steps, started: true }] : []; }
  const n = ui.net = { role: s.role, code: s.code, myColor: s.myColor, status: 'reconnecting', mode: s.mode, oppName: s.oppName, oppUid: s.oppUid, via: 'relay', error: '' };
  if (s.role === 'host') {
    const host = () => Relay.host(s.code).then((h) => {
      if (ui.net !== n) return h.destroy();
      n.peer = h;
      h.on('connection', (conn) => acceptConn(n, conn));
    }).catch(() => { if (ui.net === n && n.status === 'reconnecting') setTimeout(host, 3000); }); // the old page may still hold the code for a moment
    host();
  }
  beginReconnect(n);
}
function offerRejoin() {
  const s = store.get('active', null);
  if (!s || !s.G || Date.now() - s.savedAt > ACTIVE_MAX_AGE || !Relay || !relayOn()) { if (s) forgetActive(); return; }
  const t = $('toast');
  t.innerHTML = `<div class="toast-text">${I.globe}<span>You left an online <b>${esc(modeInfo(s.mode).name)}</b> game against <b>${esc(s.oppName || 'your opponent')}</b>.</span></div>
    <div class="btn-row"><button class="btn primary" data-t="rejoin">Rejoin</button><button class="btn" data-t="drop">Abandon</button></div>`;
  t.classList.remove('hidden');
  t.querySelector('[data-t="rejoin"]').onclick = () => { t.classList.add('hidden'); resumeOnline(s); };
  t.querySelector('[data-t="drop"]').onclick = () => { t.classList.add('hidden'); forgetActive(); };
}

// ---------------------------------------------------------------- rendering
function pieceHTML(p, extra = '') {
  if (p.type === 'X') return `<div class="wall-tile" title="Brick wall">${I.pw_wall}</div>`;
  const omni = isOmni();
  const seeTrue = omni || p.owner === ui.viewer;
  const t = seeTrue ? p.type : p.shown;
  let badges = '';
  if (seeTrue && p.shown && p.shown !== p.type) {
    badges += `<span class="badge mask" title="Your opponent sees a ${PIECE_NAME[p.shown]}">${pieceSVG(p.shown, 'w')}</span>`;
  }
  for (const c of omni ? [W, B] : [ui.viewer]) {
    const tr = G.traitor[c];
    if (tr && tr.id === p.id && !tr.used) badges += `<span class="badge dagger" title="${COLOR[c]}'s traitor">${I.traitor}</span>`;
    if (G.shifter && G.shifter[c] === p.id) badges += `<span class="badge lizard" title="${COLOR[c]}'s shapeshifter">${I.shifter}</span>`;
  }
  const kind = p.kind && (seeTrue || p.shown === p.type) ? p.kind : null;
  const net = G.nets && G.nets.find((n) => n.id === p.id && G.ply <= n.ply);
  if (net) { // how many of its own turns it stays stuck
    let left = 0;
    for (let k = G.ply; k <= net.ply; k++) if (((k - G.ply) % 2 === 0) === (G.turn === p.owner)) left++;
    extra += ' netted';
    badges += `<span class="badge netcount" title="Caught in a net: can't move for ${left} more turn${left === 1 ? '' : 's'}">${left}</span>`;
  }
  if (G.bleed && G.bleed.some((n) => n.id === p.id && n.ply >= G.ply)) extra += ' bleeding';
  if (p.heart && seeTrue) badges += '<span class="badge heart" title="Davey Jones\'s heart is hidden in this piece">❤</span>';
  if (ui.heartNear && ui.heartNear.includes(p.id)) { badges += '<span class="badge sense" title="The heart is within one square of this piece">💓</span>'; extra += ' sensing'; }
  return `<div class="pc ${p.owner} ${extra}${kind ? ' unit' : ''}"${kind ? ` style="--ac:${(armyOfKind(kind) || {}).color}" title="${esc(E.KINDS[kind].name)}: ${esc(E.KINDS[kind].desc)}"` : ''}>${t ? pieceSVG(t, p.owner, kind) : tokenSVG(p.owner)}${badges}</div>`;
}

function currentStep() { return ui.phase === 'secret' && ui.setupQueue[0] ? ui.setupQueue[0].steps[0] : null; }

function pickSets() {
  const pickable = new Set(), picked = new Set();
  const c = ui.viewer, step = currentStep();
  const each = (fn) => G.board.forEach((p, i) => p && fn(p, i));
  if (step === 'hiddenQueen') {
    each((p, i) => { if (p.owner === c && p.shown === 'P') pickable.add(i); });
    const f = E.findById(G, G.hiddenQueen[c]); if (f) picked.add(f.sq);
  } else if (step === 'traitor') {
    each((p, i) => { if (p.owner !== c && p.type !== 'K') pickable.add(i); });
    const f = G.traitor[c] && E.findById(G, G.traitor[c].id); if (f) picked.add(f.sq);
  } else if (step === 'mines') {
    for (let i = 0; i < 64; i++) if (c === W ? E.rankOf(i) >= 4 : E.rankOf(i) <= 3) pickable.add(i);
    G.mines[c].forEach((i) => picked.add(i));
  } else if (step === 'shifter') {
    each((p, i) => { if (p.owner === c && p.type !== 'K') pickable.add(i); });
    const f = E.findById(G, G.shifter[c]); if (f) picked.add(f.sq);
  } else if (step === 'heart') {
    each((p, i) => { if (p.owner === c && p.type !== 'K') pickable.add(i); });
    const f = E.findById(G, G.hearts[c]); if (f) picked.add(f.sq);
  } else if ((ui.tool === 'power' || ui.tool === 'freepush') && ui.power) {
    const k = ui.power.picks.length;
    for (const o of powerMatches()) if (o.clicks[k]) o.clicks[k].forEach((i) => pickable.add(i));
    ui.power.picks.forEach((i) => picked.add(i));
  } else if (ui.tool === 'buy') {
    E.legalDrops(G, c, ui.buyType).forEach((i) => pickable.add(i));
  } else if (ui.predict) {
    const g = ui.predict.guess;
    if (g) { picked.add(g.from); picked.add(g.to); }
  } else if (ui.tool === 'swap') {
    each((p, i) => { if (p.owner === c && p.type !== 'K') pickable.add(i); });
    if (ui.swapFirst != null) picked.add(ui.swapFirst);
  } else if (ui.tool === 'traitor' && ui.selected != null) {
    picked.add(ui.selected);
  }
  return { pickable, picked };
}

function renderBoard() {
  const flip = (ui.viewer === B) !== ui.flipped;
  const targets = new Map(ui.moves.map((m) => [m.to, m]));
  const { pickable, picked } = pickSets();
  const shown = ui.premoves.length ? preBoard() : G.board; // queued premoves are drawn as if played
  const preSquares = new Set(ui.premoves.flatMap((q) => [q.from, q.to]));
  let html = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const r = flip ? row : 7 - row, f = flip ? 7 - col : col, i = E.sq(f, r);
      const cls = ['sq', (f + r) % 2 === 1 ? 'light' : 'dark'];
      const lm = G.lastMove;
      if ((lm && ui.phase !== 'menu' && (lm.from === i || lm.to === i)) || ui.selected === i) cls.push('hl');
      if (picked.has(i)) cls.push('pick');
      if (pickable.has(i)) cls.push('pickable');
      if (preSquares.has(i)) cls.push('pre');
      const p = shown[i], real = G.board[i];
      let inner = '';
      if (col === 0) inner += `<span class="coord rank">${r + 1}</span>`;
      if (row === 7) inner += `<span class="coord file">${E.FILES[f]}</span>`;
      if (real && real.type === 'K' && G.check === real.owner && ui.phase !== 'menu') cls.push('incheck');
      const rev = ui.review && ui.analysis && ui.analysis.byFrame[ui.review.k];
      if (rev && G.lastMove && G.lastMove.to === i) inner += clsBadge(rev.cls, 'on-board');
      const mark = ui.marks.find((x) => x.sq === i);
      if (mark) inner += `<span class="mark" style="background:${ANNOT[mark.color].square}"></span>`;
      if (p) inner += pieceHTML(p, ui.fresh === i ? 'fresh' : '');
      const m = targets.get(i);
      if (m) inner += p || m.ep ? '<span class="ring"></span>' : '<span class="dot"></span>';
      if (ui.phase !== 'menu' && (isOmni() ? [W, B] : [ui.viewer]).some((c) => G.mines[c].includes(i))) inner += `<span class="mine" title="Mine">${I.mine}</span>`;
      if (G.twists.powers && ui.phase !== 'menu') {
        for (const c of [W, B]) { const pr = G.portals[c]; if (pr && (pr.a === i || pr.b === i)) inner += `<span class="portal ${c}" title="${COLOR[c]}'s portal"></span>`; }
        if ((isOmni() ? [W, B] : [ui.viewer]).some((c) => G.bananas[c].includes(i))) inner += `<span class="banana" title="Banana peel">${I.pw_banana}</span>`;
        if (G.holes.includes(i)) inner += '<span class="hole" title="Hole: pieces that walk in fall and are lost"></span>';
      }
      if (ui.phase !== 'menu' && G.lastExplosion === i) inner += `<span class="boom">${I.boom}</span>`;
      html += `<div class="${cls.join(' ')}" data-sq="${i}">${inner}</div>`;
    }
  }
  boardEl.innerHTML = html;
  hideInFlight();
}

function material(c) {
  return G.captured[c].filter((x) => x.owner !== c).reduce((a, x) => a + E.PIECE_VALUE[x.type], 0);
}

function publicChips(c) {
  if (ui.phase === 'menu') return '';
  const t = G.twists;
  if (t.hiddenQueen) {
    const id = G.hiddenQueen[c];
    const f = E.findById(G, id);
    return `<span class="chip ${id == null || (f && f.piece.shown === 'P') ? '' : 'spent'}" title="Secret queen">${I.queen} secret queen</span>`;
  }
  if (t.traitor) {
    const tr = G.traitor[c];
    const spent = tr && (tr.used || !E.findById(G, tr.id));
    return `<span class="chip ${spent ? 'spent' : ''}" title="Traitor">${I.traitor} traitor</span>`;
  }
  if (t.swap) return `<span class="chip ${G.swapUsed[c] ? 'spent' : ''}" title="Secret swap">${I.swap} swap</span>`;
  if (t.objective) return `<span class="chip" title="Secret objective">${I.objective} objective</span>`;
  if (t.mines) return `<span class="chip ${G.mines[c].length ? '' : 'spent'}" title="Hidden mines left">${I.mine} ×${G.mines[c].length}</span>`;
  if (t.prophecy) {
    const wait = E.prophecyWait(G, c);
    return wait
      ? `<span class="chip spent-soft" title="Prophecy recharging">${I.prophecy} in ${wait}</span>`
      : `<span class="chip" title="Prophecy">${I.prophecy} prophecy</span>`;
  }
  if (t.shifter) {
    const id = G.shifter[c];
    return `<span class="chip ${id != null && !E.findById(G, id) ? 'spent' : ''}" title="Shapeshifter">${I.shifter} shapeshifter</span>`;
  }
  if (t.history) return G.armies[c] ? `<span class="chip army-chip" style="--ac:${E.ARMIES[G.armies[c]].color}">${esc(E.ARMIES[G.armies[c]].name)}</span>` : '<span class="chip">choosing an army…</span>';
  if (t.powers) return `<span class="chip" title="Powers ready to use">${I.bolt} ${G.powers[c].filter((p) => !p.wait).length}/3 ready${G.extras[c].length ? ` +${G.extras[c].length} extra` : ''}</span>`;
  if (t.gambler) return `<span class="chip coin-chip" title="Coins">${I.coin} ${G.coins[c]}</span>`;
  return '';
}

function capturedHTML(c) {
  const caps = G.captured[c].filter((x) => x.owner !== c);
  const groups = ['P', 'N', 'B', 'R', 'Q', 'S', 'K'].map((t) => caps.filter((x) => x.type === t)).filter((g) => g.length);
  const adv = material(c) - material(other(c));
  return groups.map((g) => `<span class="grp">${g.map((x) => pieceSVG(x.type, x.owner)).join('')}</span>`).join('')
    + (adv > 0 ? `<span class="adv">+${adv}</span>` : '');
}

const avatar = (c, cls = '') => `<div class="avatar ${c} ${cls}">${pieceSVG('P', c)}</div>`;

function renderBar(el, c) {
  const you = (ui.online || ui.bot) && c === ui.viewer ? ' · you' : '';
  const rate = ui.online && ui.rate && ui.rate[c] != null ? ` · ${ui.rate[c]}` : '';
  const coach = isCoach() && ui.coachOf && ui.coachOf[c] ? ` · coach ${c === ui.viewer ? 'you' : esc(ui.coachOf[c])}` : '';
  el.innerHTML = `
    ${avatar(c)}
    <div class="who">
      <div class="name"><span class="nm">${nm(c)}</span><span class="tag">(${COLOR[c]}${coach || you}${rate})</span><span class="chips">${publicChips(c)}</span></div>
      <div class="caps">${capturedHTML(c)}</div>
    </div>
    <div class="clock" data-c="${c}"><span class="ci">${I.clock}</span><span class="ct">${fmtLeft(c)}</span></div>`;
}

function renderPromo() {
  const el = $('promo');
  if (!ui.promo) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const m = ui.promo;
  const from = (m.pre ? preBoard() : G.board)[m.from];
  if (!from) { ui.promo = null; el.classList.add('hidden'); return; }
  const color = from.owner;
  const flip = (ui.viewer === B) !== ui.flipped;
  const col = flip ? 7 - E.fileOf(m.to) : E.fileOf(m.to);
  const row = flip ? E.rankOf(m.to) : 7 - E.rankOf(m.to);
  el.style.left = `${col * 12.5}%`;
  el.style.top = row === 0 ? '0' : 'auto';
  el.style.bottom = row === 0 ? 'auto' : '0';
  el.classList.toggle('up', row !== 0);
  const ac = G.twists.history && G.armies[color] ? E.ARMIES[G.armies[color]].color : '';
  el.innerHTML = E.promoOptions(G, color).map((t) => {
    const k = E.KINDS[t]; // an army special piece
    return k ? `<button data-promo="${t}" class="army" style="--ac:${ac}" title="${esc(k.name)}: ${esc(k.desc)}">${pieceSVG(k.base, color, t)}</button>`
      : `<button data-promo="${t}" title="${PIECE_NAME[t]}">${pieceSVG(t, color)}</button>`;
  }).join('')
    + '<button data-promo="x" class="x" title="Cancel">✕</button>';
  el.classList.remove('hidden');
}

// Sliding move animation (chess.com style): after the board re-renders, each moved piece
// is drawn back at its old square and glides to the new one.
const reduceMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
function slidesFor(move) {
  if (G.lastSpin && !G.lastSpin.won) return []; // the attacker lost its spin, so nothing travels
  if (G.lastMove && G.lastMove.act === 'throw') return [{ from: G.lastMove.to, to: G.lastMove.dest }]; // thrown by a kung fu master
  if (G.lastMove && G.lastMove.shot) return []; // a shot: the shooter stays put
  if (G.lastMove && G.lastMove.from === move.from && G.lastMove.to !== move.to) return [{ from: move.from, to: G.lastMove.to }]; // slipped or warped
  const out = [{ from: move.from, to: move.to }];
  const p = G.board[move.to];
  if (p && p.type === 'K' && Math.abs(E.fileOf(move.to) - E.fileOf(move.from)) === 2) { // castling: the rook moves too
    const r = E.rankOf(move.from), kingside = E.fileOf(move.to) === 6;
    out.push({ from: E.sq(kingside ? 7 : 0, r), to: E.sq(kingside ? 5 : 3, r) });
  }
  return out;
}
function runSlides() {
  const list = ui.anim;
  ui.anim = null;
  if (!list || reduceMotion()) return;
  for (const x of list) {
    const { from, to } = x;
    const fromEl = boardEl.querySelector(`[data-sq="${from}"]`);
    const toEl = boardEl.querySelector(`[data-sq="${to}"]`);
    const pc = toEl && toEl.querySelector('.pc');
    if (!fromEl || !pc || !pc.animate) continue; // e.g. the piece was blown up by a mine
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top, at = (k, extra = '') => ({ transform: `translate(${dx * k}px, ${dy * k}px) ${extra}` });
    const viaEl = x.via != null && boardEl.querySelector(`[data-sq="${x.via}"]`), v = viaEl && viaEl.getBoundingClientRect();
    const vx = v ? v.left - b.left : 0, vy = v ? v.top - b.top : 0;
    const frames = {
      suck: [at(1), at(0.86, 'scale(.82)'), at(0, 'scale(1.08)'), at(0)], // creeps, then gets sucked in
      spin: [at(1, 'rotate(0deg)'), at(0.5, 'rotate(200deg) scale(.9)'), at(0, 'rotate(360deg)')],
      bounce: [at(1), at(0.1, 'translateY(-10px)'), at(0)],
      slip: [at(1), { transform: `translate(${vx}px, ${vy}px) rotate(-8deg)`, offset: 0.3 }, at(0, 'rotate(0)')],
      warp: [at(1), { transform: `translate(${vx}px, ${vy}px)`, opacity: 1, offset: 0.3 }, { transform: `translate(${vx}px, ${vy}px) scale(.2) rotate(180deg)`, opacity: 0, offset: 0.5 }, { transform: 'scale(.2)', opacity: 0, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }],
    }[x.style] || [at(1), at(0)];
    pc.classList.remove('fresh');
    pc.style.zIndex = '20';
    const anim = pc.animate(frames, { duration: x.dur || 170, delay: x.delay || 0, fill: 'backwards', easing: x.ease || 'cubic-bezier(.25,.75,.4,1)' });
    anim.onfinish = anim.oncancel = () => { pc.style.zIndex = ''; };
  }
}

function render() {
  saveActive();
  heartAlert();
  const intro = G.twists.history && ui.phase === 'play' && G.ply === 0 && !ui.armyIntro && G.armies.w && G.armies.b;
  if (intro) ui.armyIntro = true;
  if (!ui.review && !ui.predict && (ui.phase === 'play' || ui.phase === 'over') && G.history) {
    const key = `${G.gid || ''}:${G.ply}:${G.history.length}`, f = ui.frames || (ui.frames = []);
    if (!f.length || f[f.length - 1].key !== key) f.push({ key, G: structuredClone(G) });
  }
  const bottom = ui.flipped ? other(ui.viewer) : ui.viewer;
  renderBoard();
  runSlides();
  runFx();
  renderBar($('bar-bottom'), bottom);
  renderBar($('bar-top'), other(bottom));
  renderPanel();
  renderBoardModal();
  renderPromo();
  renderArrows();
  updateClocks();
  if (intro) showArmyIntro();
}
function refresh() { if (ui.lobbyOpen) renderLobby(); else render(); }

// ---------------------------------------------------------------- power effects
// Pieces a power moved glide to their new squares; new pieces pop in; each power adds its own little show.
function boardDiff(before, after) {
  const pos = new Map();
  before.forEach((p, i) => { if (p) pos.set(p.id, i); });
  const slides = [], born = [];
  after.forEach((p, i) => {
    if (!p) return;
    const j = pos.get(p.id);
    if (j == null) born.push(i);
    else if (j !== i) slides.push({ from: j, to: i, dur: 420 });
  });
  return { slides, born };
}
/** After a move: a banana slip or a portal warp gets its own effect (and a slide, even for a dragged piece). */
function moveFx(m, dropped) {
  armyAftermath();
  const last = G.history[G.history.length - 1], note = (last && last.note) || '';
  if (G.lastMove && G.lastMove.fell) { // it walked (or slid) into a hole: draw it falling in
    const lost = [...G.captured.w, ...G.captured.b].filter((x) => x.by === 'hole').pop();
    ui.fx = { kind: 'fall', from: dropped ? m.to : m.from, at: G.lastMove.to, piece: lost ? pieceSVG(lost.type, lost.owner) : '' };
    ui.anim = null;
    ui.fxUntil = performance.now() + 1300;
    return;
  }
  if (!G.lastMove || (G.lastMove.to === m.to && G.lastMove.via == null)) return;
  const warp = note.includes('[portals]'), slip = note.includes('[banana]'), via = G.lastMove.via != null ? G.lastMove.via : m.to;
  ui.anim = [{ from: dropped ? m.to : m.from, via, to: G.lastMove.to, dur: warp ? 1300 : 1100, style: warp ? 'warp' : 'slip', ease: 'ease-out' }];
  ui.fx = slip ? { kind: 'slip', at: via } : { kind: 'warp', a: via, b: G.lastMove.to };
  ui.fxUntil = performance.now() + 1400;
}
// [build-up before anything moves, travel time, easing, travel style]
const FX_TIME = {
  piston: [700, 320, 'cubic-bezier(.2,.9,.3,1)'],
  magnet: [1100, 800, 'cubic-bezier(.6,0,1,.4)', 'suck'],
  tornado: [800, 950, 'ease-in-out', 'spin'],
  bowling: [350, 300, 'ease-out'],
  blower: [750, 700, 'cubic-bezier(.5,0,.9,.6)'],
  quake: [650, 520, 'ease-out', 'bounce'],
  wall: [650, 0], portals: [750, 0], banana: [0, 0], hole: [600, 0],
  rewind: [800, 750, 'ease-in-out'],
  prize: [300, 450],
};
/** Plan a power's show: the effect builds up first, then the pieces move, then new pieces pop in. */
function stageFx(fx, slides, born) {
  const [build, travel, ease, style] = FX_TIME[fx.kind] || [0, 420];
  for (const s of slides) Object.assign(s, { delay: build, dur: travel || 420, ease, style });
  let end = build + (slides.length ? travel || 420 : 0) + (born.length ? 500 : 0);
  if (fx.kind === 'bowling') { // each piece is knocked aside when the ball reaches it
    const startRank = fx.by === W ? 0 : 7;
    for (const s of slides) s.delay = build + 1300 * Math.abs(E.rankOf(s.from) - startRank) / 7;
    end = build + 1300 + travel;
  }
  ui.anim = slides;
  ui.fx = { ...fx, born, build };
  ui.fxUntil = performance.now() + end + 200;
}
const fxWait = () => Math.max(0, (ui.fxUntil || 0) - performance.now());
const boardWrap = $('board-wrap');
function sqBox(i) {
  const el = boardEl.querySelector(`[data-sq="${i}"]`);
  if (!el) return null;
  const a = el.getBoundingClientRect(), w = boardWrap.getBoundingClientRect();
  return { x: a.left - w.left, y: a.top - w.top, s: a.width };
}
function fxBox(cls, squares, html = '', ms = 1200, vars = {}) {
  const boxes = squares.map(sqBox).filter(Boolean);
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.s)), y1 = Math.max(...boxes.map((b) => b.y + b.s));
  const d = document.createElement('div');
  d.className = `fx ${cls}`;
  Object.assign(d.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
  for (const [k, v] of Object.entries(vars)) d.style.setProperty(k, v);
  d.innerHTML = html;
  $('fx').appendChild(d);
  setTimeout(() => d.remove(), ms);
  return d;
}
const rowOf = (r) => Array.from({ length: 8 }, (_, f) => E.sq(f, r));
const fileOfSq = (f) => Array.from({ length: 8 }, (_, r) => E.sq(f, r));
function shake(cls, ms) { boardWrap.classList.remove(cls); void boardWrap.offsetWidth; boardWrap.classList.add(cls); setTimeout(() => boardWrap.classList.remove(cls), ms); }
function runFx() {
  const fx = ui.fx;
  ui.fx = null;
  if (!fx || reduceMotion()) return;
  for (const i of fx.born || []) {
    const el = boardEl.querySelector(`[data-sq="${i}"] .pc, [data-sq="${i}"] .wall-tile`);
    if (el) { el.style.animationDelay = `${fx.build || 0}ms`; el.classList.add('pop'); }
  }
  const a = fx.args || {};
  for (const g of fx.gulps || []) { // something was shoved into a hole: it drops in once the pieces have moved
    const el = fxBox('fx-gulp', [g.at], g.piece, 2600);
    if (el) el.style.animationDelay = `${(fx.build || 0) + 250}ms`;
  }
  if (fx.kind === 'army') return runArmyFx(fx);
  switch (fx.kind) {
    case 'piston': {
      const s = sqBox(a.from), t = sqBox(a.to);
      if (!s || !t) break;
      const ang = Math.atan2(t.y - s.y, t.x - s.x) * 180 / Math.PI;
      fxBox('fx-piston', [a.from], `<span style="transform:rotate(${ang}deg)">${I.pw_piston}</span>`, 1300, { '--dx': `${(t.x - s.x) * 0.5}px`, '--dy': `${(t.y - s.y) * 0.5}px` });
      break;
    }
    case 'magnet':
      fxBox('fx-magnet', [a.at], `${I.pw_magnet}<i></i><i></i><i></i><i></i>`, 2100);
      break;
    case 'tornado': {
      const f = E.fileOf(a.at), r = E.rankOf(a.at), area = [];
      for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) area.push(E.sq(f + df, r + dr));
      fxBox('fx-tornado', area, `<span>${I.pw_tornado}</span>`, 1900);
      break;
    }
    case 'bowling': {
      const start = E.sq(a.file, fx.by === W ? 0 : 7), end = E.sq(a.file, fx.by === W ? 7 : 0);
      const s = sqBox(start), t = sqBox(end);
      if (s && t) fxBox('fx-ball', [start], '<b></b>', 1800, { '--dx': `${t.x - s.x}px`, '--dy': `${t.y - s.y}px` });
      break;
    }
    case 'blower': {
      const e = other(fx.by), here = sqBox(E.sq(0, a.rank)), back = sqBox(E.sq(0, Math.max(0, Math.min(7, a.rank - (e === W ? 1 : -1)))));
      const dy = here && back ? Math.sign(back.y - here.y) || 1 : 1;
      const streaks = Array.from({ length: 9 }, (_, k) => `<i style="left:${4 + k * 11.5}%;animation-delay:${(k % 3) * 0.12}s"></i>`).join('');
      fxBox('fx-wind', rowOf(a.rank), `${streaks}<span>${I.pw_blower}</span>`, 1700, { '--dir': dy });
      break;
    }
    case 'quake':
      shake('quaking', 1200);
      fxBox('fx-quake-row', rowOf(a.rank), '', 1300);
      break;
    case 'wall':
      fxBox('fx-dust', [a.a], '', 1300); fxBox('fx-dust', [a.b], '', 1300);
      break;
    case 'banana':
      if (fx.by === ui.viewer || isOmni()) fxBox('fx-drop', [a.at], I.pw_banana, 1000); // only the owner sees where it went
      break;
    case 'portals':
      fxBox('fx-portal-pop', [a.a], '', 1300); fxBox('fx-portal-pop', [a.b], '', 1300);
      break;
    case 'rewind':
      shake('rewinding', 1600);
      fxBox('fx-rewind', [E.sq(3, 3), E.sq(4, 4)], I.pw_rewind, 1600);
      break;
    case 'slip':
      fxBox('fx-slip', [fx.at], I.pw_banana, 1200);
      break;
    case 'hole':
      fxBox('fx-dig', [a.at], '', 1200);
      break;
    case 'fall': {
      const s = sqBox(fx.from), t = sqBox(fx.at);
      if (s && t && fx.piece) fxBox('fx-fall', [fx.from], fx.piece, 1300, { '--dx': `${t.x - s.x}px`, '--dy': `${t.y - s.y}px` });
      break;
    }
    case 'warp':
      fxBox('fx-warp', [fx.a], '', 1000);
      fxBox('fx-warp late', [fx.b], '', 1500);
      break;
  }
}

// ---------------------------------------------------------------- panel
function traitorDesc(c) {
  const tr = G.traitor[c];
  if (!tr) return 'not chosen yet';
  if (tr.used) return 'already used';
  const f = E.findById(G, tr.id);
  if (!f) return 'captured before it could act';
  const t = isOmni() ? f.piece.type : f.piece.shown || f.piece.type;
  return `${COLOR[f.piece.owner]}'s ${PIECE_NAME[t]} on ${E.sqName(f.sq)}`;
}

function queenDesc(c) {
  const id = G.hiddenQueen[c];
  if (id == null) return 'not chosen yet';
  const f = E.findById(G, id);
  if (!f) return 'captured';
  return f.piece.shown === 'P' ? `disguised as the pawn on ${E.sqName(f.sq)}` : `revealed on ${E.sqName(f.sq)}`;
}

function secretItems(c) {
  const t = G.twists, items = [];
  if (t.coach) {
    const pl = c === ui.viewer ? ui.plan : ui.oppPlan;
    if (pl) items.push(`<li><span class="ic">${I.fly}</span><div>Game plan: <b>${['opening', 'strategy', 'style', 'fav'].map((k) => esc(Fly.planItem(k, pl[k]).name)).join(' · ')}</b></div></li>`);
  }
  if (t.objective) {
    const o = E.objectiveById(G.objectives[c]);
    const prog = Math.min(o.progress(G, c), o.goal);
    items.push(`<li><span class="ic">${I.objective}</span><div><b>${o.text}</b>
      <div class="progress"><i style="width:${(prog / o.goal) * 100}%"></i></div></div></li>`);
  }
  if (t.hiddenQueen) items.push(`<li><span class="ic">${I.queen}</span><div>Secret queen: <b>${queenDesc(c)}</b></div></li>`);
  if (t.traitor) items.push(`<li><span class="ic">${I.traitor}</span><div>Traitor: <b>${traitorDesc(c)}</b></div></li>`);
  if (t.swap) items.push(`<li><span class="ic">${I.swap}</span><div>Secret swap: <b>${G.swapUsed[c] ? 'used' : 'ready'}</b></div></li>`);
  if (t.mines) {
    const left = G.mines[c].map(E.sqName);
    items.push(`<li><span class="ic">${I.mine}</span><div>Your mines: <b>${left.length ? left.join(', ') : ui.phase === 'secret' ? 'none yet' : 'all used up'}</b></div></li>`);
  }
  if (t.prophecy) {
    const pr = G.prophecy[c];
    const wait = E.prophecyWait(G, c);
    const again = wait ? ` Ready again in ${wait} turn${wait === 1 ? '' : 's'}.` : ' Ready to use again.';
    const txt = !pr ? 'ready: use it on your turn'
      : pr.state === 'active' ? `waiting: you predicted ${E.sqName(pr.from)} → ${E.sqName(pr.to)}`
      : (pr.state === 'hit' ? 'last one came true!' : 'last one missed.') + again;
    items.push(`<li><span class="ic">${I.prophecy}</span><div>Prophecy: <b>${txt}</b></div></li>`);
  }
  if (t.powers && G.bananas[c].length) {
    items.push(`<li><span class="ic">${I.pw_banana}</span><div>Your hidden banana peels: <b>${G.bananas[c].map(E.sqName).join(', ')}</b></div></li>`);
  }
  if (t.shifter) {
    const id = G.shifter[c], f = E.findById(G, id);
    const txt = id == null ? 'not chosen yet' : !f ? 'captured'
      : `${PIECE_NAME[f.piece.type]} on ${E.sqName(f.sq)}${f.piece.shown !== f.piece.type ? `, disguised as a ${PIECE_NAME[f.piece.shown]}` : ''}`;
    items.push(`<li><span class="ic">${I.shifter}</span><div>Shapeshifter: <b>${txt}</b></div></li>`);
  }
  return items.join('');
}

function setupCard() {
  const c = ui.viewer, step = currentStep();
  if (ui.badArmy) {
    return `<div class="card alert"><h3>${I.warn} This game can’t start</h3><p>${nm(other(c))} picked an army your version of the game doesn’t have. Both reload the page, then start a new game.</p>
      <button class="btn" data-act="leave-online">Leave game</button></div>`;
  }
  if (!step) {
    return `<div class="card"><h3><span class="spinner"></span>Waiting for ${nm(other(c))}</h3>
      <p>Your setup is locked in. The game starts as soon as your opponent finishes their secret setup.</p></div>`;
  }
  const head = `<div class="eyebrow">${nm(c)} · secret setup</div>`;
  if (step === 'hiddenQueen') {
    return `<div class="card alert">${head}<h3>${I.queen} Pick your secret queen</h3>
      <p>Click one of your pawns. It secretly becomes a second queen. It keeps looking like a pawn while it moves like one, and is revealed the moment it makes a queen move.</p>
      <button class="btn primary big" data-act="confirm" ${G.hiddenQueen[c] == null ? 'disabled' : ''}>Confirm</button></div>`;
  }
  if (step === 'traitor') {
    return `<div class="card alert">${head}<h3>${I.traitor} Choose your traitor</h3>
      <p>Click one enemy piece (not the king). Once per game, on your turn, you can move it as if it were yours.</p>
      <button class="btn primary big" data-act="confirm" ${G.traitor[c] == null ? 'disabled' : ''}>Confirm</button></div>`;
  }
  if (step === 'mines') {
    const n = G.mines[c].length;
    return `<div class="card alert">${head}<h3>${I.mine} Plant your mines</h3>
      <p>Click ${E.MINES} squares in your opponent's half of the board (click again to move one). Any enemy piece except the king that lands on a mine is blown up. Your opponent can't see them.</p>
      <button class="btn primary big" data-act="confirm" ${n === E.MINES ? '' : 'disabled'}>${n === E.MINES ? 'Confirm' : `Pick ${E.MINES - n} more`}</button></div>`;
  }
  if (step === 'shifter') {
    return `<div class="card alert">${head}<h3>${I.shifter} Choose your shapeshifter</h3>
      <p>Click one of your pieces (not the king). Each time it captures, it secretly becomes the piece it captured, while keeping its current look.</p>
      <button class="btn primary big" data-act="confirm" ${G.shifter[c] == null ? 'disabled' : ''}>Confirm</button></div>`;
  }
  if (step === 'army') {
    return `<div class="card alert">${head}<h3 data-act="dev-tap">${I.helmet} Choose your army</h3>
      <p>Your opponent sees which army you pick. The units on each card replace those pieces in your army.</p>
      ${ui.devArmies ? `<div class="dev-panel"><b>DEV PANEL</b><span>Every army, including ones still in development (marked DEV).</span><button class="btn ghost small" data-act="dev-close">Close</button></div>` : ''}
      <div class="army-list ${ui.devArmies ? 'dev' : ''}">${(ui.devArmies ? Object.keys(E.ARMIES) : G.armyOffers[c]).map((id) => armyCard(id, c, G.armies[c] === id)).join('')}</div>
      <button class="btn primary big" data-act="confirm" ${G.armies[c] ? '' : 'disabled'}>${G.armies[c] ? `Lead the ${esc(E.ARMIES[G.armies[c]].name)}` : 'Pick an army'}</button></div>`;
  }
  if (step === 'plan') {
    const lab = { opening: 'Opening', strategy: 'Strategy', style: 'Playstyle', fav: 'Favourite move' };
    return `<div class="card alert">${head}<h3>${I.fly} ${esc(Fly.NAME)}'s game plan</h3>
      <p>Choose how your fly plays. It's secret: your opponent only sees it when the game ends.</p>
      <div class="plan-form">${Object.keys(lab).map((k) => { const cur = Fly.planItem(k, ui.plan[k]); return `<label class="plan-field"><span>${lab[k]}</span>
        <select data-plan="${k}">${Fly.PLAN[k].map((x) => `<option value="${x.id}" ${x.id === cur.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><small>${esc(cur.desc)}</small></label>`; }).join('')}</div>
      <p class="muted">In the game it moves by itself. You can shout orders, tap a piece to make it move that one, and reward or zap its moves.</p>
      <div class="btn-row"><button class="btn" data-act="plan-random">Surprise me</button><button class="btn primary" data-act="confirm">Start the game</button></div></div>`;
  }
  if (step === 'heart') {
    const f = E.findById(G, G.hearts[c]);
    return `<div class="card alert">${head}<h3>${I.helmet} Hide Davey Jones's heart</h3>
      <p>Click one of your pieces (not the king) to hide his heart in it. Your opponent can't see which one. While the heart survives, Davey Jones can't be put in check. If they capture that piece, he becomes mortal.</p>
      <p class="muted">Careful: your opponent is alerted whenever one of their pieces stands right next to the heart.</p>
      ${f ? `<p>Hidden in your <b>${PIECE_NAME[f.piece.type]}</b> on <b>${E.sqName(f.sq)}</b>.</p>` : ''}
      <div class="choice-list"><button class="btn" data-act="heart-random">Hide it in a random piece</button>
      <button class="btn primary big" data-act="confirm" ${f ? '' : 'disabled'}>Confirm</button></div></div>`;
  }
  if (step === 'objective') {
    const o = E.objectiveById(G.objectives[c]);
    return `<div class="card alert">${head}<h3>${I.objective} Your secret objective</h3>
      <div class="objective-card">${o.text}</div>
      <p>Complete it, or capture the enemy king, to win. Your opponent has a different objective you can't see.</p>
      <button class="btn primary big" data-act="confirm">Got it</button></div>`;
  }
  return '';
}

function drawOfferCard() {
  if (!ui.drawOffered || ui.phase !== 'play') return '';
  return `<div class="card alert"><h3>½ Draw offered</h3><p>${nm(other(ui.viewer))} offers a draw.</p>
    <div class="btn-row"><button class="btn primary" data-act="draw-accept">Accept</button><button class="btn" data-act="draw-decline">Decline</button></div></div>`;
}

function shopCard() {
  if (!G.twists.gambler) return '';
  const c = ui.viewer, myTurn = canAct();
  const items = Object.entries(E.PRICES).map(([t, price]) => {
    const can = myTurn && G.coins[c] >= price && E.legalDrops(G, c, t).length > 0;
    return `<button class="shop-item ${ui.tool === 'buy' && ui.buyType === t ? 'on' : ''}" data-act="buy" data-piece="${t}" ${can ? '' : 'disabled'} title="Buy a ${PIECE_NAME[t]}">
      ${pieceSVG(t, c)}<span class="shop-name">${PIECE_NAME[t]}</span><span class="shop-price">${I.coin}${price}</span></button>`;
  }).join('');
  return `<div class="card shop"><div class="shop-head"><h3>${I.shop} Shop</h3><span class="shop-bal">${I.coin} ${G.coins[c]}</span></div>
    <div class="shop-grid">${items}</div>
    <p class="shop-help">Buying uses your turn. Place it on an empty square in your half. It can block a check, but can't give one.</p></div>`;
}

const POWER_HINT = {
  piston: ['Click a piece to shove (not a king).', 'Click the square to shove it toward.'],
  magnet: ['Click the square to put the magnet on.'],
  tornado: ['Click the centre of the 3×3 area to spin.'],
  bowling: ['Click any square in the column to bowl up.'],
  blower: ['Click any square in the row to blow.'],
  quake: ['Click the left half of a row to shake it left, or the right half to shake it right.'],
  wall: ['Click an empty square for the first wall.', 'Click a second empty square.'],
  portals: ['Click an empty square for the first portal.', 'Click a second empty square for the other end.'],
  banana: ['Click an empty square to hide the peel.'],
  hole: ['Click an empty square to dig the hole.'],
  freepush: ['Click an enemy piece to push.', 'Click the empty square to push it to.'],
};
const PRIZE_NAME = { snake: 'the Snake piece', tug: 'a free push', asteroids: 'a double move', typing: 'an extra power of their choice' };

function powersCard() {
  if (!G.twists.powers || ui.phase !== 'play') return '';
  const c = ui.viewer, act = canAct();
  const slots = G.powers[c].map((pw, k) => {
    const P = E.POWERS[pw.id], ready = !pw.wait;
    const usable = act && ready && E.powerOptions(G, c, k).length > 0;
    const on = ui.tool === 'power' && ui.power && ui.power.slot === k;
    return `<button class="power-slot ${on ? 'on' : ''} ${ready ? '' : 'charging'}" data-act="power" data-slot="${k}" ${usable ? '' : 'disabled'} title="${esc(ready ? P.desc : 'Recharging: a new random power arrives when it’s done.')}">
      <span class="ps-ic">${ready ? I['pw_' + pw.id] : I.clock}</span><span class="ps-name">${ready ? P.name : 'Recharging'}</span>
      <span class="ps-state">${ready ? (P.game ? 'Minigame' : 'Ready') : `${Math.min(pw.wait, E.POWER_RECHARGE)} turn${Math.min(pw.wait, E.POWER_RECHARGE) === 1 ? '' : 's'}`}</span></button>`;
  }).join('');
  const push = act && E.freePushOptions(G, c).length && ui.tool !== 'freepush' ? `<button class="btn primary" data-act="freepush">${I.pw_tug} Use your free push</button>` : '';
  // Extras from Typing Test wins: one-use, never recharge, and they stack.
  const extras = G.extras[c].map((id, k) => {
    const P = E.POWERS[id], slot = `x${k}`, usable = act && E.powerOptions(G, c, slot).length > 0;
    const on = ui.tool === 'power' && ui.power && ui.power.slot === slot;
    return `<button class="power-slot extra ${on ? 'on' : ''}" data-act="power" data-slot="${slot}" ${usable ? '' : 'disabled'} title="${esc(`Extra: ${P.desc} Used up once you use it.`)}">
      <span class="ps-ic">${I['pw_' + id]}</span><span class="ps-name">${P.name}</span><span class="ps-state">Extra</span></button>`;
  }).join('');
  const picks = G.extraPicks[c] > 0 && !ui.mg ? `<button class="btn primary" data-act="pick-extra">${I.trophy} Choose your extra power${G.extraPicks[c] > 1 ? ` (${G.extraPicks[c]})` : ''}</button>` : '';
  const dev = ui.devArmies ? `<div class="dev-panel"><b>DEV PANEL</b><button class="btn small primary" data-act="dev-power" ${ui.mg ? 'disabled' : ''}>Take any power</button><button class="btn ghost small" data-act="dev-close">Close</button></div>` : '';
  return `<div class="card powers"><h3 data-act="dev-tap">${I.bolt} Powers</h3>${dev}<div class="power-grid">${slots}</div>${extras ? `<div class="power-grid extras">${extras}</div>` : ''}${picks}${push}
    <p class="shop-help">Using a power takes your turn. A used power recharges for ${E.POWER_RECHARGE} turns, then comes back as a new random one. Hover a power to read what it does.</p></div>`;
}
/** Historical Chess: what each special unit on the board does, yours first, beside the board. */
function armyUnitsCard() {
  if (!G.twists.history || ui.phase !== 'play') return '';
  const me = ui.viewer, foe = me === W ? B : W;
  const side = (c, who) => {
    const id = G.armies[c];
    if (!id) return '';
    const a = E.ARMIES[id];
    const units = Object.entries(a.kinds).map(([type, kind]) => {
      const left = G.board.filter((p) => p && p.owner === c && p.kind === kind).length;
      return `<div class="army-unit ${left ? '' : 'gone'}"><span class="army-unit-pc">${pieceSVG(type, c, kind)}</span>
        <span><b>${esc(E.KINDS[kind].name)} <span class="unit-left">×${left}</span></b><span class="muted">${esc(E.KINDS[kind].desc)}</span></span></div>`;
    }).join('');
    let heart = '';
    if (id === 'pirates') {
      const f = E.findById(G, G.hearts[c]);
      heart = G.heartBroken[c] ? '<div class="heart-status broken">💔 Heart destroyed: Davey Jones can be checked</div>'
        : c === ui.viewer && f ? `<div class="heart-status">❤ Heart beating, hidden in your ${PIECE_NAME[f.piece.type].toLowerCase()} on ${E.sqName(f.sq)}</div>`
        : '<div class="heart-status">❤ Heart beating, hidden in one of these pieces. Capture it to make him mortal.</div>';
    }
    const promos = E.promoOptions(G, c).filter((t) => E.KINDS[t]).map((t) => E.KINDS[t].name).map((n) => `${/^[AEIOU]/.test(n) ? 'an' : 'a'} ${esc(n)}`);
    const promo = promos.length ? `<div class="army-promo muted">♛ Pawns can also promote to ${promos.join(' or ')}</div>` : '';
    return `<div class="army-side" style="--ac:${a.color}"><div class="army-side-head">${armyEmblem(id, 26)}<b>${esc(a.name)}</b><span class="muted">${who}</span></div>${units}${promo}${heart}</div>`;
  };
  return `<div class="card army-units"><h3>${I.helmet} Special units</h3>${side(me, 'You')}${side(foe, nm(foe))}</div>`;
}
/** Typing Test prize: choose any power (except Typing Test) to keep as an extra. */
function openExtraPicker(dev = false) { // dev: the dev panel can take any power, any time
  const c = ui.viewer;
  if (dev ? !(ui.devArmies && G.twists.powers && ui.phase === 'play' && !G.result) : !(G.extraPicks[c] > 0)) return;
  const game = G, ids = Object.keys(E.POWERS).filter((id) => dev || id !== 'typing');
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Choose an extra power"><div class="modal-head"><h2>${dev ? `${I.bolt} Dev panel: take any power` : `${I.trophy} Choose your extra power`}</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body"><p class="lobby-help">It waits beside your 3 slots until you use it. Using it takes your turn, like any power, and then it's gone.</p>
      <div class="pick-grid">${ids.map((id) => `<button class="pick-power" data-pick="${id}"><span class="ps-ic">${I['pw_' + id]}</span><span><b>${esc(E.POWERS[id].name)}</b><span class="muted">${esc(E.POWERS[id].desc)}</span></span></button>`).join('')}</div></div></div>`;
  modal.classList.remove('hidden');
  modal.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    if (G !== game || G.result || ui.mg) { closeModal(); return render(); } // the game moved on while this was open
    try { E.claimExtra(G, c, b.dataset.pick, dev); sendAct({ kind: 'claimExtra', color: c, id: b.dataset.pick, dev: dev || undefined }); } catch (e) { ui.flash = e.message; }
    sound('reveal');
    closeModal();
    render();
  }));
}
function powerMatches() {
  const { opts, picks } = ui.power;
  return opts.filter((o) => picks.every((p, k) => o.clicks[k] && o.clicks[k].includes(p)));
}
function powerClick(i) {
  const pw = ui.power;
  if (pw.picks.includes(i)) { pw.picks = pw.picks.filter((x) => x !== i); return render(); }
  const k = pw.picks.length;
  if (!powerMatches().some((o) => o.clicks[k] && o.clicks[k].includes(i))) return;
  pw.picks.push(i);
  const done = powerMatches().find((o) => o.clicks.length === pw.picks.length);
  if (done) return ui.tool === 'freepush' ? doFreePush(done.args) : doPower(pw.slot, done.args);
  render();
}
function doPower(slot, args) {
  tick();
  const t = Math.round(ui.clock[ui.viewer]);
  let fx;
  try { fx = runPower(slot, args); } catch (e) { ui.flash = e.message; ui.tool = null; ui.power = null; return render(); }
  sendAct({ kind: 'power', slot, args, t });
  afterPower(fx);
}
/** Use a power, remembering what the board looked like so the change can be animated. */
function runPower(slot, args) {
  const by = G.turn, kind = E.powerAt(G, by, slot).id, before = G.board.slice(), holes = G.holes.slice();
  E.usePower(G, slot, args);
  return { kind, args, by, before, holes };
}
function afterPower(fx) {
  sound(fx && fx.kind === 'quake' ? 'boom' : 'reveal');
  ui.tool = null; ui.power = null; ui.fresh = null; ui.anim = null; ui.flash = '';
  if (G.minigame) return startMinigameUI();
  if (fx) {
    const d = boardDiff(fx.before, G.board);
    stageFx(fx, d.slides, d.born);
    ui.fx.gulps = (fx.holes || []).filter((h) => !G.holes.includes(h)).map((h) => { const lost = [...G.captured.w, ...G.captured.b].filter((x) => x.by === 'hole').pop(); return { at: h, piece: lost ? pieceSVG(lost.type, lost.owner) : '' }; });
  }
  afterAction();
}
function doFreePush(args) {
  try { E.freePush(G, args.from, args.to); } catch (e) { ui.flash = e.message; ui.tool = null; return render(); }
  sendAct({ kind: 'freePush', from: args.from, to: args.to });
  sound('move');
  ui.tool = null; ui.power = null; ui.selected = null; ui.moves = [];
  stageFx({ kind: 'piston', args }, [{ from: args.from, to: args.to }], []);
  render();
}

// Minigames: both players play at once. Online, each browser runs its own player and sends the score.
function startMinigameUI() {
  const mg = G.minigame;
  if (!mg || ui.mg) return;
  stopClock();
  ui.selected = null; ui.moves = []; ui.tool = null; ui.power = null;
  const players = [W, B].map((c) => ({
    color: c, name: esc(ui.names[c] || COLOR[c]), bot: ui.bot && ui.bot.id,
    type: ui.bot && ui.bot.color === c ? 'bot' : ui.online && c !== ui.viewer ? 'remote' : 'local',
  }));
  const state = ui.mg = { scores: {}, game: G, seed: mg.seed };
  render();
  state.handle = Mini.start($('mg'), {
    kind: mg.id, seed: mg.seed, players,
    title: `${E.POWERS[mg.id].name}: ${nm(mg.by)} started it. Winner gets ${PRIZE_NAME[mg.id]}!`,
    onDone: (c, score) => {
      if (ui.mg !== state) return;
      state.scores[c] = score;
      if (players.find((p) => p.color === c).type === 'local') sendAct({ kind: 'mgScore', color: c, score });
      finishMinigameUI();
    },
    onProgress: ui.online ? (c, score) => sendAct({ kind: 'mgProg', color: c, score }) : null,
    onLeave: () => {
      if (ui.mg !== state || state.closing) return;
      if (ui.online) sendAct({ kind: 'mgLeave', color: ui.viewer });
      forceMinigame(ui.bot || ui.online ? ui.viewer : null);
    },
  });
}
/** Someone left the minigame: they lose it. With two players on one device, nobody gets the prize. */
function forceMinigame(leaver) {
  const state = ui.mg;
  if (!state) return;
  if (state.closing && state.left && leaver && state.left !== leaver) { state.scores = { w: 0, b: 0 }; return; } // both left at once: a tie
  state.left = leaver || 'both';
  state.scores = leaver ? { [leaver]: 0, [other(leaver)]: 1 } : { w: 0, b: 0 };
  state.closing = false;
  finishMinigameUI(leaver ? `${nm(leaver)} left the minigame.` : 'Minigame left: no prize.');
}
function finishMinigameUI(note) {
  const state = ui.mg;
  if (!state || state.scores.w == null || state.scores.b == null || state.closing) return;
  state.closing = true;
  const s = state.scores, winner = s.w === s.b ? null : s.w > s.b ? W : B;
  const prize = winner ? `${nm(winner)} wins ${PRIZE_NAME[G.minigame ? G.minigame.id : 'snake']}!` : "It's a tie: no prize.";
  state.handle.result(note ? `${note} ${prize}` : prize);
  sound(winner ? 'end' : 'move');
  setTimeout(() => {
    if (ui.mg !== state) return;
    state.handle.stop();
    ui.mg = null;
    if (G !== state.game || !G.minigame) return render();
    const before = G.board.slice();
    try { E.finishMinigame(G, state.scores); } catch (e) { ui.flash = e.message; }
    const d = boardDiff(before, G.board);
    stageFx({ kind: 'prize' }, d.slides, d.born);
    afterAction();
  }, 1800);
}
function cancelMini() {
  if (ui.mg) { if (ui.mg.handle) ui.mg.handle.stop(); ui.mg = null; }
}

function predictCard() {
  const g = ui.predict.guess;
  return `<div class="card alert"><h3>${I.prophecy} Predict their reply</h3>
    <p>Your move is shown on the board. Click one of your opponent's pieces, then the square you think it will move to. If they play exactly that, you get a double move on your next turn.</p>
    ${g ? `<p>Your prophecy: <b>${E.sqName(g.from)} → ${E.sqName(g.to)}</b></p>` : ''}
    <div class="btn-row"><button class="btn primary" data-act="predict-ok" ${g ? '' : 'disabled'}>Lock in prophecy</button>
    <button class="btn" data-act="predict-cancel">Cancel</button></div></div>`;
}

function choiceCard() {
  const label = (x) => (x.act === 'net' ? 'Throw a net (it can\'t move for 3 turns)' : x.act === 'throw' ? 'Throw it one square back'
    : x.shoot ? (G.board[x.from] && G.board[x.from].kind === 'galleon' ? 'Fire a broadside without moving' : null) ||  (x.capture && G.board[x.from] && G.board[x.from].kind === 'greekfire' ? 'Burn it without moving' : 'Fire without moving')
    : x.capSq != null ? 'Charge through and capture' : x.capture ? 'Move there and capture' : 'Sail past to that square');
  return `<div class="card alert"><h3>${I.helmet} Which move?</h3><p>This piece can reach that square in more than one way.</p>
    <div class="choice-list">${ui.choice.map((x, k) => `<button class="btn ${k ? '' : 'primary'}" data-act="choose-move" data-k="${k}">${label(x)}</button>`).join('')}
    <button class="btn ghost" data-act="choose-cancel">Cancel</button></div></div>`;
}
function pickMoveTo(i) {
  const opts = ui.moves.filter((x) => x.to === i);
  if (opts.length > 1) { ui.choice = opts; return render(); }
  return doMove(opts[0]);
}
// ---------------------------------------------------------------- Fly Coach: the fly moves, you shout orders
const COACH_MS = 5000, COACH_THINK = 1100; // it moves 5 s after its turn starts: the bar, then a moment to show it thinking
const COACH_BAR = COACH_MS - COACH_THINK;
let coachTimer = null;
const coachReady = () => isCoach() && ui.phase === 'play' && !G.result && G.turn === ui.viewer && !!ui.coachT && !ui.coachT.thinking && ui.coachT.g === G;
function coachCard() {
  const c = ui.viewer, t = ui.coachT, fly = esc(Fly.NAME), mine = G.turn === c && !G.result;
  const left = t && t.at ? Math.max(0, t.at - performance.now()) : 0, next = ui.coachNext;
  const nextName = next == null ? '' : typeof next === 'object' ? next.name : (Fly.ORDERS.find((o) => o.id === next) || {}).name;
  const status = !mine ? `<h3><span class="spinner"></span>${nm(other(c))} is thinking…</h3><p>${next != null ? `Order ready for ${fly}'s next move: <b>${esc(nextName)}</b>` : `Pick an order now and ${fly} follows it on its next move.`}</p>`
    : t && t.thinking ? `<h3><span class="spinner"></span>${fly} is thinking…</h3><p>Watch its brain light up below.</p>`
    : `<h3>${I.fly} ${fly}'s move</h3><div class="coach-timer"><i style="animation-duration:${COACH_BAR}ms;animation-delay:-${Math.round(COACH_BAR - left)}ms"></i></div><p>It moves by itself when the bar runs out. Shout an order, or tap one of your pieces to make it move that one.</p>`;
  return `<div class="card coach-card">${status}
    <div class="coach-orders">${Fly.ORDERS.map((o) => `<button class="btn small ${next === o.id ? 'on' : ''}" data-act="coach-order" data-order="${o.id}">${esc(o.name)}</button>`).join('')}</div>
    ${mine && t && !t.thinking ? '<button class="btn primary" data-act="coach-go">Let it decide now</button>' : ''}
    ${G.check === c ? '<p><b class="check-txt">Check!</b> It has to get its king to safety.</p>' : ''}
    ${ui.flash ? `<div class="flash">${ui.flash}</div>` : ''}</div>`;
}
/** Your fly's turn: give the coach a few seconds, then it decides (sooner if an order is waiting). */
function coachTurn() {
  if (!isCoach() || ui.phase !== 'play' || G.result || G.turn !== ui.viewer) return;
  if (ui.coachT && ui.coachT.g === G && ui.coachT.hist === G.history.length) return;
  clearTimeout(coachTimer);
  const queued = ui.coachNext; ui.coachNext = null;
  ui.coachT = { g: G, hist: G.history.length, at: performance.now() + COACH_BAR };
  coachTimer = setTimeout(() => coachGo(queued), queued != null ? 600 : COACH_BAR);
}
function coachGo(order) {
  clearTimeout(coachTimer);
  if (!isCoach() || ui.phase !== 'play' || G.result || G.turn !== ui.viewer || (ui.coachT && ui.coachT.thinking && ui.coachT.g === G)) return;
  if (ui.spinning || ui.mg || (ui.online && ui.net && ui.net.status !== 'connected')) { coachTimer = setTimeout(() => coachGo(order), 1000); return; }
  const game = G, hist = G.history.length;
  ui.coachT = { g: G, hist, thinking: true };
  let action = null;
  try { action = Fly.chooseAction(G, { plan: ui.plan, order }); } catch (e) { console.error(e); }
  if (!action || action.type !== 'move') action = Bot.chooseAction(G);
  render();
  coachTimer = setTimeout(() => {
    if (G !== game || G.history.length !== hist || G.turn !== ui.viewer || G.result || ui.phase !== 'play' || !action) return;
    doMove({ ...action.move });
  }, COACH_THINK);
}

function playCard() {
  if (ui.choice) return ''; // it's at the top of the panel
  if (ui.predict) return predictCard();
  if (ui.mg) return `<div class="card"><h3><span class="spinner"></span>Minigame!</h3><p>The clocks are paused until it ends.</p></div>`;
  if (ui.spinning) return `<div class="card"><h3><span class="spinner"></span>Spinning the wheel…</h3><p>The clock is paused until it lands.</p></div>`;
  const c = G.turn;
  if (G.turn !== ui.viewer) {
    const msg = ui.bot ? `${nm(c)} is thinking…` : ui.online ? `Waiting for ${nm(c)} to move…` : `Pass the device to ${nm(c)}.`;
    return `<div class="card"><h3>${ui.online || ui.bot ? '<span class="spinner"></span>' : ''}${msg}</h3>
      ${ui.online || ui.bot ? (ui.premoves.length
        ? `<p>${ui.premoves.length} premove${ui.premoves.length === 1 ? '' : 's'} queued.</p><button class="btn small" data-act="premove-clear">Cancel premoves</button>`
        : '<p>Move a piece now to premove it. Right-click to cancel.</p>') : ''}
      ${ui.flash ? `<div class="flash">${ui.flash}</div>` : ''}</div>`;
  }
  let hint = G.check === c ? '<b class="check-txt">Check!</b> You must get your king out of check.' : 'Click or drag a piece to move. Checkmate the king to win.';
  if (G.bonusNow === c) hint = `${I.prophecy} <b>Bonus move!</b> Your prophecy came true. Make your second move.`;
  else if (G.bonusPending === c) hint = `${I.prophecy} <b>Your prophecy came true!</b> You get two moves this turn, unless your first move gives check.${G.check === c ? ' <b class="check-txt">You are in check.</b>' : ''}`;
  if (G.twists.gambler && G.lastSpin && !G.lastSpin.won && G.lastSpin.color === c && G.check === c) {
    hint = `${I.wheel} <b class="check-txt">You lost the spin and your king is exposed.</b> Move again to get out of check.`;
  }
  let actions = '';
  if ((ui.tool === 'power' || ui.tool === 'freepush') && ui.power) {
    const id = ui.tool === 'freepush' ? 'freepush' : E.powerAt(G, c, ui.power.slot).id;
    const steps = POWER_HINT[id], step = steps[Math.min(ui.power.picks.length, steps.length - 1)];
    hint = id === 'freepush' ? `${I.pw_tug} <b>Free push.</b> ${step}` : `${I['pw_' + id]} <b>${E.POWERS[id].name}:</b> ${E.POWERS[id].desc}<br>${step}`;
    actions = '<button class="btn" data-act="cancel">Cancel</button>';
  } else if (ui.tool === 'buy') {
    hint = `${I.shop} Click a highlighted square to place your ${PIECE_NAME[ui.buyType]}.`;
    actions = '<button class="btn" data-act="cancel">Cancel</button>';
  } else if (ui.tool === 'prophecy') {
    hint = `${I.prophecy} Make your move as normal. Then you'll predict your opponent's reply.`;
    actions = '<button class="btn" data-act="cancel">Cancel</button>';
  } else if (ui.tool === 'traitor') {
    hint = 'Your traitor is the highlighted enemy piece. Make one move with it.';
    actions = '<button class="btn" data-act="cancel">Cancel</button>';
  } else if (ui.tool === 'swap') {
    hint = ui.swapFirst == null ? 'Click the first of your pieces to swap (not the king).' : 'Now click the second piece.';
    actions = '<button class="btn" data-act="cancel">Cancel</button>';
  } else {
    const btns = [];
    if (traitorReady(c)) btns.push(`<button class="btn" data-act="traitor">${I.traitor} Use Traitor</button>`);
    if (E.canSwap(G, c)) btns.push(`<button class="btn" data-act="swap">${I.swap} Secret Swap</button>`);
    if (E.prophecyReady(G, c) && G.bonusPending !== c && G.bonusNow !== c) btns.push(`<button class="btn" data-act="prophecy">${I.prophecy} Use Prophecy</button>`);
    if (btns.length) actions = `<div class="btn-row">${btns.join('')}</div>`;
  }
  return `<div class="card"><h3><span class="dotlive"></span>${ui.online || ui.bot ? 'Your move' : `${nm(c)} to move`}</h3><p>${hint}</p>${actions}
    ${ui.flash ? `<div class="flash">${ui.flash}</div>` : ''}</div>`;
}

function resultText() {
  const r = G.result;
  return r.winner ? `${nm(r.winner)} ${r.reason}.` : `Draw by ${r.reason}.`;
}

function overCard() {
  const r = G.result;
  const reveal = [W, B].map((c) => {
    const items = secretItems(c);
    return items ? `<div class="section-label">${nm(c)}'s secrets</div><ul class="secret-list">${items}</ul>` : '';
  }).join('');
  return `<div class="card"><h3>${r.winner ? `${I.trophy} ${nm(r.winner)} won` : '½ Draw'}</h3><p>${resultText()}</p>
    ${autoHTML(false)}
    <div class="btn-row"><button class="btn primary" data-act="rematch">${ui.shuffle ? 'Next game' : 'Rematch'}</button><button class="btn" data-act="new">New Game</button></div>
    ${ui.frames && ui.frames.length > 1 ? `<button class="btn review-btn" data-act="review">${I.flip} Review game</button>` : ''}
    ${ui.online && Acc.me() && ui.uids && ui.uids[other(ui.viewer)] ? `<div class="opp-actions"><button class="linkish" data-act="report-opp">Report ${nm(other(ui.viewer))}</button> · <button class="linkish" data-act="block-opp">Block</button></div>` : ''}
    ${ui.rated ? `<div class="rated ${ui.rated.cls || ''}">${ui.rated.html || esc(ui.rated.text)}</div>` : ''}
    ${ui.flash ? `<div class="flash">${ui.flash}</div>` : ''}
    ${reveal}</div>`;
}

function connectionCard() {
  if (!ui.online || !ui.net || ui.net.status === 'connected') return '';
  if (ui.net.status === 'reconnecting') {
    return `<div class="card alert"><h3><span class="spinner"></span>Reconnecting…</h3><p>The connection to ${nm(other(ui.viewer))} dropped. The game and clocks are paused while it reconnects (up to 2 minutes).</p>
      <button class="btn" data-act="leave-online">Leave game</button></div>`;
  }
  return `<div class="card alert"><h3>${I.warn} Connection lost</h3><p>${nm(other(ui.viewer))} disconnected. You can start a new game.</p>
    <button class="btn" data-act="new">New Game</button></div>`;
}

function moveText(e) {
  return iconize(esc(e.text).replace(/^(\[traitor\] )?([KQRBN])/, (_, tr, l) => `${tr || ''}${pieceSVG(l, 'w').replace('class="piece-svg"', 'class="piece-svg fig"')}`));
}
/** The engine writes [traitor], [boom] etc. in the move history; show them as icons. */
const iconize = (text) => text.replace(/\[(traitor|boom|swap|prophecy|wheel|coin|snake|tug|asteroids|typing|hole|rewind|banana|portals|quake|piston|magnet|tornado|bowling|blower|wall)\]/g, (_, k) => I[k] || I['pw_' + k]);

function movesHTML() {
  const h = G.history;
  if (!h.length) return '<div class="moves"><div class="moves-title">Moves</div><div class="empty">No moves yet.</div></div>';
  const rated = {};
  if (ui.review && ui.analysis) for (const [k, x] of Object.entries(ui.analysis.byFrame)) rated[x.hIdx] = { ...x, k: +k };
  const cell = (e, idx) => (e
    ? `<span class="m ${idx === h.length - 1 ? 'last' : ''} ${e.caught ? 'caught' : ''}" ${rated[idx] ? `data-frame="${rated[idx].k}"` : ''}>${rated[idx] ? clsBadge(rated[idx].cls) : ''}<span class="t">${moveText(e)}</span>${e.note ? `<span class="note">${iconize(esc(e.note))}</span>` : ''}</span>`
    : '<span></span>');
  const pairs = [];
  h.forEach((e, i) => {
    let row = pairs[pairs.length - 1];
    if (!row || e.color === W || row.b) { row = { w: null, b: null }; pairs.push(row); }
    row[e.color] = i;
  });
  const rows = pairs.map((r, n) => `<div class="move-row"><span class="n">${n + 1}.</span>${r.w == null ? '<span class="m">…</span>' : cell(h[r.w], r.w)}${r.b == null ? '<span></span>' : cell(h[r.b], r.b)}</div>`).join('');
  return `<div class="moves"><div class="moves-title">Moves</div>${rows}</div>`;
}

let flyScroll = 0;
// The panel keeps its place when it's redrawn. It starts at the top, and goes back there when something needs an answer.
const place = { key: '', asking: false, back: null };
const panelKey = () => `${ui.gameNo || 0}|${ui.phase}|${ui.phase === 'secret' ? currentStep() : ''}|${!!ui.review}`;
function panelPlace() {
  const pb = $('panel-body'), list = panel.querySelector('.army-list');
  return pb ? { top: pb.scrollTop, end: pb.scrollTop > 0 && pb.scrollTop + pb.clientHeight >= pb.scrollHeight - 4, list: list ? list.scrollTop : 0 } : null;
}
function restorePlace(pb, was) {
  const key = panelKey(), asking = ui.phase === 'play' && !!(ui.choice || ui.drawOffered || connectionCard());
  if (key !== place.key) { was = null; place.back = null; } else if (asking && !place.asking) { place.back = was; was = null; } else if (!asking && place.asking) { was = place.back; place.back = null; }
  place.key = key; place.asking = asking;
  if (!was) return;
  pb.scrollTop = was.end ? pb.scrollHeight : was.top; // someone reading the newest moves at the bottom stays there
  const list = panel.querySelector('.army-list'); if (list) list.scrollTop = was.list;
}
function renderPanel() {
  const was = panelPlace();
  const mode = nowMode();
  let chips = `${ui.shuffle && ui.phase !== 'menu' ? `<span class="chip">${I.shuffle} Shuffle</span>` : ''}<span class="chip">${mode.icon} ${mode.name}</span>`;
  if (ui.online && ui.net) {
    const ok = ui.net.status === 'connected';
    chips += `<span class="chip ${ok ? 'live' : 'down'}">${ok ? '● Online' : '● Disconnected'} · ${ui.net.quick ? 'random opponent' : 'code ' + esc(ui.net.code)}</span>`;
  } else if (ui.bot && ui.phase !== 'menu') {
    chips += `<span class="chip">${BOTS[ui.bot.id].icon} vs ${esc(ui.names[ui.bot.color])}</span>`;
  } else if (ui.phase !== 'menu') {
    chips += '<span class="chip">Pass &amp; play</span>';
  }
  let body = '';
  if (ui.phase === 'menu') {
    body = `<div class="card"><h3>Chess, with secrets</h3><p>Pick a game mode, then play a friend on this device or online.</p>
      <button class="btn primary big" data-act="new">Play</button></div>`;
  } else if (ui.phase === 'secret') {
    const items = secretItems(ui.viewer);
    body = connectionCard() + setupCard() + (items ? `<div class="card"><h3>${I.lock} Your secrets</h3><ul class="secret-list">${items}</ul></div>` : '');
  } else if (ui.phase === 'play' && isCoach()) {
    const items = secretItems(ui.viewer);
    body = connectionCard() + drawOfferCard() + coachCard() + '<div class="card fly-card" id="fly-slot"></div>' + (items ? `<div class="card"><h3>${I.lock} Your secrets</h3><ul class="secret-list">${items}</ul></div>` : '');
  } else if (ui.phase === 'play') {
    const showSecrets = ui.online || ui.bot || G.turn === ui.viewer;
    const items = showSecrets ? secretItems(ui.viewer) : '';
    body = connectionCard() + drawOfferCard() + (ui.choice ? choiceCard() : '') + powersCard() + armyUnitsCard() + playCard() // anything to answer comes first
       + shopCard() + (items ? `<div class="card"><h3>${I.lock} Your secrets</h3><ul class="secret-list">${items}</ul></div>` : '');
  } else {
    body = connectionCard() + (ui.review ? reviewCard() : overCard());
  }
  const flyHere = ((ui.bot && ui.bot.id === 'fly') || isCoach()) && (ui.phase === 'play' || ui.phase === 'over') && !ui.review;
  if (flyHere && !body.includes('id="fly-slot"')) body = `<div class="card fly-card" id="fly-slot"></div>${body}`;
  if (ui.phase !== 'menu') body += movesHTML();
  const playing = ui.phase === 'play' && !G.result && (ui.online ? ui.net && ui.net.status === 'connected' : G.turn === ui.viewer);
  panel.innerHTML = `
    <div class="tabs">
      <button class="tab active" data-act="noop"><span class="ti">${pieceSVG('P', 'w')}</span>Play</button>
      <button class="tab" data-act="new"><span class="ti">${I.plus}</span>New Game</button>
      <button class="tab" data-act="rules"><span class="ti">${I.book}</span>Rules</button>
    </div>
    <div class="twist-row">${ui.phase === 'menu' ? '<span class="chip">Choose a mode in New Game</span>' : chips}</div>
    <div class="panel-body" id="panel-body">${body}</div>
    <div class="panel-foot">
      <button class="icon-btn" data-act="resign" ${playing ? '' : 'disabled'} title="Resign"><span class="ib">${I.flag}</span>Resign</button>
      <button class="icon-btn" data-act="draw" ${playing ? '' : 'disabled'} title="Offer a draw"><span class="ib">½</span>Draw</button>
      <button class="icon-btn" data-act="flip" title="Flip board"><span class="ib">${I.flip}</span>Flip</button>
    </div>`;
  const pb = $('panel-body');
  if (flyHere) { if (!$('fly-home')) FlyUI.mount($('fly-slot'), 'move'); pb.scrollTop = flyScroll; pb.addEventListener('scroll', () => { flyScroll = pb.scrollTop; }); } // keep your place while teaching
  else restorePlace(pb, was);
}

function renderBoardModal() {
  if (ui.phase !== 'over' || !ui.showResult) { boardModal.classList.add('hidden'); return; }
  const r = G.result;
  let title = r.winner ? `${nm(r.winner)} Won` : 'Draw';
  if (ui.online && r.winner) title = r.winner === ui.viewer ? 'You Won!' : `${nm(r.winner)} Won`;
  boardModal.innerHTML = `<div class="go-card" role="dialog" aria-label="Game over">
      <div class="go-head ${r.winner && (!ui.online || r.winner === ui.viewer) ? '' : 'draw'}">
        <button class="btn ghost small x" data-bm="close" aria-label="Close">✕</button>
        <h2>${title}</h2><p>${r.winner ? esc(r.reason.replace(/^won /, '')) : 'by ' + esc(r.reason)}</p>
      </div>
      <div class="go-players">
        <div class="go-player ${r.winner === W ? 'won' : ''}">${avatar(W)}<span>${nm(W)}</span></div>
        <span class="go-vs">vs</span>
        <div class="go-player ${r.winner === B ? 'won' : ''}">${avatar(B)}<span>${nm(B)}</span></div>
      </div>
      ${autoHTML(true)}
      <div class="go-actions">
        <button class="btn primary big" data-bm="rematch">${ui.shuffle ? 'Next game' : 'Rematch'}</button>
        <button class="btn" data-bm="new">New Game</button>
      </div></div>`;
  boardModal.classList.remove('hidden');
}

$('promo').addEventListener('click', (e) => {
  const b = e.target.closest('[data-promo]');
  if (!b || !ui.promo) return;
  const m = ui.promo;
  ui.promo = null;
  if (b.dataset.promo === 'x') { if (m.pre) { ui.selected = null; ui.moves = []; ui.preSel = false; } return render(); }
  if (m.pre) return queuePremove({ from: m.from, to: m.to, castle: m.castle, promo: b.dataset.promo });
  doMove({ ...m, promo: b.dataset.promo });
});

boardModal.addEventListener('click', (e) => {
  const b = e.target.closest('[data-bm]');
  if (!b && e.target !== boardModal) return;
  const a = b ? b.dataset.bm : 'close';
  if (a === 'auto-stop') return stopAuto();
  if (a === 'auto-now') return autoGo();
  ui.showResult = false;
  if (a === 'rematch') return rematch();
  if (a === 'new') { render(); return openNewGame(); }
  render();
});

// ---------------------------------------------------------------- flow
function traitorReady(c) {
  const tr = G.traitor[c];
  return G.twists.traitor && tr && !tr.used && !!E.findById(G, tr.id);
}

const setupSteps = () => [...['hiddenQueen', 'traitor', 'objective', 'mines', 'shifter'].filter((k) => G.twists[k]), ...(G.twists.history ? ['army', 'heart'] : []), ...(G.twists.coach ? ['plan'] : [])];

function handoff(color, purpose = 'turn') {
  ui.selected = null; ui.moves = []; ui.tool = null; ui.swapFirst = null;
  stopClock();
  const go = () => {
    ui.viewer = color;
    overlay.classList.add('hidden');
    if (ui.phase === 'play') startClock(color);
    render();
  };
  if (!ui.privacy) return go();
  let msg = 'Your move. Make sure your opponent isn\'t looking.';
  if (purpose === 'setup') msg = 'Time for your secret setup. Make sure your opponent isn\'t looking.';
  else if (ui.phase === 'play' && G.ply === 0) msg = 'Setup is done. The game begins. White moves first.';
  else if (G.check === color) msg = 'You\'re in check! Make sure your opponent isn\'t looking.';
  overlay.innerHTML = `<div class="pass-card">
      <div class="big-piece">${pieceSVG('K', color)}</div>
      <h2>Pass to ${nm(color)}</h2><p>${msg}</p>
      <button class="btn primary big" id="pass-go">I'm ${nm(color)}</button></div>`;
  overlay.classList.remove('hidden');
  $('pass-go').onclick = go;
}

function runSetup() {
  while (ui.setupQueue.length && !ui.setupQueue[0].steps.length) ui.setupQueue.shift();
  if (!ui.setupQueue.length) {
    ui.phase = 'play';
    if (ui.bot) { startClock(G.turn); coachTurn(); render(); return botTurn(); }
    render();
    return handoff(G.turn);
  }
  const cur = ui.setupQueue[0];
  ui.phase = 'secret';
  if (!cur.started) { cur.started = true; return handoff(cur.color, 'setup'); }
  render();
}

function startLocalGame(mode) {
  mode = resolveMode(mode, 'local');
  if (mode === 'coach') return startBotGame(mode, 'v1');
  showGame();
  netTeardown();
  cancelSpin();
  resetTransient();
  ui.bot = null;
  ui.gameMode = mode;
  store.set('mode', ui.shuffle ? 'shuffle' : mode);
  G = E.newGame({ [mode]: true });
  ui.names = { ...ui.localNames };
  ui.clock = { w: 0, b: 0, running: null, since: 0 };
  Object.assign(ui, { selected: null, moves: [], tool: null, swapFirst: null, fresh: null, flash: '', flipped: false, showResult: false, drawOffered: false, premoves: [], preSel: false });
  const steps = setupSteps();
  ui.setupQueue = steps.length ? [W, B].map((c) => ({ color: c, steps: [...steps], started: false })) : [];
  closeModal();
  runSetup();
}

// ---------------------------------------------------------------- bot games
function startBotGame(mode, id = 'v1') {
  showGame();
  netTeardown();
  cancelSpin();
  const plain = mode === 'plain'; // chess without a twist: what the Fly learns on
  if (plain) ui.shuffle = false; else mode = resolveMode(mode, id === 'fly' ? 'fly' : 'bot');
  if (!plain) { ui.gameMode = mode; store.set('mode', ui.shuffle ? 'shuffle' : mode); }
  G = E.newGame(plain ? {} : { [mode]: true });
  if (!BOTS[id] || (mode === 'coach' && id === 'fly')) id = 'v1'; // your fly can't coach against itself
  const botColor = Math.random() < 0.5 ? W : B; // you get White or Black at random
  ui.bot = { color: botColor, id };
  ui.viewer = other(botColor);
  ui.names = { [ui.viewer]: ui.myName || ui.localNames.w || 'You', [botColor]: BOTS[id].name };
  resetTransient();
  ui.plain = plain;
  if (mode === 'coach') { ui.names[ui.viewer] = Fly.NAME; ui.coachOf = { [ui.viewer]: 'you' }; Fly.newGame(); }
  ui.clock = { w: 0, b: 0, running: null, since: 0 };
  Object.assign(ui, { selected: null, moves: [], tool: null, swapFirst: null, fresh: null, flash: '', flipped: false, showResult: false, drawOffered: false, premoves: [], preSel: false });
  BOTS[id].engine.setup(G, ui.bot.color);
  if (id === 'fly') Fly.newGame();
  const steps = setupSteps();
  ui.setupQueue = steps.length ? [{ color: ui.viewer, steps: [...steps], started: true }] : [];
  closeModal();
  overlay.classList.add('hidden');
  runSetup();
}

let botTimer = null;
// Jules (and Bot 2, a limited Jules) searches in a background worker so you can premove while it thinks.
let julesWorker = null, julesBroken = false, julesAsk = 0;
function julesThink(game, ms, limit) {
  return new Promise((resolve) => {
    const onMain = () => { let a = null; try { a = Jules.chooseAction(game, { ms, limit }); } catch { /* fall through */ } resolve(a); };
    if (julesBroken) return setTimeout(onMain, 30);
    try { julesWorker = julesWorker || new Worker('js/jules-worker.js'); } catch { julesBroken = true; return setTimeout(onMain, 30); }
    const id = ++julesAsk, w = julesWorker;
    let done = false;
    const finish = (fn) => { if (done) return; done = true; clearTimeout(guard); w.removeEventListener('message', onMsg); w.removeEventListener('error', onErr); fn(); };
    const onMsg = (e) => { if (e.data.id === id) finish(() => resolve(e.data.action)); };
    const onErr = () => finish(() => { julesBroken = true; julesWorker = null; onMain(); }); // e.g. opened straight from a file
    const guard = setTimeout(onErr, ms + 4000);
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ id, game: structuredClone(game), ms, limit });
  });
}

function botPlay(game, action) {
  if (G !== game || !ui.bot || ui.phase !== 'play' || G.result || G.turn !== ui.bot.color) return;
  action = action || Bot.chooseAction(G);
  if (!action) return;
  if (action.type === 'power') {
    let fx;
    try { fx = runPower(action.slot, action.args); } catch { return; }
    return afterPower(fx);
  }
  const move = action.type === 'move' && G.twists.gambler ? { ...action.move, roll: Math.random() } : action.move;
  const go = () => {
    const before = capturesNow();
    try {
      if (action.type === 'swap') { E.doSwap(G, action.a, action.b); sound('reveal'); ui.anim = null; }
      else if (action.type === 'buy') { E.buyPiece(G, action.piece, action.sq); sound('reveal'); ui.anim = null; }
      else {
        const armyFx = armyFxFor(move);
        E.makeMove(G, move);
        sound(G.lastExplosion != null ? 'boom' : G.check ? 'check' : capturesNow() > before ? 'capture' : 'move');
        ui.anim = slidesFor(move);
        moveFx(move, false);
        launchArmyFx(armyFx);
      }
    } catch { return; }
    ui.fresh = action.type === 'buy' ? action.sq : null;
    afterAction();
  };
  const spin = action.type === 'move' && G.twists.gambler ? E.previewSpin(G, move) : null;
  return spin && spin.odds < 1 ? showSpin(spin, go) : go();
}

function botTurn() {
  clearTimeout(botTimer);
  if (!ui.bot || ui.phase !== 'play' || G.result || G.turn !== ui.bot.color) return;
  const game = G;
  while (G.twists.powers && G.extraPicks[ui.bot.color] > 0) { // Typing Test prize: Jules goes for the Snake, Bot 2 does half the time, Bot v1 picks anything
    const ids = Object.keys(E.POWERS).filter((id) => id !== 'typing');
    E.claimExtra(G, ui.bot.color, ui.bot.id === 'jules' || (ui.bot.id === 'v2' && Math.random() < 0.5) ? 'snake' : ids[Math.floor(Math.random() * ids.length)]);
  }
  if (G.twists.powers && E.freePushOptions(G, ui.bot.color).length) { // the Tug of War prize comes first
    const opts = E.freePushOptions(G, ui.bot.color);
    const o = BOTS[ui.bot.id].engine.pickPush ? BOTS[ui.bot.id].engine.pickPush(G) : opts[Math.floor(Math.random() * opts.length)].args;
    try { E.freePush(G, o.from, o.to); stageFx({ kind: 'piston', args: o }, [{ from: o.from, to: o.to }], []); sound('move'); render(); } catch { /* skip the push */ }
  }
  if (ui.bot.id === 'jules') {
    botTimer = setTimeout(() => {
      if (G !== game || !ui.bot || G.turn !== ui.bot.color) return;
      const thinkMs = Math.max(300, Math.min(2500, timeLeft(ui.bot.color) / 25));
      julesThink(G, thinkMs).then((action) => botPlay(game, action));
    }, 80 + fxWait());
  } else if (ui.bot.id === 'v2') {
    botTimer = setTimeout(() => {
      if (G !== game || !ui.bot || G.turn !== ui.bot.color) return;
      julesThink(G, 900, Bot2.LIMIT).then((action) => botPlay(game, action));
    }, 400 + Math.random() * 600 + fxWait());
  } else if (ui.bot.id === 'fly') { // you can see it think first, then it moves
    botTimer = setTimeout(() => {
      if (G !== game || !ui.bot || G.turn !== ui.bot.color || G.result) return;
      const action = Fly.chooseAction(game);
      botTimer = setTimeout(() => botPlay(game, action), 1250);
    }, 250 + fxWait());
  } else {
    botTimer = setTimeout(() => botPlay(game, Bot.chooseAction(game)), 450 + Math.random() * 800 + fxWait());
  }
}

function rematch() {
  const next = ui.shuffle ? 'shuffle' : null;
  if (ui.bot) return startBotGame(next || nowMode().key, ui.bot.id);
  if (!ui.online) return startLocalGame(next || ui.gameMode);
  if (!ui.net || ui.net.status !== 'connected') { ui.flash = 'Your opponent is no longer connected.'; return render(); }
  if (ui.net.role === 'host') return startOnlineGame(next || ui.gameMode);
  sendAct({ kind: 'rematch' });
  ui.flash = 'Rematch requested…';
  render();
}

function afterAction() {
  if (!isCoach()) achievementCheck(false);
  // A piece picked up during the opponent's turn stays picked up when your turn starts.
  const held = ui.preSel && !ui.premoves.length && G.turn === ui.viewer && !G.result ? ui.selected : null;
  ui.selected = null; ui.moves = []; ui.tool = null; ui.swapFirst = null; ui.preSel = false;
  if (G.result) return gameOver();
  if (held != null && G.board[held] && G.board[held].owner === ui.viewer) { ui.selected = held; ui.moves = E.legalMoves(G, held); }
  coachTurn();
  if (ui.bot) { startClock(G.turn); render(); runPremove(); return botTurn(); }
  if (ui.online || G.turn === ui.viewer) { startClock(G.turn); render(); return runPremove(); } // online, or a bonus move
  stopClock();
  render();
  const game = G;
  handoffTimer = setTimeout(() => { if (G === game && ui.phase === 'play' && !ui.bot && !ui.online) handoff(G.turn); }, (ui.privacy ? 650 : 250) + fxWait());
}
let handoffTimer = null;
/** Clear everything a previous game might have left running, so a new game always starts playable. */
function resetTransient() {
  ui.gameNo = (ui.gameNo || 0) + 1;
  clearTimeout(handoffTimer); clearTimeout(botTimer); clearTimeout(preTimer); clearTimeout(coachTimer); clearTimeout(autoTimer); ui.auto = null;
  ui.plain = false; ui.badArmy = false; ui.coachT = null; ui.coachNext = null; ui.oppPlan = null; ui.oppFly = null; ui.coachOf = null;
  ui.predict = null; ui.promo = null; ui.power = null; ui.buyType = null; ui.fx = null; ui.anim = null; ui.flight = null;
  ui.arrows = []; ui.marks = []; arrowDrag = null; clearTimeout(pressTimer);
  ui.frames = []; ui.review = null; ui.analysis = null; ui.armyIntro = false; ui.choice = null;
  ui.achDeficit = 0;
  drag = null;
  const fxl = $('fx'); if (fxl) fxl.innerHTML = '';
}

const AUTO_MS = 8000;
let autoTimer = null;
/** Shuffle: pick the next mode now, show it, and start it by itself unless you're busy (reviewing, in a menu, gone home). */
function scheduleNext() {
  clearTimeout(autoTimer); ui.auto = null;
  if (!ui.shuffle || (ui.online && !(ui.net && ui.net.role === 'host'))) return; // online, the host starts the next game
  ui.nextMode = pickMode(ui.online ? 'online' : ui.bot ? (ui.bot.id === 'fly' ? 'fly' : 'bot') : 'local');
  ui.auto = { mode: ui.nextMode, at: performance.now() + AUTO_MS };
  sendAct({ kind: 'shuffleNext', mode: ui.nextMode });
  autoTimer = setTimeout(autoGo, AUTO_MS);
}
function autoGo() {
  clearTimeout(autoTimer);
  const busy = homeOn() || !modal.classList.contains('hidden') || ui.review || ui.phase !== 'over' || (ui.online && (!ui.net || ui.net.status !== 'connected'));
  ui.auto = null;
  if (busy) return render();
  ui.showResult = false;
  rematch();
}
function stopAuto() { clearTimeout(autoTimer); ui.auto = null; sendAct({ kind: 'shuffleNext', stop: true }); render(); }
const autoHTML = (bm) => {
  if (!ui.auto) return '';
  const left = Math.max(0, ui.auto.at - performance.now()), k = bm ? 'data-bm' : 'data-act';
  return `<div class="auto-next"><div>${I.shuffle} Next mode: <b>${esc(modeInfo(ui.auto.mode).name)}</b>. It starts by itself.</div>
    <div class="coach-timer"><i style="animation-duration:${AUTO_MS}ms;animation-delay:-${Math.round(AUTO_MS - left)}ms"></i></div>
    <div class="btn-row">${ui.auto.guest ? '' : `<button class="btn small primary" ${k}="auto-now">Start now</button>`}<button class="btn small" ${k}="auto-stop">Stop</button></div></div>`;
};

function gameOver() {
  stopClock();
  clearTimeout(coachTimer);
  ui.phase = 'over';
  ui.showResult = true;
  ui.drawOffered = false;
  cancelMini();
  clearTimeout(preTimer);
  ui.premoves = []; ui.preSel = false;
  ui.selected = null; ui.moves = []; ui.tool = null;
  overlay.classList.add('hidden');
  sound('end');
  render();
  reportResult();
  if (!isCoach()) achievementCheck(true);
  scheduleNext();
  if (ui.auto) render();
  forgetActive();
}

// ---------------------------------------------------------------- accounts: results and ratings
const outcomeFor = (c) => (!G.result.winner ? 'draw' : G.result.winner === c ? 'win' : 'loss');
/** Send the result to the account server: rated for online games between two signed-in players, stats for bot games. */
function reportResult() {
  ui.rated = null;
  const me = Acc.me();
  if (!G.result) return;
  if (isCoach()) { // your fly learns from the result; online, it also counts on the fly leaderboard
    Fly.result(outcomeFor(ui.viewer)); syncFly();
    if (!ui.online) return;
    sendAct({ kind: 'revealPlan', plan: ui.plan });
    return rateFly();
  }
  if (ui.bot && ui.bot.id === 'fly') return Fly.result(outcomeFor(ui.bot.color)); // its record lives with the fly, on this device
  if (ui.bot) { if (me) Acc.reportBot(ui.bot.id, ui.gameMode, outcomeFor(ui.viewer)); return; }
  if (!ui.online) return;
  if (!me) { ui.rated = { text: 'Sign in to play rated games.' }; return render(); }
  const opp = ui.uids && ui.uids[other(ui.viewer)];
  if (!opp || !G.gid) { ui.rated = { text: 'Unrated: your opponent isn’t signed in.' }; return render(); }
  const game = G, color = ui.viewer, before = ui.rate[color];
  ui.rated = { text: 'Rated game: saving the result…' };
  render();
  const show = (g) => {
    if (G !== game) return true;
    if (!g || g.pending) return false;
    if (g.result === 'disputed') ui.rated = { text: 'The two results didn’t match, so this game wasn’t rated.' };
    else {
      const d = color === W ? g.white_delta : g.black_delta, mode = ui.gameMode;
      const say = (now) => { ui.rated = { cls: d > 0 ? 'up' : d < 0 ? 'down' : '', html: `Rated: <b>${d >= 0 ? '+' : ''}${d}</b>${now != null ? `, your ${esc(modeInfo(mode).name)} rating is now <b>${now}</b>` : ''}.` }; ui.rate[color] = now; };
      if (before != null) say(before + d);
      else { say(null); Acc.ratingOf(Acc.me().id, mode).then((r) => { if (G === game && r != null) { say(r); render(); } }); } // the start-of-game rating hadn't loaded: ask the server
      if (ui.rate[other(color)] != null) ui.rate[other(color)] -= d;
    }
    render();
    return true;
  };
  let tries = 0;
  const poll = () => Acc.gameResult(game.gid).then((g) => {
    if (show(g) || ++tries > 12) { if (tries > 12 && G === game) { ui.rated = { text: 'Waiting for your opponent to confirm the result. It counts once they do.' }; render(); } return; }
    setTimeout(poll, 1500);
  }).catch(() => {});
  Acc.report(game.gid, ui.gameMode, color, outcomeFor(color), opp)
    .then((g) => { if (!show(g)) setTimeout(poll, 1500); })
    .catch((e) => { if (G === game) { ui.rated = { text: e.message }; render(); } });
}

/** Fly Coach online: both coaches report, then both flies' ratings change (+50 / -50, like player ratings). */
function rateFly() {
  if (!Acc.me()) { ui.rated = { text: `Sign in so ${Fly.NAME}'s games count on the fly leaderboard.` }; return render(); }
  const opp = ui.uids && ui.uids[other(ui.viewer)];
  if (!opp || !G.gid) { ui.rated = { text: 'Unrated: the other coach isn’t signed in.' }; return render(); }
  const game = G, color = ui.viewer;
  ui.rated = { text: 'Saving the result for the fly leaderboard…' };
  render();
  const show = (g) => {
    if (G !== game) return true;
    if (!g || g.pending) return false;
    if (g.result === 'disputed') ui.rated = { text: 'The two results didn’t match, so this game wasn’t rated.' };
    else {
      const d = color === W ? g.white_delta : g.black_delta, now = color === W ? g.white_rating : g.black_rating;
      ui.rated = { cls: d > 0 ? 'up' : d < 0 ? 'down' : '', html: `Fly rating: <b>${d >= 0 ? '+' : ''}${d}</b>${now != null ? `, ${esc(Fly.NAME)} is now <b>${now}</b>` : ''}.` };
      if (now != null) ui.rate[color] = now;
    }
    render();
    return true;
  };
  let tries = 0;
  const poll = () => Acc.flyGameResult(game.gid).then((g) => {
    if (show(g) || ++tries > 12) { if (tries > 12 && G === game) { ui.rated = { text: 'Waiting for the other coach to confirm the result. It counts once they do.' }; render(); } return; }
    setTimeout(poll, 1500);
  }).catch(() => {});
  Acc.reportFly(game.gid, color, outcomeFor(color), opp)
    .then((g) => { if (!show(g)) setTimeout(poll, 1500); })
    .catch((e) => { if (G === game) { ui.rated = { text: e.message }; render(); } });
}
// Your fly's name and outfit go on the leaderboard (only when you're signed in).
let syncTimer = null;
function syncFly() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { if (Acc.me()) Acc.saveFly(Fly.card()).catch(() => {}); }, 800); }
Fly.on((what) => { if (what === 'look' || what === 'name') syncFly(); });
function flyRows(rows) {
  return rows.length ? rows.map((r, i) => `<li><span class="rank">${i + 1}</span><img class="fly-mini" alt="" src="${FlyUI.portrait(r.look || {}, 46, 40)}"><span class="who">${esc(r.name)}<small>Coach: ${esc(r.coach || 'unknown')}</small></span><span class="muted">${r.wins}–${r.losses}${r.draws ? '–' + r.draws : ''}</span><b>${r.rating}</b></li>`).join('')
    : '<li class="muted">No flies on the board yet. Sign in and coach yours in a Fly Coach game to be first.</li>';
}
function loadFlyLeaders(el, limit) {
  if (!el) return;
  Acc.flyLeaderboard(limit).then((rows) => { if (el.isConnected) el.innerHTML = flyRows(rows); })
    .catch((e) => { if (el.isConnected) el.innerHTML = `<li class="muted">${esc(e.message)}</li>`; });
}

// ---------------------------------------------------------------- accounts: sidebar button and account window
function renderAccountBtn() {
  const me = Acc.me();
  $('account-ic').innerHTML = I.user;
  $('account-label').textContent = me ? `${me.display} · ${Acc.rating('all')}` : 'Sign in';
}
let accountTab = 'in';
function openAccount(note = '') {
  ui.lobbyOpen = false;
  const me = Acc.me();
  const head = `<div class="modal-head"><h2>${I.user} ${me ? esc(me.display) : 'Your account'}</h2><button class="btn ghost small" data-close>✕</button></div>`;
  if (!me) {
    modal.innerHTML = `<div class="modal" role="dialog" aria-label="Account">${head}<div class="modal-body">
      <div class="acct-tabs"><button class="tab ${accountTab === 'in' ? 'active' : ''}" data-acct-tab="in">Sign in</button><button class="tab ${accountTab === 'up' ? 'active' : ''}" data-acct-tab="up">Create account</button></div>
      <p class="lobby-help">${accountTab === 'up' ? 'Pick a username and password. No email needed. Your online games get rated, and your record against the bots is saved.' : 'Sign in to play rated games and keep your stats.'}</p>
      ${note ? `<div class="flash">${esc(note)}</div>` : ''}
      <form class="acct-form" id="acct-form" autocomplete="on">
        <input id="acct-name" maxlength="16" placeholder="Username" autocomplete="username" spellcheck="false" aria-label="Username" value="${esc(store.get('lastUser', ''))}">
        <input id="acct-pass" type="password" placeholder="Password" autocomplete="${accountTab === 'up' ? 'new-password' : 'current-password'}" aria-label="Password">
        <button class="btn primary big" type="submit" id="acct-go">${accountTab === 'up' ? 'Create account' : 'Sign in'}</button>
        <div class="flash err hidden" id="acct-err"></div>
      </form>
      ${accountTab === 'up' ? '<p class="lobby-help">Usernames are 3 to 16 letters, numbers or underscores. There’s no password reset, so pick one you’ll remember.</p>' : ''}
    </div></div>`;
    modal.classList.remove('hidden');
    modal.querySelectorAll('[data-acct-tab]').forEach((b) => b.addEventListener('click', () => { accountTab = b.dataset.acctTab; openAccount(); }));
    $('acct-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('acct-name').value.trim(), pass = $('acct-pass').value, err = $('acct-err'), go = $('acct-go');
      err.classList.add('hidden');
      go.disabled = true; go.textContent = accountTab === 'up' ? 'Creating…' : 'Signing in…';
      (accountTab === 'up' ? Acc.signUp(name, pass) : Acc.signIn(name, pass))
        .then(() => { store.set('lastUser', name); openAccount(); })
        .catch((x) => { err.textContent = x.message; err.classList.remove('hidden'); go.disabled = false; go.textContent = accountTab === 'up' ? 'Create account' : 'Sign in'; });
    });
    ($('acct-name').value ? $('acct-pass') : $('acct-name')).focus();
    return;
  }
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Account">${head}<div class="modal-body"><p class="lobby-wait"><span class="spinner"></span>Loading your stats…</p></div></div>`;
  modal.classList.remove('hidden');
  Acc.getProfile(me.username).then((p) => {
    if (!Acc.me() || modal.classList.contains('hidden') || !p) return;
    const rows = MODES.filter((m) => m.key !== 'coach' && m.key !== 'shuffle').map((m) => {
      const r = p.ratings.find((x) => x.mode === m.key);
      return `<tr><td>${m.icon} ${m.name}</td><td class="num">${r ? `<b>${r.rating}</b>` : '<span class="muted">1200</span>'}</td><td class="num">${r ? `${r.wins}–${r.losses}–${r.draws}` : '<span class="muted">no games</span>'}</td></tr>`;
    }).join('');
    const all = p.ratings.find((x) => x.mode === 'all');
    const bot = (id) => { const b = p.bots[id] || { win: 0, loss: 0, draw: 0 }; return `<tr><td>${BOTS[id].icon} ${esc(BOTS[id].name)}</td><td class="num">${b.win}–${b.loss}–${b.draw}</td></tr>`; };
    const recent = p.recent.length ? p.recent.map((g) => {
      const res = g.result === 'disputed' ? 'not rated' : g.result === 'draw' ? 'Draw' : g.result === g.color ? 'Win' : 'Loss';
      return `<tr><td>${res}</td><td>vs ${esc(g.opponent || 'deleted player')}</td><td>${esc(modeInfo(g.mode).name)}</td><td class="num ${g.delta > 0 ? 'up' : g.delta < 0 ? 'down' : ''}">${g.rated ? `${g.delta >= 0 ? '+' : ''}${g.delta}` : ''}</td></tr>`;
    }).join('') : '<tr><td class="muted">No rated games yet. Play online against someone who’s signed in.</td></tr>';
    modal.querySelector('.modal-body').innerHTML = `
      <div class="acct-summary"><div><div class="acct-big">${all ? all.rating : 1200}</div><div class="muted">Overall rating</div></div>
        <div><div class="acct-big">${all ? `${all.wins}–${all.losses}–${all.draws}` : '0–0–0'}</div><div class="muted">Rated record (W–L–D)</div></div></div>
      <div class="section-label">Ratings by mode</div><table class="acct-table">${rows}</table>
      <div class="section-label">Against the bots (W–L–D)</div><table class="acct-table">${bot('v1')}${bot('v2')}${bot('jules')}</table>
      <div class="section-label">Recent rated games</div><table class="acct-table">${recent}</table>
      ${reviewHistory()}
      <div class="btn-row"><button class="btn" data-acct="signout">Sign out</button></div>`;
    modal.querySelector('[data-acct="signout"]').addEventListener('click', () => { Acc.signOut().then(() => { accountTab = 'in'; openAccount(); }); });
  }).catch((e) => {
    if (modal.classList.contains('hidden')) return;
    modal.querySelector('.modal-body').innerHTML = `<div class="flash err">${esc(e.message)}</div><div class="btn-row"><button class="btn" data-acct="signout">Sign out</button></div>`;
    modal.querySelector('[data-acct="signout"]').addEventListener('click', () => { Acc.signOut().then(() => openAccount()); });
  });
}

function capturesNow() { return G.captured.w.length + G.captured.b.length; }

function doMove(m, dropped = false) {
  if (m.promo === true) { ui.promo = m; return render(); } // ask which piece first (the drop is undone, so animate after)
  ui.promo = null;
  if (ui.tool === 'prophecy' && !m.prophecy) {
    // Show the board after this move and let the player predict the reply before anything is sent.
    const preview = structuredClone(G);
    try { E.makeMove(preview, m); } catch (e) { ui.flash = e.message; return render(); }
    if (!preview.result && preview.turn !== G.turn) {
      ui.predict = { realG: G, move: m, guess: null };
      G = preview;
      ui.selected = null; ui.moves = []; ui.fresh = null;
      ui.anim = dropped ? null : slidesFor(m);
      return render();
    }
    ui.tool = null;
  }
  if (G.twists.gambler && m.roll == null) m = { ...m, roll: Math.random() };
  tick();
  const act = { kind: 'move', t: Math.round(ui.clock[ui.viewer]), move: { from: m.from, to: m.to, traitor: !!m.traitor, promo: typeof m.promo === 'string' ? m.promo : undefined, prophecy: m.prophecy || undefined, roll: m.roll, shoot: m.shoot || undefined, act: m.act || undefined, capSq: m.capSq != null ? m.capSq : undefined } };
  const spin = G.twists.gambler ? E.previewSpin(G, m) : null;
  if (spin && spin.odds < 1) { // both players watch the same wheel before the result is applied
    sendAct(act);
    return showSpin(spin, () => commitMove(m, false, null));
  }
  commitMove(m, dropped, act);
}

function commitMove(m, dropped, act) {
  const before = capturesNow();
  const revealedBefore = G.board.filter((p) => p && p.shown === p.type).length;
  const armyFx = armyFxFor(m);
  try { E.makeMove(G, m); } catch (e) { ui.flash = e.message; return render(); }
  if (act) sendAct(act);
  const revealed = G.board.filter((p) => p && p.shown === p.type).length > revealedBefore;
  sound(G.lastExplosion != null ? 'boom' : G.check ? 'check' : revealed ? 'reveal' : capturesNow() > before ? 'capture' : 'move');
  ui.fresh = dropped ? m.to : null;
  ui.anim = dropped ? null : slidesFor(m);
  moveFx(m, dropped);
  launchArmyFx(armyFx);
  ui.flash = '';
  afterAction();
}

// ---------------------------------------------------------------- Gambler's Gambit: wheel and shop
const SPIN_MS = 1500, SPIN_HOLD = 600;
let spinTimer = null;
const spinPct = (p) => `${Number((p * 100).toFixed(1))}%`;

function cancelSpin() {
  cancelMini();
  clearTimeout(spinTimer);
  ui.spinning = false;
  ui.netQueue = [];
  const el = $('spin');
  el.classList.add('hidden');
  el.innerHTML = '';
}

/** Spin the wheel, then run `done`. The roll was decided already, so both players see the same landing spot. */
function showSpin(spin, done) {
  const game = G, el = $('spin');
  const atk = spin.color, def = other(atk), deg = spin.odds * 360;
  const fill = { w: '#ebecd0', b: '#4b4847' };
  const label = (type, color, mid) => {
    const rad = (mid - 90) * Math.PI / 180;
    return `<span class="wheel-pc" style="left:${50 + 31 * Math.cos(rad)}%;top:${50 + 31 * Math.sin(rad)}%">${pieceSVG(type, color)}</span>`;
  };
  stopClock();
  ui.spinning = true;
  ui.selected = null; ui.moves = []; ui.tool = null;
  render();
  el.innerHTML = `<div class="spin-card" role="status">
    <div class="spin-title">${PIECE_NAME[spin.attacker]} attacks ${PIECE_NAME[spin.defender]}</div>
    <div class="wheel-wrap"><span class="wheel-pointer"></span>
      <div class="wheel" style="background:conic-gradient(${fill[atk]} 0 ${deg}deg, ${fill[def]} ${deg}deg 360deg)">
        ${label(spin.attacker, atk, deg / 2)}${label(spin.defender, def, deg + (360 - deg) / 2)}
      </div><span class="wheel-hub"></span></div>
    <div class="spin-odds"><span>${pieceSVG(spin.attacker, atk)}<b>${spinPct(spin.odds)}</b></span><i>vs</i><span><b>${spinPct(1 - spin.odds)}</b>${pieceSVG(spin.defender, def)}</span></div>
    <div class="spin-result">Spinning…</div></div>`;
  el.classList.remove('hidden');
  sound('spin');
  const wheel = el.querySelector('.wheel');
  const end = 360 * 5 - spin.roll * 360;
  const quick = reduceMotion();
  if (wheel.animate) wheel.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${end}deg)` }], { duration: quick ? 1 : SPIN_MS, easing: 'cubic-bezier(.12,.72,.16,1)', fill: 'forwards' });
  else wheel.style.transform = `rotate(${end}deg)`;
  spinTimer = setTimeout(() => {
    if (G !== game) return;
    const winner = spin.won ? spin.attacker : spin.defender, winColor = spin.won ? atk : def;
    const res = el.querySelector('.spin-result');
    res.textContent = `${COLOR[winColor]}'s ${PIECE_NAME[winner]} wins!`;
    res.classList.add('done');
    spinTimer = setTimeout(() => {
      if (G !== game) return;
      ui.spinning = false;
      el.classList.add('hidden');
      el.innerHTML = '';
      if (!G.result) done();
      const queued = ui.netQueue.splice(0);
      queued.forEach(applyRemote);
    }, SPIN_HOLD);
  }, quick ? 150 : SPIN_MS);
}

function doBuy(type, at) {
  tick();
  try { E.buyPiece(G, type, at); } catch (e) { ui.flash = e.message; return render(); }
  sendAct({ kind: 'buy', piece: type, sq: at, t: Math.round(ui.clock[ui.viewer]) });
  sound('reveal');
  ui.fresh = at;
  ui.flash = '';
  afterAction();
}

function canAct() {
  return !isCoach() && !ui.spinning && !ui.mg && !(ui.online && ui.net && ui.net.status !== 'connected') && ui.phase === 'play' && !G.result && G.turn === ui.viewer && !ui.premoves.length && overlay.classList.contains('hidden');
}

// ---------------------------------------------------------------- premoves (online and bot games)
let preTimer = null;
const canPremove = () => !isCoach() && !ui.spinning && !ui.mg && (ui.online || !!ui.bot) && ui.phase === 'play' && !G.result && G.turn !== ui.viewer
  && !ui.predict && overlay.classList.contains('hidden');

/** The board as it will look once the queued premoves are played. */
function preBoard() {
  const b = G.board.slice();
  for (const q of ui.premoves) {
    const p = b[q.from];
    if (!p) break;
    const moved = { ...p, moved: true };
    if (moved.type === 'P' && E.rankOf(q.to) === (moved.owner === W ? 7 : 0)) { // the piece you picked
      const k = E.KINDS[q.promo];
      moved.type = moved.shown = k ? k.base : q.promo || 'Q';
      if (k) moved.kind = q.promo; else delete moved.kind;
    }
    b[q.from] = null;
    b[q.to] = moved;
    if (q.castle) { b[q.castle[1]] = { ...b[q.castle[0]], moved: true }; b[q.castle[0]] = null; }
  }
  return b;
}
function preTargets(i) {
  const b = preBoard(), p = b[i];
  const out = E.premoveTargets(p.type, i, p.owner).map((to) => ({ from: i, to }));
  const home = p.owner === W ? 0 : 7;
  if (p.type === 'K' && !p.moved && i === E.sq(4, home)) {
    for (const [kf, rf, rt] of [[6, 7, 5], [2, 0, 3]]) {
      const rook = b[E.sq(rf, home)];
      if (rook && rook.owner === p.owner && rook.type === 'R' && !rook.moved) {
        out.push({ from: i, to: E.sq(kf, home), castle: [E.sq(rf, home), E.sq(rt, home)] });
      }
    }
  }
  return out;
}
function queuePremove(t) {
  const p = preBoard()[t.from];
  if (!p) return;
  if (p.type === 'P' && E.rankOf(t.to) === (p.owner === W ? 7 : 0) && !t.promo) { ui.promo = { ...t, pre: true }; return render(); } // ask which piece first
  ui.premoves.push({ from: t.from, to: t.to, id: p.id, castle: t.castle, promo: t.promo });
  ui.selected = null; ui.moves = []; ui.preSel = false;
  sound('move');
  render();
  runPremove(); // in case your turn came while you were picking
}
function clearPremoves(flash) {
  clearTimeout(preTimer);
  ui.premoves = [];
  ui.selected = null; ui.moves = []; ui.preSel = false;
  if (flash) ui.flash = flash;
  render();
}
/** On your turn, play the next queued premove if it's legal now; otherwise drop the whole queue, like chess.com. */
function runPremove() {
  clearTimeout(preTimer);
  if (!ui.premoves.length || G.turn !== ui.viewer || ui.phase !== 'play') return;
  const game = G;
  preTimer = setTimeout(() => {
    if (G !== game || !ui.premoves.length || G.turn !== ui.viewer || ui.phase !== 'play') return;
    const q = ui.premoves[0], p = G.board[q.from];
    const legal = p && p.id === q.id ? E.legalMoves(G, q.from).find((m) => m.to === q.to) : null;
    if (!legal) return clearPremoves('Premove wasn\'t legal, so it was cancelled.');
    ui.premoves.shift();
    doMove({ ...legal, promo: legal.promo ? q.promo || 'Q' : undefined }, true); // already drawn in place
  }, 110 + fxWait());
}
function onPremoveDown(i, e) {
  const b = preBoard(), p = b[i];
  const mine = p && p.owner === ui.viewer;
  const t = ui.selected != null && ui.selected !== i ? ui.moves.find((x) => x.to === i) : null;
  if (t && !mine) return queuePremove(t);
  if (!mine) return clearPremoves(); // clicking elsewhere cancels, like chess.com
  ui.selected = i; ui.preSel = true;
  ui.moves = preTargets(i);
  ui.fresh = null;
  render();
  const src = boardEl.querySelector(`[data-sq="${i}"] .pc`);
  if (src) drag = { from: i, x: e.clientX, y: e.clientY, moved: false, src, pre: true, targets: ui.moves.slice() };
}

function onSwapClick(i) {
  const p = G.board[i];
  if (!p || p.owner !== G.turn || p.type === 'K') return;
  if (ui.swapFirst == null || ui.swapFirst === i) {
    ui.swapFirst = ui.swapFirst === i ? null : i;
    return render();
  }
  const a = ui.swapFirst;
  E.doSwap(G, a, i);
  tick();
  sendAct({ kind: 'swap', a, b: i, t: Math.round(ui.clock[ui.viewer]) });
  sound('reveal');
  ui.fresh = null;
  ui.flash = '';
  afterAction();
}

// ---------------------------------------------------------------- arrows and highlights (right-click, like chess.com)
// Right-drag draws an arrow, right-click on a square highlights it; drawing the same one again removes it.
// Hold Shift for green, Ctrl for red, Alt for blue. A left-click on the board clears them all. They're only on your screen.
const ANNOT = {
  orange: { arrow: '#ffaa00', square: 'rgba(235, 97, 80, .8)' },
  green: { arrow: '#15b31d', square: 'rgba(21, 179, 29, .6)' },
  red: { arrow: '#e33', square: 'rgba(225, 40, 40, .75)' },
  blue: { arrow: '#2a8cff', square: 'rgba(42, 140, 255, .65)' },
};
const annotColor = (e) => (e.shiftKey ? 'green' : e.ctrlKey || e.metaKey ? 'red' : e.altKey ? 'blue' : 'orange');
let arrowDrag = null, pressTimer = null, pressAt = { x: 0, y: 0 };
ui.arrows = []; ui.marks = [];
/** Centre of a square in the arrow layer's 8×8 coordinates, matching the board's orientation. */
function sqCenter(i) {
  const flip = (ui.viewer === B) !== ui.flipped;
  const f = E.fileOf(i), r = E.rankOf(i);
  return [(flip ? 7 - f : f) + 0.5, (flip ? r : 7 - r) + 0.5];
}
function arrowSVG({ from, to, color }, preview) {
  const [x1, y1] = sqCenter(from), [x2, y2] = sqCenter(to);
  const df = Math.abs(E.fileOf(to) - E.fileOf(from)), dr = Math.abs(E.rankOf(to) - E.rankOf(from));
  const knight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
  // A knight's arrow bends: along its long leg first, then the short one.
  const pts = knight ? (dr === 2 ? [[x1, y1], [x1, y2], [x2, y2]] : [[x1, y1], [x2, y1], [x2, y2]]) : [[x1, y1], [x2, y2]];
  const [ax, ay] = pts[pts.length - 2], len = Math.hypot(x2 - ax, y2 - ay), ux = (x2 - ax) / len, uy = (y2 - ay) / len;
  const tipX = x2 - ux * 0.08, tipY = y2 - uy * 0.08, head = 0.42, half = 0.27;
  const baseX = tipX - ux * head, baseY = tipY - uy * head;
  const shaft = [...pts.slice(0, -1), [baseX, baseY]].map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' ');
  const c = ANNOT[color].arrow;
  return `<g opacity="${preview ? 0.55 : 0.82}">
    <polyline points="${shaft}" fill="none" stroke="${c}" stroke-width="0.19" stroke-linejoin="miter"/>
    <polygon points="${tipX.toFixed(3)},${tipY.toFixed(3)} ${(baseX - uy * half).toFixed(3)},${(baseY + ux * half).toFixed(3)} ${(baseX + uy * half).toFixed(3)},${(baseY - ux * half).toFixed(3)}" fill="${c}"/></g>`;
}
function renderArrows() {
  const svg = $('arrows');
  if (!svg) return;
  let html = ui.arrows.map((a) => arrowSVG(a, false)).join('');
  if (arrowDrag && arrowDrag.to !== arrowDrag.from) html += arrowSVG(arrowDrag, true);
  svg.innerHTML = html;
}

// ---------------------------------------------------------------- board input (click + drag)
let drag = null;
let hoverEl = null;
const setHover = (el) => {
  if (hoverEl === el) return;
  if (hoverEl) hoverEl.classList.remove('hover');
  hoverEl = el;
  if (hoverEl) hoverEl.classList.add('hover');
};

boardEl.addEventListener('contextmenu', (e) => e.preventDefault());
boardEl.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.sq');
  if (!el) return;
  e.preventDefault();
  if (e.button > 0) { // right-click cancels premoves, otherwise it draws arrows and highlights
    if (e.button !== 2) return;
    if (ui.premoves.length || ui.preSel) return clearPremoves();
    arrowDrag = { from: +el.dataset.sq, to: +el.dataset.sq, color: annotColor(e) };
    return renderArrows();
  }
  const i = +el.dataset.sq;
  if (e.pointerType === 'touch') { // touchscreens: press and hold a square, then drag, to draw an arrow
    clearTimeout(pressTimer);
    pressAt = { x: e.clientX, y: e.clientY, clearOnUp: true };
    pressTimer = setTimeout(() => {
      pressTimer = null;
      pressAt.clearOnUp = false;
      drag = null; ui.selected = null; ui.moves = [];
      arrowDrag = { from: i, to: i, color: 'orange', touch: true };
      if (navigator.vibrate) navigator.vibrate(15);
      render();
    }, 450);
  }
  if (ui.review) return;
  if (e.pointerType !== 'touch' && (ui.arrows.length || ui.marks.length)) { ui.arrows = []; ui.marks = []; renderArrows(); renderBoard(); } // a left-click clears them, like chess.com
  if (ui.promo) { ui.promo = null; return render(); }
  if (ui.predict) {
    const t = ui.moves.find((x) => x.to === i);
    if (t) { ui.predict.guess = { from: t.from, to: t.to }; ui.selected = null; ui.moves = []; return render(); }
    const p = G.board[i];
    if (p && p.owner === G.turn) { ui.selected = i; ui.moves = E.legalMoves(G, i); } else { ui.selected = null; ui.moves = []; }
    return render();
  }
  if (ui.phase === 'secret') {
    const step = currentStep();
    if (step === 'hiddenQueen') E.setHiddenQueen(G, ui.viewer, i);
    if (step === 'traitor') E.setTraitor(G, ui.viewer, i);
    if (step === 'mines') E.toggleMine(G, ui.viewer, i);
    if (step === 'shifter') E.setShifter(G, ui.viewer, i);
    if (step === 'heart') E.setHeart(G, ui.viewer, i);
    return render();
  }
  if (isCoach()) { // the coach never moves pieces (no premoves either): on the fly's own turn you can only point at one
    const p = G.board[i];
    if (ui.phase !== 'play' || G.result || !p || p.owner !== ui.viewer) return;
    if (G.turn !== ui.viewer) { ui.flash = `No premoves in Fly Coach: ${esc(Fly.NAME)} plays its own moves. Shout an order instead.`; return render(); }
    const order = { piece: i, name: `Move your ${PIECE_NAME[p.type].toLowerCase()} on ${E.sqName(i)}`, say: 'This one!' };
    if (coachReady()) return coachGo(order);
    ui.coachNext = order; return render();
  }
  if (canPremove()) return onPremoveDown(i, e);
  if (!canAct()) return;
  if (ui.tool === 'swap') return onSwapClick(i);
  if (ui.tool === 'power' || ui.tool === 'freepush') return powerClick(i);
  if (ui.tool === 'buy') {
    if (E.legalDrops(G, ui.viewer, ui.buyType).includes(i)) doBuy(ui.buyType, i);
    return;
  }
  if (ui.selected != null) {
    const m = ui.moves.find((x) => x.to === i);
    if (m) return pickMoveTo(i);
  }
  const p = G.board[i];
  const tr = G.traitor[G.turn];
  const selectable = ui.tool === 'traitor' ? p && tr && p.id === tr.id : p && p.owner === G.turn;
  if (!selectable) {
    if (ui.tool !== 'traitor') { ui.selected = null; ui.moves = []; }
    return render();
  }
  ui.selected = i;
  ui.moves = E.legalMoves(G, i, { traitor: ui.tool === 'traitor' });
  ui.fresh = null;
  render();
  const src = boardEl.querySelector(`[data-sq="${i}"] .pc`);
  if (src) drag = { from: i, x: e.clientX, y: e.clientY, moved: false, src };
});

window.addEventListener('pointermove', (e) => {
  if (pressTimer && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 10) { clearTimeout(pressTimer); pressTimer = null; } // it's a drag, not a press
  if (arrowDrag) {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('#board .sq');
    if (el && +el.dataset.sq !== arrowDrag.to) { arrowDrag.to = +el.dataset.sq; renderArrows(); }
    return;
  }
  if (!drag) return;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true;
    ghost.className = drag.src.className.replace('fresh', '') + ' drag-ghost';
    ghost.innerHTML = drag.src.innerHTML;
    drag.src.classList.add('dragging');
  }
  ghost.style.left = e.clientX + 'px';
  ghost.style.top = e.clientY + 'px';
  setHover(document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq') || null);
});

window.addEventListener('pointerup', (e) => {
  clearTimeout(pressTimer); pressTimer = null;
  if (e.pointerType === 'touch' && pressAt.clearOnUp && !arrowDrag && (ui.arrows.length || ui.marks.length)) { ui.arrows = []; ui.marks = []; renderArrows(); renderBoard(); } // a quick tap clears them
  pressAt.clearOnUp = false;
  if (arrowDrag && (e.button === 2 || arrowDrag.touch)) {
    const { from, to, color } = arrowDrag;
    arrowDrag = null;
    if (from === to) { // a square: toggle its highlight
      const k = ui.marks.findIndex((x) => x.sq === from);
      if (k >= 0 && ui.marks[k].color === color) ui.marks.splice(k, 1);
      else { if (k >= 0) ui.marks.splice(k, 1); ui.marks.push({ sq: from, color }); }
      return render();
    }
    const k = ui.arrows.findIndex((x) => x.from === from && x.to === to);
    if (k >= 0 && ui.arrows[k].color === color) ui.arrows.splice(k, 1);
    else { if (k >= 0) ui.arrows.splice(k, 1); ui.arrows.push({ from, to, color }); }
    return renderArrows();
  }
  if (!drag) return;
  const d = drag;
  drag = null;
  setHover(null);
  ghost.className = 'pc drag-ghost hidden';
  if (!d.moved) return;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
  if (d.pre) {
    const t = el && d.targets.find((x) => x.to === +el.dataset.sq);
    if (!t) { ui.selected = null; ui.moves = []; ui.preSel = false; return render(); }
    if (canAct()) { // the opponent moved mid-drag: this is a normal move now
      const legal = E.legalMoves(G, t.from).find((x) => x.to === t.to);
      if (legal) return doMove(legal, legal.promo !== true);
      return render();
    }
    return queuePremove(t);
  }
  if (el && ui.moves.filter((x) => x.to === +el.dataset.sq).length > 1) { pickMoveTo(+el.dataset.sq); return; }
  const m = el && ui.moves.find((x) => x.to === +el.dataset.sq);
  if (m) doMove(m, m.promo !== true); // dragged pieces are already in place: no slide
  else render();
});

// ---------------------------------------------------------------- panel actions
panel.addEventListener('change', (e) => {
  const sel = e.target.closest('[data-plan]'); if (!sel) return;
  ui.plan = { ...ui.plan, [sel.dataset.plan]: sel.value }; store.set('plan', ui.plan); render();
});
panel.addEventListener('click', (e) => {
  const jump = e.target.closest('[data-frame]');
  if (jump && ui.review) return reviewGo(+jump.dataset.frame);
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.act;
  const c = ui.viewer;
  if ((ui.spinning || ui.mg) && !['new', 'rules', 'flip'].includes(act)) return;
  switch (act) {
    case 'power': {
      if (!canAct()) return;
      const k = /^x/.test(btn.dataset.slot) ? btn.dataset.slot : +btn.dataset.slot, opts = E.powerOptions(G, c, k);
      if (!opts.length) return;
      if (!opts[0].clicks.length) return doPower(k, opts[0].args); // minigames and Time Rewind start at once
      ui.tool = 'power'; ui.power = { slot: k, picks: [], opts }; ui.selected = null; ui.moves = [];
      return render();
    }
    case 'pick-extra': return openExtraPicker();
    case 'dev-power': return openExtraPicker(true);
    case 'auto-stop': return stopAuto();
    case 'auto-now': return autoGo();
    case 'plan-random': for (const k of Object.keys(Fly.PLAN)) { const l = Fly.PLAN[k]; ui.plan[k] = l[1 + Math.floor(Math.random() * (l.length - 1))].id; } store.set('plan', ui.plan); return render();
    case 'coach-order': { const id = btn.dataset.order; if (coachReady()) return coachGo(id); ui.coachNext = ui.coachNext === id ? null : id; return render(); }
    case 'coach-go': return coachReady() ? coachGo(null) : undefined;
    case 'heart-random': { if (currentStep() !== 'heart') return; const own = []; G.board.forEach((p, i) => { if (p && p.owner === c && p.type !== 'K') own.push(i); }); E.setHeart(G, c, own[Math.floor(Math.random() * own.length)]); return render(); }
    case 'pick-army': if (currentStep() === 'army') { E.setArmy(G, c, btn.dataset.army, ui.devArmies); sound('move'); } return render();
    case 'dev-tap': { const now = Date.now(); ui.devTaps = (ui.devTaps || []).filter((x) => now - x < 2500).concat(now); if (ui.devTaps.length >= 7) { ui.devTaps = []; devOn(); } return; }
    case 'dev-close': // back to the 3 normal choices; drop a pick that wasn't one of them
      ui.devArmies = false; FlyUI.setDev(false);
      if (G.armies[c] && !G.armyOffers[c].includes(G.armies[c])) { for (const p of G.board) if (p && p.owner === c) { delete p.kind; delete p.heart; } G.armies[c] = null; G.hearts[c] = null; }
      return render();
    case 'choose-move': { const m = ui.choice && ui.choice[+btn.dataset.k]; ui.choice = null; return m ? doMove(m) : render(); }
    case 'choose-cancel': ui.choice = null; ui.selected = null; ui.moves = []; return render();
    case 'review': return startReview();
    case 'review-first': return reviewGo(0);
    case 'review-prev': return reviewGo(ui.review.k - 1);
    case 'review-next': return reviewGo(ui.review.k + 1);
    case 'review-last': return reviewGo(ui.frames.length - 1);
    case 'review-analyze': return analyzeGame();
    case 'review-worst': return reviewWorst();
    case 'review-exit': return endReview();
    case 'report-opp': return openReport(ui.names[other(c)], G.gid);
    case 'block-opp':
      if (confirm(`Block ${ui.names[other(c)]}? They won't be able to add you, invite you or be matched with you.`)) {
        Acc.blockPlayer(ui.names[other(c)].toLowerCase()).then(() => { ui.flash = `${ui.names[other(c)]} is blocked.`; loadBlocks(); render(); }).catch((e) => { ui.flash = e.message; render(); });
      }
      return;
    case 'leave-online': forgetActive(); netTeardown(); ui.phase = 'over'; return showHome();
    case 'freepush':
      if (!canAct()) return;
      ui.tool = 'freepush'; ui.power = { slot: null, picks: [], opts: E.freePushOptions(G, c) }; ui.selected = null; ui.moves = [];
      return render();
    case 'buy':
      if (!canAct()) return;
      ui.tool = 'buy'; ui.buyType = btn.dataset.piece; ui.selected = null; ui.moves = [];
      return render();
    case 'new': return openNewGame();
    case 'rules': return openRules();
    case 'flip': ui.flipped = !ui.flipped; return render();
    case 'rematch': return rematch();
    case 'confirm': {
      const step = currentStep();
      if (step === 'hiddenQueen') sendAct({ kind: 'setHQ', color: c, sq: E.findById(G, G.hiddenQueen[c]).sq });
      if (step === 'traitor') sendAct({ kind: 'setTraitor', color: c, sq: E.findById(G, G.traitor[c].id).sq });
      if (step === 'mines') sendAct({ kind: 'setMines', color: c, squares: [...G.mines[c]] });
      if (step === 'shifter') sendAct({ kind: 'setShifter', color: c, sq: E.findById(G, G.shifter[c]).sq });
      if (step === 'army') sendAct({ kind: 'setArmy', color: c, id: G.armies[c] });
      if (step === 'heart') sendAct({ kind: 'setHeart', color: c, sq: E.findById(G, G.hearts[c]).sq });
      if (step === 'plan') { sendAct({ kind: 'coachFly', color: c, fly: Fly.card() }); syncFly(); }
      ui.setupQueue[0].steps.shift();
      if (ui.setupQueue[0].steps[0] === 'heart' && G.armies[c] !== 'pirates') ui.setupQueue[0].steps.shift(); // only pirates hide a heart
      if (ui.online) {
        if (!ui.setupQueue[0].steps.length) return markReady();
        return render();
      }
      return runSetup(); // also finishes a bot game's setup
    }
    case 'premove-clear': return clearPremoves();
    case 'cancel': ui.tool = null; ui.swapFirst = null; ui.selected = null; ui.moves = []; return render();
    case 'prophecy': ui.tool = 'prophecy'; ui.selected = null; ui.moves = []; return render();
    case 'predict-ok': {
      const { realG, move, guess } = ui.predict;
      G = realG; ui.predict = null; ui.tool = null;
      return doMove({ ...move, prophecy: guess }, true); // the preview already showed this move
    }
    case 'predict-cancel':
      G = ui.predict.realG; ui.predict = null; ui.tool = null; ui.fresh = null; ui.selected = null; ui.moves = [];
      return render();
    case 'swap': ui.tool = 'swap'; ui.selected = null; ui.moves = []; return render();
    case 'traitor': {
      const f = E.findById(G, G.traitor[c].id);
      ui.tool = 'traitor';
      ui.selected = f.sq;
      ui.moves = E.legalMoves(G, f.sq, { traitor: true });
      if (!ui.moves.length) { ui.tool = null; ui.selected = null; ui.flash = 'Your traitor has no legal moves right now.'; }
      return render();
    }
    case 'resign':
      if (confirm(`${ui.names[c]}, resign this game?`)) { E.resign(G, c); sendAct({ kind: 'resign', color: c }); gameOver(); }
      return;
    case 'draw':
      if (ui.bot) {
        ui.flash = 'Draw offered…';
        render();
        setTimeout(() => {
          if (!ui.bot || G.result) return;
          if (BOTS[ui.bot.id].engine.acceptsDraw(G)) { E.agreeDraw(G); return gameOver(); }
          ui.flash = `${ui.names[ui.bot.color]} declined the draw.`;
          render();
        }, 700 + Math.random() * 600);
        return;
      }
      if (ui.online) { sendAct({ kind: 'drawOffer' }); ui.flash = 'Draw offered. Waiting for an answer…'; return render(); }
      if (confirm(`Does ${ui.names[other(c)]} agree to a draw?`)) { E.agreeDraw(G); gameOver(); }
      return;
    case 'draw-accept': sendAct({ kind: 'drawReply', accept: true }); E.agreeDraw(G); return gameOver();
    case 'draw-decline': ui.drawOffered = false; sendAct({ kind: 'drawReply', accept: false }); return render();
  }
});

// ---------------------------------------------------------------- modals
function closeModal() {
  const fly = !!$('fly-home');
  modal.classList.add('hidden'); modal.innerHTML = ''; ui.lobbyOpen = false;
  if (fly && $('fly-slot')) FlyUI.mount($('fly-slot'), 'move');
}
/** The Fly's home: it lives here between games, and you can teach it manners as well as chess. */
function openFly() {
  ui.lobbyOpen = false;
  modal.innerHTML = `<div class="modal fly-modal" role="dialog" aria-label="My Fly">
    <div class="modal-head"><h2>${I.fly} My Fly</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body"><div id="fly-home"></div>
      <div class="btn-row fly-go"><button class="btn primary big" id="fly-play">Play chess with it</button><button class="btn big secondary" id="fly-coach">${I.fly} Coach it in a game</button></div>
      <div class="card leader fly-lb"><h3>${I.trophy} Fly leaderboard</h3><ol id="fly-board"><li class="muted">Loading…</li></ol><p class="muted" id="fly-mine"></p></div></div></div>`;
  modal.classList.remove('hidden');
  FlyUI.mount($('fly-home'), 'act');
  $('fly-play').addEventListener('click', () => startBotGame('plain', 'fly'));
  $('fly-coach').addEventListener('click', () => openNewGame('coach'));
  loadFlyLeaders($('fly-board'), 10);
  const me = Acc.me(), mine = $('fly-mine');
  if (!me) mine.textContent = `Sign in to put ${Fly.NAME} on the leaderboard. Its rating changes in online Fly Coach games.`;
  else {
    syncFly();
    Acc.flyOf(me.id).then((f) => { if (mine.isConnected) mine.textContent = f && f.games ? `${Fly.NAME}: rating ${f.rating}, ${f.wins} won, ${f.losses} lost, ${f.draws} drawn in Fly Coach games.` : `${Fly.NAME} starts at 1200. Its rating changes in online Fly Coach games.`; }).catch(() => {});
  }
}
function cancelLobby() {
  if (ui.net && !ui.online) netTeardown();
  closeModal();
}
modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) cancelLobby(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.classList.contains('hidden')) cancelLobby(); });
// Dev panel: type the secret code on the army selection screen to choose from every army.
// Works from any screen (menus, the mode picker, the army screen): once on, every army screen lists all armies.
// Online too: the opponent's game accepts any army, and they see which one was picked.
let devTyped = '';
function devOn() {
  if (ui.devArmies) return;
  ui.devArmies = true;
  FlyUI.setDev(true, () => { ui.devArmies = false; render(); });
  sound('end');
  const t = $('toast');
  t.innerHTML = '<div class="toast-text"><span><b>Dev panel on.</b> The army screen in Historical Chess lists every army, the Powers card in "Regular chess" lets you take any power, and <b>My Fly</b> lets you train your fly and set its stats.</span></div><div class="btn-row"><button class="btn" data-t="ok">OK</button></div>';
  t.classList.remove('hidden');
  t.querySelector('[data-t="ok"]').onclick = () => t.classList.add('hidden');
  setTimeout(() => t.classList.add('hidden'), 4000);
  render();
}
window.addEventListener('keydown', (e) => {
  if (!e.key || e.key.length !== 1 || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
  if (!/[a-z]/i.test(e.key)) return;
  devTyped = (devTyped + e.key.toLowerCase()).slice(-10);
  if (devTyped === 'zunithedog') { devTyped = ''; devOn(); }
}, true);

function openNewGame(preMode) {
  let mode = preMode && MODES.some((m) => m.key === preMode) ? preMode : ui.shuffle ? 'shuffle' : ui.gameMode;
  ui.lobbyOpen = false;
  const draw = () => {
    modal.innerHTML = `<div class="modal" role="dialog" aria-label="New game">
      <div class="modal-head"><h2>${pieceSVG('N', 'w')} New Game</h2><button class="btn ghost small" data-close>✕</button></div>
      <div class="modal-body">
        <div class="section-label">Game mode</div>
        <div class="twist-grid" role="radiogroup">${MODES.map((m) => `
          <button class="twist-opt ${m.key === mode ? 'on' : ''}" data-mode="${m.key}" role="radio" aria-checked="${m.key === mode}">
            <span class="ti">${m.icon}</span>
            <span><div class="tt">${m.name}</div><div class="td">${m.desc}</div></span>
            <span class="check radio">${m.key === mode ? '●' : ''}</span>
          </button>`).join('')}</div>
        <div class="play-choices">
          <button class="btn primary big" id="play-online">${I.globe} Play Online</button>
          <button class="btn big secondary" id="play-bot">${I.robot} Play Bot</button>
          <button class="btn big secondary" id="play-local">${I.people} Pass &amp; Play</button>
        </div>
        <div class="bot-pick hidden" id="bot-pick">
          <div class="section-label">Choose your opponent</div>
          ${Object.entries(BOTS).filter(([id]) => !(mode === 'coach' && id === 'fly')).map(([id, b]) => `
            <button class="bot-card" data-bot="${id}">
              <span class="bot-av">${b.icon}</span>
              <span><span class="bot-name">${esc(b.name)}</span><span class="bot-tag">${esc(b.tag)}</span></span>
              <span class="bot-go">Play</span>
            </button>`).join('')}
        </div>
        <details class="local-opts">
          <summary>Pass &amp; play settings</summary>
          <div class="names">
            <input id="name-w" maxlength="16" value="${esc(ui.localNames.w)}" placeholder="White" aria-label="White player name">
            <input id="name-b" maxlength="16" value="${esc(ui.localNames.b)}" placeholder="Black" aria-label="Black player name">
          </div>
          <label class="toggle-line"><input type="checkbox" id="privacy" ${ui.privacy ? 'checked' : ''}> Privacy screen between turns</label>
        </details>
      </div></div>`;
    modal.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { saveForm(); mode = b.dataset.mode; draw(); }));
    $('play-local').addEventListener('click', () => { saveForm(); startLocalGame(mode); });
    if (mode === 'coach') { $('play-local').disabled = true; $('play-local').title = 'Fly Coach needs a fly on each side: play a bot or online'; }
    $('play-bot').addEventListener('click', () => { $('bot-pick').classList.toggle('hidden'); $('bot-pick').scrollIntoView({ block: 'nearest' }); });
    modal.querySelectorAll('[data-bot]').forEach((b) => b.addEventListener('click', () => { saveForm(); startBotGame(mode, b.dataset.bot); }));
    $('play-online').addEventListener('click', () => { saveForm(); ui.gameMode = mode; store.set('mode', mode); openLobby(); });
  };
  const saveForm = () => {
    ui.localNames.w = $('name-w').value.trim() || 'White';
    ui.localNames.b = $('name-b').value.trim() || 'Black';
    ui.privacy = $('privacy').checked;
    store.set('names', ui.localNames);
    store.set('privacy', ui.privacy);
  };
  draw();
  modal.classList.remove('hidden');
}

function openLobby() {
  if (ui.online) netTeardown();
  ui.lobbyOpen = true;
  renderLobby();
  modal.classList.remove('hidden');
}

// Invite links always point at the public site, so they work for friends even if you opened the game from a file.
const PUBLIC_URL = 'https://oksem42.github.io/twisted-gambit/';
function inviteLink(code) {
  const here = location.protocol.startsWith('http') && !/^(localhost|127\.)/.test(location.hostname)
    ? location.origin + location.pathname : PUBLIC_URL;
  return `${here}?join=${code}`;
}

function renderLobby() {
  const n = ui.net;
  const mode = modeInfo(ui.gameMode);
  let body;
  if (!netAvailable()) {
    body = `<div class="card alert"><h3>Online play unavailable</h3><p>The online play library couldn't load. Check your internet connection and reload the page.</p></div>`;
  } else if (n && n.quick && ['searching', 'waiting', 'connected'].includes(n.status)) {
    body = `<div class="code-box">
        <div class="eyebrow">Random opponent · ${mode.icon} ${mode.name}</div>
        <p class="lobby-wait" style="justify-content:center;margin:14px 0 4px"><span class="spinner"></span>${n.status === 'connected' ? 'Opponent found! Starting…' : 'Looking for an opponent…'}</p>
      </div>
      <p class="lobby-help">You'll be matched with the next player who searches for <b>${mode.name}</b>. If nobody else is online it can take a while. You can also cancel and invite a friend with a link.</p>
      <button class="btn" data-lobby="cancel">Cancel</button>`;
  } else if (n && n.role === 'host' && (n.status === 'connecting' || n.status === 'waiting' || n.status === 'connected')) {
    body = `<div class="code-box">
        <div class="eyebrow">Your game code</div>
        <div class="code" id="game-code">${n.status === 'connecting' ? '·····' : esc(n.code)}</div>
        <div class="invite ${n.status === 'connecting' ? 'hidden' : ''}">
          <input id="invite-link" readonly value="${esc(inviteLink(n.code))}" aria-label="Invite link">
          <button class="btn primary small" data-lobby="copy-link">Copy invite link</button>
        </div>
        ${navigator.share ? `<button class="btn small" data-lobby="share" ${n.status === 'connecting' ? 'disabled' : ''}>Share…</button>` : ''}
      </div>
      <p class="lobby-wait"><span class="spinner"></span>${n.status === 'connecting' ? 'Creating game…' : n.status === 'connected' ? 'Friend connected! Starting…' : 'Waiting for your friend to join…'}</p>
      ${ui.flashLobby ? `<div class="flash">${esc(ui.flashLobby)}</div>` : ''}
      <p class="lobby-help">Send the invite link to your friend. Clicking it joins your game straight away. (Or they can open Gregorious Gambit, click <b>Play Online</b> and type the code.) You'll play <b>${mode.icon} ${mode.name}</b>, and colours are picked at random.</p>
      <button class="btn" data-lobby="cancel">Cancel</button>`;
  } else if (n && n.role === 'guest' && n.status !== 'error' && n.status !== 'closed') {
    body = `<p class="lobby-wait"><span class="spinner"></span>Connecting to game <b>${esc(n.code)}</b>…</p>
      <button class="btn" data-lobby="cancel">Cancel</button>`;
  } else {
    body = `
      ${Acc.me() ? `<div class="section-label">Playing as</div><p class="acct-line">${I.user} <b>${esc(Acc.me().display)}</b> · ${modeInfo(ui.gameMode).name} rating <b>${Acc.rating(ui.gameMode)}</b>. Games against other signed-in players are rated.</p>`
    : `<div class="section-label">Your name</div>
      <div class="names one"><input id="my-name" maxlength="16" value="${esc(ui.myName)}" placeholder="Your name" aria-label="Your name"></div>
      <p class="acct-line"><button class="linkish" data-lobby="signin">Sign in</button> to play rated games.</p>`}
      <div class="card quick-card"><div><h3>${I.bolt} Play a random opponent</h3><p>Get matched with anyone else looking for a <b>${mode.icon} ${mode.name}</b> game.</p></div>
        <button class="btn primary" data-lobby="quick">Find Opponent</button></div>
      <div class="online-grid">
        <div class="card"><h3>Create a game</h3><p>Get a code to send to a friend. Mode: <b>${mode.icon} ${mode.name}</b>.</p>
          <button class="btn primary" data-lobby="create">Create Game</button></div>
        <div class="card"><h3>Join a game</h3><p>Enter the code your friend sent you.</p>
          <div class="join-row"><input id="join-code" maxlength="5" placeholder="CODE" autocomplete="off" spellcheck="false" aria-label="Game code">
          <button class="btn primary" data-lobby="join">Join</button></div></div>
      </div>
      ${n && n.error ? `<div class="flash err">${esc(n.error)}</div>` : ''}
      ${n && n.status === 'closed' ? '<div class="flash err">The connection closed.</div>' : ''}
      <p class="lobby-help">Online games connect your browser directly to your friend's. Both of you need an internet connection.</p>`;
  }
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Play online">
    <div class="modal-head"><h2>${I.globe} Play Online</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body">${body}</div></div>`;
  const saveName = () => {
    const el = $('my-name');
    if (el) { ui.myName = el.value.trim().slice(0, 16); store.set('myName', ui.myName); }
  };
  modal.querySelectorAll('[data-lobby]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.lobby;
    if (a === 'signin') { accountTab = 'in'; return openAccount(); }
    if (a === 'create') { saveName(); netHost(ui.gameMode); renderLobby(); }
    if (a === 'quick') { saveName(); quickSearch(ui.gameMode); renderLobby(); }
    if (a === 'join') {
      saveName();
      const code = ($('join-code').value || '').trim().toUpperCase();
      if (code.length !== 5) { ui.net = { status: 'error', error: 'Codes are 5 characters long.' }; return renderLobby(); }
      netJoin(code); renderLobby();
    }
    if (a === 'cancel') { netTeardown(); renderLobby(); }
    if (a === 'copy-link') {
      const input = $('invite-link');
      input.select();
      Promise.resolve().then(() => navigator.clipboard.writeText(input.value))
        .then(() => { b.textContent = 'Copied!'; })
        .catch(() => { document.execCommand('copy'); b.textContent = 'Copied!'; });
    }
    if (a === 'share') {
      navigator.share({ title: 'Gregorious Gambit', text: 'Play chess with secrets against me!', url: inviteLink(ui.net.code) }).catch(() => {});
    }
  }));
  const jc = $('join-code');
  if (jc) {
    jc.addEventListener('input', () => { jc.value = jc.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    jc.addEventListener('keydown', (e) => { if (e.key === 'Enter') modal.querySelector('[data-lobby="join"]').click(); });
  }
}

function openRules() {
  ui.lobbyOpen = false;
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Rules">
    <div class="modal-head"><h2>${I.book} Rules</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body">
      <h4>Base game</h4>
      <p>Full standard chess rules, the same as chess.com: <b>checkmate wins</b>. You can never make a move that
      leaves your own king in check, so pinned pieces stay put and kings can't stand next to each other.
      Each game mode adds one secret twist.</p>
      <ul>
        <li><b>Castling:</b> the king and rook haven't moved, the squares between are empty, and the king isn't in check, doesn't pass through an attacked square, and doesn't land on one.</li>
        <li><b>En passant:</b> a pawn that just moved two squares can be captured as if it moved one, but only on the very next move.</li>
        <li><b>Promotion:</b> a pawn reaching the last rank becomes a queen, rook, bishop or knight (your choice).</li>
        <li><b>Draws:</b> stalemate, threefold repetition, the 50-move rule (50 moves each with no capture or pawn move), insufficient material, or agreement. These are declared automatically.</li>
        <li><b>Hidden pieces and check:</b> the game judges with every piece's true identity. A disguised piece that gives check is revealed immediately.</li>
      </ul>
      ${MODES.map((m) => `<h4>${m.icon} ${m.name}</h4><p>${m.desc}</p>`).join('')}
      <h4>Details</h4>
      <ul>
        <li><b>Secret Queen:</b> a disguised queen can make pawn moves (including the two-square first move) without being revealed. If it reaches the last rank it's revealed.</li>
        <li><b>Traitor:</b> using it takes your whole turn. The traitor can't capture a king, and the move can't leave your own king in check. If the traitor is captured first, the power is lost.</li>
        <li><b>Landmine:</b> mines can go on any square in the opponent's half. A mine is used up when it goes off. If blowing up a piece would leave its own king in check, the mine fizzles instead and the piece survives.</li>
        <li><b>Prophecy:</b> press <b>Use Prophecy</b>, make your move, then pick the reply you expect. If it comes true, your next turn is a double move, but the bonus is lost if your first move gives check. After using it, it recharges for 5 of your turns.</li>
        <li><b>Shapeshifter:</b> it keeps its look after changing. It's revealed when it makes a move its look couldn't, or when it gives check.</li>
        <li><b>Gambler's Gambit:</b> your chance to win a capture is your piece's value divided by both pieces' values (pawn 1, knight 3, bishop 3, rook 5, queen 9). If you win, you capture normally. If you lose, your attacker is removed and the defender stays. Only a king always wins. If losing a spin leaves your king in check, you move again right away, and if you can't escape it's checkmate.</li>
        <li><b>Banana Peel:</b> a piece that stops on or runs over an enemy peel slips: it stops on the peel and slides on in the same direction until something blocks it (a capture it was heading for doesn't happen). Knights jump over peels, and kings never slip.</li>
        <li><b>"Regular chess":</b> you always hold 3 powers (hover one to read it). Using a power takes your turn, except Time Rewind, which undoes your last move and your opponent's reply so you can move again. A used power recharges for 3 of your turns, then comes back as a new random power. No power can leave your own king in check, and kings are never pushed, pulled, spun, slipped or warped.</li>
        <li><b>Historical Chess:</b> each player is offered 3 different armies and picks one (both armies are shown). The units on the army's card replace those pieces. A shot or a burn takes a piece without moving; where a piece could reach a square two ways, the game asks which you mean. A pawn that promotes can also become one of its army's special pieces (not a special pawn or king). The armies: ${Object.values(E.ARMIES).filter((a) => a.offer !== false).map((a) => `<b>${esc(a.name)}</b> (${Object.values(a.kinds).map((k) => `${esc(E.KINDS[k].name)}: ${esc(E.KINDS[k].desc)}`).join(' ')})`).join('; ')}.</li>
        <li><b>Hole:</b> dig a hole that both players can see. A piece that steps into it or runs across it falls in and is gone, and the hole fills up. Knights jump over holes, and kings can't walk in, but a Piston can push a king in, and that side loses. Banana peels catch everyone, even their owner's pieces (kings never slip).</li>
        <li><b>Typing Test:</b> both players type the same random passage. The faster typist (words per minute) chooses any power as an <b>extra</b>: it sits beside your 3 slots until you use it, it doesn't recharge, and extras stack. In pass &amp; play, White types first, then Black.</li>
        <li><b>Minigames:</b> Snake, Asteroid Dodge and Tug of War pop up for both players at once, and the clocks pause. In Snake, crashing loses: the last snake standing wins, and if both last the full 30 seconds, the most apples wins. Snake's prize is a Snake piece that moves like a king, a queen and a knight combined. Asteroid Dodge's prize is two moves in a row next turn. Tug of War's prize is a free push: on your turn, push one enemy piece one square before you move. In pass &amp; play, White uses W A S D (or A to tap) and Black uses the arrow keys (or L to tap).</li>
        <li><b>Coins and shop:</b> earn 1 coin per move, plus the defeated piece's value when you win a spin, and 2 coins when your attacker loses one. Pawn 3, knight 8, bishop 8, rook 12, queen 20. Buying uses your turn. Bought pieces go on an empty square in your half (pawns not on your back rank), can block a check, and can't give check when placed.</li>
        <li><b>Secret Swap:</b> takes your turn and can't be used while you're in check. The move list shows that a swap happened, but not which pieces. A swapped piece is revealed when it makes a move its disguise couldn't.</li>
        <li><b>Clock:</b> each player has 10 minutes for the whole game, counting down on their turn. Run out and you lose, unless your opponent only has a king (or a king and one bishop or knight), which is a draw.</li>
        <li><b>Game review:</b> after a game, press <b>Review game</b> to step through every position with all secrets revealed (arrow keys work too), and <b>Analyze game</b> to have Jules rate every move like chess.com does (Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder), show its best move as a green arrow, and work out each player's accuracy. Powers, swaps and other twists are marked but not rated. Your accuracy from each reviewed game is saved on this device and shown on your profile.</li>
        <li><b>Reconnecting:</b> if your connection drops in an online game, the game pauses and reconnects for up to 2 minutes. Closed the page? Open the game again within 10 minutes and press <b>Rejoin</b>.</li>
        <li><b>Ratings:</b> nobody drops below 100. You can block or report a player from the result screen or your friends list.</li>
        <li><b>Arrows:</b> right-click and drag (on a phone, press and hold a square, then drag) to draw an arrow, or right-click a square to highlight it, like on chess.com. Hold Shift for green, Ctrl for red or Alt for blue. Draw the same one again to remove it, or left-click the board to clear them all. Only you can see them.</li>
        <li><b>Premoves:</b> in online and bot games, move during your opponent's turn to queue one or more moves, shown in red. Each plays instantly on your turn if it's legal; if one isn't, the whole queue is cancelled. A pawn premoved to the last rank asks which piece it becomes, just like a normal move. Right-click, or click an empty square, to cancel.</li>
        <li><b>Pass &amp; play:</b> a privacy screen hides the board between turns so the next player can take the device.</li>
        <li><b>Accounts:</b> sign in (bottom of the sidebar) with a username and password. Online games between two signed-in players are rated per mode: everyone starts at 1200, a win is +50, a loss −50 and a draw changes nothing. Your overall rating is the average of your ratings in the modes you've played. A game counts once both players’ browsers report the same result. Games against the bots are saved to your stats.</li>
        <li><b>Online:</b> create a game and send the invite link (or 5-letter code), or press <b>Find Opponent</b> to be matched with a random player in the same mode.</li>
      </ul>
    </div></div>`;
  modal.classList.remove('hidden');
}

// ---------------------------------------------------------------- home page (mode showcase)
const homeEl = $('home'), layoutEl = document.querySelector('.layout');
const homeOn = () => !homeEl.classList.contains('hidden');
function setNav(which) {
  document.querySelectorAll('.side-nav [data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === which));
}
function showGame() {
  if (!homeOn()) return;
  homeEl.classList.add('hidden');
  layoutEl.classList.remove('hidden');
  stopDemo();
  setNav('play');
}
function showHome() {
  closeModal();
  layoutEl.classList.add('hidden');
  homeEl.classList.remove('hidden');
  setNav('home');
  renderHome();
}
function renderHome() {
  homeEl.innerHTML = `<div class="home-wrap">
    <div class="home-hero">
      <div class="demo-board" id="demo-board" aria-hidden="true"></div>
      <div class="hero-text">
        <div class="eyebrow">Gregorious Gambit</div>
        <h1>Chess, with secrets</h1>
        <p class="hero-sub">Real chess rules, plus one twist per game: hidden queens, landmines, traitors, prophecies, a capture roulette wheel and more. Play a friend, a stranger online, or the bots.</p>
        <div class="demo-cap" id="demo-cap"></div>
        <div class="hero-btns">
          <button class="btn primary big" data-home="play">Play now</button>
          <button class="btn big secondary" data-home="online">${I.globe} Play online</button>
          <button class="btn big secondary" data-home="jules">${I.crown} Play Jules</button>
          <button class="btn big secondary" data-home="fly">${I.fly} Teach the Fly</button>
        </div>
        <div class="hero-acct" id="hero-acct"></div>
      </div>
    </div>
    <div class="home-title">Game modes</div>
    <div class="mode-grid">${MODES.map((m) => `
      <button class="mode-tile" data-home-mode="${m.key}">
        <span class="mt-ic">${m.icon}</span>
        <span class="mt-name">${m.name}</span>
        <span class="mt-tag">${m.tag}</span>
      </button>`).join('')}</div>
    <div class="home-row">
      <div class="card leader"><h3>${I.trophy} Top players</h3><ol id="leaders"><li class="muted">Loading…</li></ol></div>
      <div class="card leader fly-lb"><h3>${I.fly} Top flies</h3><ol id="fly-leaders"><li class="muted">Loading…</li></ol></div>
      <div class="card how"><h3>${I.book} How it works</h3>
        <p>Pick a mode and set up your secret, like which pawn is your hidden queen. Then play real chess: checkmate still wins. Your opponent only sees what's on the board.</p>
        <button class="btn" data-home="rules">Read the rules</button></div>
    </div>
  </div>`;
  homeEl.querySelectorAll('[data-home-mode]').forEach((b) => b.addEventListener('click', () => openNewGame(b.dataset.homeMode)));
  homeEl.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.home;
    if (a === 'play') openNewGame();
    if (a === 'online') openLobby();
    if (a === 'jules') startBotGame(ui.gameMode, 'jules');
    if (a === 'fly') openFly();
    if (a === 'rules') openRules();
    if (a === 'account') openAccount();
  }));
  renderHomeAccount();
  loadLeaders();
  loadFlyLeaders($('fly-leaders'), 5);
  startDemo();
}
function renderHomeAccount() {
  const el = $('hero-acct');
  if (!el) return;
  const me = Acc.me();
  el.innerHTML = me
    ? `${I.user} Signed in as <b>${esc(me.display)}</b> · rating <b>${Acc.rating('all')}</b> · <button class="linkish" data-home-acct>Your profile</button>`
    : `${I.user} <button class="linkish" data-home-acct>Sign in</button> to play rated games and climb the leaderboard.`;
  el.querySelector('[data-home-acct]').addEventListener('click', () => openAccount());
}
function loadLeaders() {
  const list = () => $('leaders');
  Acc.leaderboard(5).then((rows) => {
    if (!list()) return;
    list().innerHTML = rows.length
      ? rows.map((r, i) => `<li><span class="rank">${i + 1}</span><span class="who">${esc(r.name || 'Player')}</span><span class="muted">${r.games} game${r.games === 1 ? '' : 's'}</span><b>${r.rating}</b></li>`).join('')
      : '<li class="muted">No rated games yet. Sign in and play someone online to be first.</li>';
  }).catch(() => { if (list()) list().innerHTML = '<li class="muted">The leaderboard is offline right now.</li>'; });
}

// The hero board loops short demos of the twists.
const DEMOS = [
  { cap: `${I.queen} <b>Secret Queen:</b> that pawn was a queen all along.`,
    pieces: [['a', 'P', 'w', 'd2'], ['k', 'K', 'w', 'g1'], ['r', 'R', 'b', 'h6'], ['K', 'K', 'b', 'g8'], ['p', 'P', 'b', 'f7'], ['p2', 'P', 'b', 'g7']],
    steps: [[900, 'move', 'a', 'd4'], [2000, 'move', 'a', 'g7', 'Q', 'p2']] },
  { cap: `${I.mine} <b>Landmine:</b> a hidden mine blows up the knight.`,
    pieces: [['n', 'N', 'b', 'g8'], ['k', 'K', 'w', 'e1'], ['K', 'K', 'b', 'e8'], ['p', 'P', 'w', 'e4'], ['p2', 'P', 'b', 'e5']],
    steps: [[900, 'mark', 'f6', 'mine'], [1500, 'move', 'n', 'f6'], [2050, 'boom', 'n', 'f6']] },
  { cap: `${I.wheel} <b>Gambler's Gambit:</b> a 1-in-10 spin and the pawn takes the queen.`,
    pieces: [['p', 'P', 'w', 'e4'], ['q', 'Q', 'b', 'd5'], ['k', 'K', 'w', 'g1'], ['K', 'K', 'b', 'g8']],
    steps: [[900, 'wheel', 'd5'], [2300, 'move', 'p', 'd5', null, 'q']] },
  { cap: `${I.pw_magnet} <b>"Regular chess":</b> a magnet pulls enemy pieces toward it.`,
    pieces: [['r', 'R', 'b', 'd8'], ['n', 'N', 'b', 'a4'], ['b', 'B', 'b', 'h4'], ['k', 'K', 'w', 'e1'], ['K', 'K', 'b', 'g8']],
    steps: [[800, 'magnet', 'd4'], [1900, 'move', 'r', 'd7'], [1900, 'move', 'n', 'b4'], [1900, 'move', 'b', 'g4']] },
];
let demoTimers = [], demoIndex = 0;
function stopDemo() { demoTimers.forEach(clearTimeout); demoTimers = []; }
const demoPos = (name) => ({ left: `${E.FILES.indexOf(name[0]) * 12.5}%`, top: `${(8 - Number(name[1])) * 12.5}%` });
function startDemo() {
  stopDemo();
  const board = $('demo-board');
  if (!board) return;
  let squares = '';
  for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) squares += `<span class="${(f + r) % 2 ? 'l' : 'd'}"></span>`;
  const play = () => {
    if (!homeOn() || !$('demo-board')) return;
    const demo = DEMOS[demoIndex++ % DEMOS.length];
    board.innerHTML = `<div class="demo-sq">${squares}</div>`;
    $('demo-cap').innerHTML = demo.cap;
    const els = {};
    for (const [id, t, c, at] of demo.pieces) {
      const el = document.createElement('div');
      el.className = 'demo-pc';
      el.innerHTML = pieceSVG(t, c);
      Object.assign(el.style, demoPos(at));
      board.appendChild(el);
      els[id] = el;
    }
    const fx = (at, cls, html = '') => { const d = document.createElement('div'); d.className = `demo-fx ${cls}`; d.innerHTML = html; Object.assign(d.style, demoPos(at)); board.appendChild(d); return d; };
    for (const [ms, kind, a, b, c, victim] of demo.steps) {
      demoTimers.push(setTimeout(() => {
        if (kind === 'move') {
          if (victim && els[victim]) els[victim].classList.add('gone');
          Object.assign(els[a].style, demoPos(b));
          if (c) demoTimers.push(setTimeout(() => { els[a].innerHTML = pieceSVG(c, 'w'); els[a].classList.add('reveal'); }, 450));
        }
        if (kind === 'mark') fx(a, 'mine-mark', I.mine);
        if (kind === 'boom') { els[a].classList.add('gone'); fx(b, 'boom-fx', I.boom); }
        if (kind === 'wheel') fx(a, 'wheel-fx', I.wheel);
        if (kind === 'magnet') fx(a, 'magnet-fx', I.pw_magnet);
      }, ms));
    }
    demoTimers.push(setTimeout(play, 4200));
  };
  play();
}

// ---------------------------------------------------------------- achievements
/** Check for new achievements (only in bot and online games): during play, and once more when it ends. */
function achievementCheck(final) {
  if (!(ui.bot || ui.online) || ui.phase === 'menu' || !G || !G.history) return;
  const me = ui.viewer;
  ui.achDeficit = Math.max(ui.achDeficit || 0, material(other(me)) - material(me));
  const ctx = {
    G, me, mode: nowMode().key, bot: ui.bot && ui.bot.id, online: ui.online,
    won: !!(G.result && G.result.winner === me), mate: !!(G.result && G.result.reason === 'won by checkmate'),
    timeLeft: timeLeft(me), maxDeficit: ui.achDeficit, find: (id) => E.findById(G, id),
  };
  const fresh = Ach.check(ctx, final, !!Acc.me());
  if (!fresh.length) return;
  Acc.award(fresh.map((a) => a.id));
  fresh.forEach((a, k) => setTimeout(() => achievementToast(a), k * 1600));
}
function achievementToast(a) {
  const box = $('ach-toast'), el = document.createElement('div');
  el.className = 'ach-pop';
  el.innerHTML = `<span class="ach-badge">${Ach.icon(a)}</span><span><span class="ach-kicker">Achievement unlocked</span><b>${esc(a.name)}</b><span class="muted">${esc(a.desc)}</span></span>`;
  box.appendChild(el);
  sound('end');
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4800);
}
/** Signed in: load the account's achievements, and save any this browser unlocked before signing in. */
function syncAchievements() {
  if (!Acc.me()) { Ach.setServer([]); return; }
  Acc.myAchievements().then((rows) => {
    Ach.setServer(rows);
    const guest = Object.keys(Ach.local()); // earned while signed out: they become this account's
    if (guest.length) Acc.award(guest).then(() => { Ach.clearLocal(); return Acc.myAchievements(); }).then((r) => Ach.setServer(r));
  }).catch(() => {});
}
function openAchievements() {
  ui.lobbyOpen = false;
  const have = Ach.unlocked(), done = Ach.LIST.filter((a) => have[a.id]).length;
  const tile = (a) => {
    const when = have[a.id] ? new Date(have[a.id]).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    const where = a.mode ? modeInfo(a.mode).name : a.rare ? 'Rare' : '';
    return `<div class="ach-tile ${have[a.id] ? 'got' : ''}"><span class="ach-badge">${Ach.icon(a)}</span>
      <span class="ach-info"><b>${esc(a.name)}</b><span class="muted">${esc(a.desc)}</span><span class="ach-meta">${esc(where)}${when ? ` · unlocked ${esc(when)}` : ''}</span></span>
      <span class="ach-state">${have[a.id] ? I.trophy : I.lock}</span></div>`;
  };
  const todo = Ach.LIST.filter((a) => !have[a.id]), got = Ach.LIST.filter((a) => have[a.id]);
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Achievements"><div class="modal-head"><h2>${I.trophy} Achievements</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body">
      <div class="ach-progress"><div><b>${done}</b> of ${Ach.LIST.length} unlocked</div><div class="progress"><i style="width:${(done / Ach.LIST.length) * 100}%"></i></div></div>
      <p class="lobby-help">${Acc.me() ? 'Saved to your account.' : 'Saved in this browser. Sign in to keep them on your account.'} Achievements count in games against the bots and online, not pass &amp; play.</p>
      ${todo.length ? `<div class="section-label">Still to do (${todo.length})</div><div class="ach-grid">${todo.map(tile).join('')}</div>` : ''}
      ${got.length ? `<div class="section-label">Unlocked (${got.length})</div><div class="ach-grid">${got.map(tile).join('')}</div>` : ''}
    </div></div>`;
  modal.classList.remove('hidden');
}

// ---------------------------------------------------------------- blocking and reporting
let blockList = [];
const blockedIds = new Set();
function loadBlocks() {
  if (!Acc.me()) { blockList = []; blockedIds.clear(); return; }
  Acc.myBlocks().then((list) => {
    blockList = list || [];
    blockedIds.clear();
    blockList.forEach((b) => blockedIds.add(b.id));
    if (friendsOpen) drawFriends();
  });
}
function openReport(name, game) {
  if (!name) return;
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Report a player"><div class="modal-head"><h2>${I.warn} Report ${esc(name)}</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body"><p class="lobby-help">Reports go to the game's owner to review. ${esc(name)} won't see who reported them.</p>
      <form id="rep-form" class="rep-form">
        ${[['name', 'Offensive username'], ['cheating', 'Cheating'], ['harassment', 'Harassment or spam'], ['other', 'Something else']].map(([v, l], k) => `<label class="toggle-line"><input type="radio" name="rep" value="${v}" ${k ? '' : 'checked'}> ${l}</label>`).join('')}
        <textarea id="rep-note" maxlength="300" placeholder="Anything else we should know (optional)"></textarea>
        <button class="btn primary big" type="submit">Send report</button>
        <div class="flash hidden" id="rep-msg"></div>
      </form></div></div>`;
  modal.classList.remove('hidden');
  $('rep-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const reason = modal.querySelector('input[name="rep"]:checked').value, msg = $('rep-msg');
    Acc.reportPlayer(name.toLowerCase(), reason, $('rep-note').value, game)
      .then(() => { msg.textContent = 'Thanks, your report was sent.'; msg.classList.remove('hidden', 'err'); setTimeout(closeModal, 1200); })
      .catch((x) => { msg.textContent = x.message; msg.classList.add('err'); msg.classList.remove('hidden'); });
  });
}

// ---------------------------------------------------------------- Historical Chess: armies, intro and battle effects
const armyOfKind = (kind) => Object.values(E.ARMIES).find((a) => Object.values(a.kinds).includes(kind));
const ARMY_ICON = { rome: 'shield', mongol: 'horse', sparta: 'spear', samurai: 'sword', viking: 'axe', egypt: 'pyramid', china: 'castle', ottoman: 'moon', aztec: 'sun', england: 'bow', byzantium: 'flame', huns: 'wind' };
function armyEmblem(id, size = 40) {
  const a = E.ARMIES[id];
  const first = Object.entries(a.kinds)[0];
  return `<span class="army-emblem" style="--ac:${a.color};width:${size}px;height:${size}px">${pieceSVG(first[0], 'w', first[1])}</span>`;
}
function armyCard(id, c, on) {
  const a = E.ARMIES[id];
  const units = Object.entries(a.kinds).map(([type, kind]) => `<div class="army-unit"><span class="army-unit-pc">${pieceSVG(type, c, kind)}</span>
      <span><b>${esc(E.KINDS[kind].name)}</b><span class="muted">${esc(E.KINDS[kind].desc)}</span></span></div>`).join('');
  return `<button class="army-card ${on ? 'on' : ''}" data-act="pick-army" data-army="${id}" style="--ac:${a.color}">
    <span class="army-head">${armyEmblem(id, 44)}<span><b>${esc(a.name)}${a.offer === false ? ' <span class="dev-tag">DEV</span>' : ''}</b><span class="muted">${esc(a.era)}</span></span></span>${units}</button>`;
}
/** The battle intro: both armies' banners sweep in, then the special units glow. */
function showArmyIntro() {
  const w = G.armies.w, b = G.armies.b;
  if (!w || !b || reduceMotion()) return;
  const layer = $('fx'), el = document.createElement('div');
  el.className = 'army-intro';
  el.innerHTML = `<div class="ai-banner left" style="--ac:${E.ARMIES[w].color}">${armyEmblem(w, 64)}<span><b>${esc(E.ARMIES[w].name)}</b><span>${nm(W)}</span></span></div>
    <div class="ai-vs">VS</div>
    <div class="ai-banner right" style="--ac:${E.ARMIES[b].color}"><span><b>${esc(E.ARMIES[b].name)}</b><span>${nm(B)}</span></span>${armyEmblem(b, 64)}</div>`;
  layer.appendChild(el);
  sound('end');
  boardEl.querySelectorAll('.pc.unit').forEach((p, k) => { p.style.animationDelay = `${1300 + (k % 8) * 70}ms`; p.classList.add('muster'); });
  setTimeout(() => el.remove(), 2600);
  ui.fxUntil = performance.now() + 2600;
}
/** Before a special unit's move is played: what it should look like. */
function armyFxFor(m) {
  if (!G.twists.history) return null;
  const p = G.board[m.from];
  if (!p || !p.kind) return null;
  const legal = E.legalMoves(G, m.from).find((x) => x.to === m.to && !!x.shoot === !!m.shoot && (x.act || null) === (m.act || null) && (x.capSq == null ? null : x.capSq) === (m.capSq == null ? null : m.capSq));
  if (!legal) return null;
  const a = armyOfKind(p.kind);
  const fx = { kind: 'army', unit: p.kind, color: a ? a.color : '#c8962d', from: m.from, to: m.to, shoot: !!legal.shoot, via: legal.via, capSq: legal.capSq, capture: !!legal.capture, act: legal.act, dest: legal.dest };
  fx.ms = flightTime(fx);
  if (fx.ms) { fx.shooter = pieceHTML(p); fx.victim = G.board[m.to] ? pieceHTML(G.board[m.to]) : ''; }
  return fx;
}
/** How long the arrow, ball or flame of this move is in the air (0 = the move has no projectile). */
function flightTime(fx) {
  switch (fx.unit) {
    case 'bombard': return 520;
    case 'longbow': return 480;
    case 'greekfire': return 420;
    case 'galleon': return fx.shoot ? 480 : 0;
    case 'musket': return fx.shoot ? 300 : 0;
    case 'ballista': case 'cannon': return fx.capture ? 380 : 0;
    case 'crossbow': return fx.capture && Math.abs(E.rankOf(fx.to) - E.rankOf(fx.from)) === 2 ? 300 : 0;
    default: return 0;
  }
}
/** Show an army move. With a projectile nothing slides: the piece waits where it fired from, and appears where the shot lands. */
function launchArmyFx(fx) {
  if (!fx) return;
  ui.fx = fx;
  if (!fx.ms || reduceMotion()) return;
  if (!fx.shoot) { ui.anim = (ui.anim || []).filter((x) => x.from !== fx.from); ui.fresh = null; }
  const f = ui.flight = { g: G, to: fx.to, shoot: fx.shoot, until: performance.now() + fx.ms };
  ui.fxUntil = Math.max(ui.fxUntil || 0, f.until + 150);
  setTimeout(() => {
    if (ui.flight !== f) return;
    ui.flight = null;
    const pc = f.g === G && !f.shoot && boardEl.querySelector(`[data-sq="${f.to}"] .pc`);
    if (pc) { pc.style.visibility = ''; pc.classList.add('land'); }
  }, fx.ms);
}
/** While a shot is in the air, the piece that fired it hasn't arrived yet (the board may be redrawn meanwhile). */
function hideInFlight() {
  const f = ui.flight;
  if (!f || f.g !== G || f.shoot || performance.now() >= f.until) return;
  const pc = boardEl.querySelector(`[data-sq="${f.to}"] .pc`);
  if (pc) pc.style.visibility = 'hidden';
}
function projectile(cls, from, to, html = '', ms = 700) {
  const s = sqBox(from), t = sqBox(to);
  if (!s || !t) return;
  const ang = Math.atan2(t.y - s.y, t.x - s.x) * 180 / Math.PI;
  const el = fxBox(`fx-proj ${cls}`, [from], `<i style="transform:rotate(${ang}deg)">${html}</i>`, ms + 300, { '--dx': `${t.x - s.x}px`, '--dy': `${t.y - s.y}px`, '--ms': `${ms}ms` });
  return el;
}
function runArmyFx(fx) {
  const col = { '--ac': fx.color };
  const ring = (at, delay = 0) => { const el = fxBox('fx-army-ring', [at], '', 1200 + delay, col); if (el) el.style.animationDelay = `${delay}ms`; };
  const burst = (at, delay, cls = 'fx-hit') => setTimeout(() => fxBox(cls, [at], '', 900, col), delay);
  if (fx.ms) { // until the shot lands, the shooter is still where it fired from and its target still stands
    if (!fx.shoot) fxBox('fx-hold', [fx.from], fx.shooter, fx.ms);
    if (fx.victim) fxBox('fx-hold', [fx.to], fx.victim, fx.ms);
  }
  const line = [];
  if (fx.unit === 'chariot' || fx.unit === 'strategos') {
    const df = Math.sign(E.fileOf(fx.to) - E.fileOf(fx.from)), dr = Math.sign(E.rankOf(fx.to) - E.rankOf(fx.from));
    for (let f = E.fileOf(fx.from), r = E.rankOf(fx.from); f !== E.fileOf(fx.to) || r !== E.rankOf(fx.to); f += df, r += dr) line.push(E.sq(f, r));
  }
  switch (fx.unit) {
    case 'galleon':
      if (!fx.shoot) break;
      fxBox('fx-smoke', [fx.from], '', 1200);
      projectile('ball', fx.from, fx.to, '', fx.ms);
      burst(fx.to, fx.ms, 'fx-boomhit');
      shake('quaking', 450);
      return;
    case 'daveyjones': // the sea rises where he walks
      fxBox('fx-ink', [fx.from], '', 1100, col);
      setTimeout(() => fxBox('fx-splash', [fx.to], '', 1000, col), 180);
      return;
    case 'murmillo':
      setTimeout(() => fxBox('fx-slash', [fx.to], '', 700, { '--ac': '#e0e0e0' }), 150);
      ring(fx.to, 150);
      return;
    case 'retiarius':
      if (fx.act !== 'net') break;
      projectile('net', fx.from, fx.to, '', 380);
      return;
    case 'musket':
      if (!fx.shoot) break;
      fxBox('fx-smoke', [fx.from], '', 900);
      projectile('bolt', fx.from, fx.to, '', fx.ms);
      burst(fx.to, fx.ms);
      return;
    case 'kungfu':
      if (fx.act !== 'throw') break;
      fxBox('fx-slash', [fx.to], '', 700, col);
      burst(fx.dest, 260, 'fx-hit');
      shake('quaking', 300);
      return;
    case 'bombard':
      fxBox('fx-smoke', [fx.from], '', 1200);
      projectile('ball', fx.from, fx.to, '', fx.ms);
      burst(fx.to, fx.ms, 'fx-boomhit');
      shake('quaking', 500);
      return;
    case 'longbow':
      projectile('arrow', fx.from, fx.to, '', fx.ms);
      burst(fx.to, fx.ms);
      return;
    case 'greekfire':
      projectile('fire', fx.from, fx.to, '', fx.ms);
      burst(fx.to, fx.ms, 'fx-burn');
      return;
    case 'ballista': case 'cannon':
      if (fx.ms) { projectile(fx.unit === 'cannon' ? 'ball' : 'bolt', fx.from, fx.to, '', fx.ms); burst(fx.to, fx.ms, fx.unit === 'cannon' ? 'fx-boomhit' : 'fx-hit'); if (fx.unit === 'cannon') fxBox('fx-smoke', [fx.from], '', 1100); }
      ring(fx.to, fx.ms || 300);
      return;
    case 'crossbow':
      if (fx.ms) { projectile('bolt', fx.from, fx.to, '', fx.ms); burst(fx.to, fx.ms); }
      ring(fx.to, fx.ms || 200);
      return;
    case 'chariot': case 'strategos':
      line.forEach((s, k) => setTimeout(() => fxBox('fx-dust', [s], '', 900, col), k * 70));
      ring(fx.to, 250);
      return;
    case 'horsearcher': case 'khan':
      fxBox('fx-dust', [fx.from], '', 900, col);
      ring(fx.to, 200);
      return;
    case 'raider':
      if (fx.via != null) { fxBox('fx-ghost', [fx.via], '', 900, col); fxBox('fx-dust', [fx.from], '', 900, col); }
      ring(fx.to, 260);
      return;
    case 'ninja':
      fxBox('fx-smoke', [fx.from], '', 900); setTimeout(() => fxBox('fx-smoke', [fx.to], '', 900), 150);
      return;
    case 'samurai': case 'attila':
      setTimeout(() => fxBox('fx-slash', [fx.to], '', 800, col), 160);
      ring(fx.to, 160);
      return;
    case 'jaguar':
      setTimeout(() => fxBox('fx-claw', [fx.to], '', 900, col), 160);
      return;
    case 'eagle':
      fxBox('fx-swoop', [fx.from, fx.to], '', 900, col);
      ring(fx.to, 200);
      return;
    case 'berserker':
      if (fx.capSq != null) { burst(fx.capSq, 120, 'fx-boomhit'); shake('quaking', 450); }
      ring(fx.to, 200);
      return;
    default:
      ring(fx.to, 150);
  }
}

/** Davey Jones's heart: tell the hunter when one of their pieces stands right next to it. */
function heartAlert() {
  ui.heartNear = null;
  if (!G.twists.history || ui.phase !== 'play' || G.result) { ui.nearKey = ''; return; }
  const near = E.heartNear(G, ui.viewer);
  ui.heartNear = near.map((i) => G.board[i].id);
  const key = ui.heartNear.join();
  if (key && key !== ui.nearKey) {
    const fresh = near.filter((i) => !(ui.nearKey || '').split(',').includes(String(G.board[i].id)));
    const i = fresh[0] != null ? fresh[0] : near[0], p = G.board[i];
    ui.flash = `💓 Your ${PIECE_NAME[p.type].toLowerCase()} on ${E.sqName(i)} hears a heartbeat: Davey Jones's heart is within one square of it.`;
    sound('check');
  }
  ui.nearKey = key;
}
/** After a move: Murmillo slashes (with blood) and Davey Jones's heart breaking. */
function armyAftermath() {
  if (!G.twists.history) return;
  const slash = G.lastSlash, broke = G.heartBreak;
  if (slash) setTimeout(() => {
    fxBox('fx-slash', [slash.at], '', 800, { '--ac': '#ff1744' });
    fxBox('fx-blood', [slash.at], '<i></i><i></i><i></i>', 1300);
    shake('quaking', 260);
  }, 260);
  if (broke) setTimeout(() => {
    fxBox('fx-heartbreak', [broke.at], '<b>❤</b>', 1600);
    shake('quaking', 700);
    sound('boom');
    if (reduceMotion()) return;
    const el = document.createElement('div');
    el.className = 'heart-banner';
    el.innerHTML = `<b>💔 Davey Jones's heart is destroyed</b><span>${broke.color === ui.viewer ? 'Your king' : 'Their king'} can be put in check now</span>`;
    $('fx').appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }, 300);
}

// ---------------------------------------------------------------- game review
// Every position of the game is kept; after it ends you can step through them with all secrets revealed,
// and have Jules rate every move (Brilliant to Blunder) and each player's accuracy.
function startReview() {
  if (!ui.frames || ui.frames.length < 2) return;
  ui.review = { k: ui.frames.length - 1, real: G, note: '' };
  ui.showResult = false;
  reviewGo(ui.review.k);
}
function reviewGo(k) {
  if (!ui.review) return;
  ui.review.k = Math.max(0, Math.min(ui.frames.length - 1, k));
  G = ui.frames[ui.review.k].G;
  ui.selected = null; ui.moves = [];
  if (!ui.review.keepArrows) { ui.arrows = []; ui.marks = []; }
  ui.review.keepArrows = false;
  const here = ui.analysis && ui.analysis.byFrame[ui.review.k];
  if (here && here.best) ui.arrows = [{ from: here.best.from, to: here.best.to, color: 'green' }];
  render();
}
function endReview() {
  if (!ui.review) return;
  G = ui.review.real;
  ui.review = null;
  ui.arrows = []; ui.marks = [];
  render();
}
// Move ratings, like chess.com's: Jules scores each position, the score becomes the mover's chance of winning,
// and a move is rated by how much of that chance it gave away compared with Jules's best move.
const CLASS = {
  brilliant: { name: 'Brilliant', sym: '!!', color: '#1bada6' },
  great: { name: 'Great', sym: '!', color: '#5c8bb0' },
  best: { name: 'Best', sym: '★', color: '#81b64c' },
  excellent: { name: 'Excellent', sym: '✓', color: '#96bc4b' },
  good: { name: 'Good', sym: '✓', color: '#97af8b' },
  inaccuracy: { name: 'Inaccuracy', sym: '?!', color: '#f7c631' },
  mistake: { name: 'Mistake', sym: '?', color: '#ff9b42' },
  blunder: { name: 'Blunder', sym: '??', color: '#fa412d' },
  special: { name: 'Twist', sym: '✦', color: '#a77fd6' },
};
const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
const winP = (cp) => 1 / (1 + Math.pow(10, -Math.max(-1500, Math.min(1500, cp)) / 400));
/** chess.com-style move accuracy from the drop in winning chances (in percentage points). */
const moveAccuracy = (lossPct) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * lossPct) - 3.1669));
const clsBadge = (cls, extra = '') => `<span class="cls-badge ${extra}" style="background:${CLASS[cls].color}" title="${CLASS[cls].name}">${CLASS[cls].sym}</span>`;

/** What happened between frame i and i+1: a chess move to rate, a twist (power, swap, purchase…), or nothing. */
function frameMove(i) {
  const a = ui.frames[i].G, b = ui.frames[i + 1].G, last = b.history[b.history.length - 1];
  if (!last || b.history.length !== a.history.length + 1 || a.result) return null;
  const hIdx = b.history.length - 1, color = last.color;
  if (/^\[/.test(last.text) || /^[A-Z]@/.test(last.text) || !b.lastMove || b.lastMove.via != null || a.minigame || a.turn !== color) return { special: true, color, hIdx };
  const mover = a.board[b.lastMove.from], landed = b.board[b.lastMove.to];
  if (!mover || mover.owner !== color) return { special: true, color, hIdx };
  const move = { from: b.lastMove.from, to: b.lastMove.to };
  if (mover.type === 'P' && landed && landed.type !== 'P' && E.rankOf(move.to) === (color === W ? 7 : 0)) move.promo = landed.kind || landed.type;
  return { move, color, hIdx };
}
/** A real sacrifice: a piece (not a pawn) left where the opponent can take it for less than it's worth. */
function isSacrifice(i, move) {
  const a = ui.frames[i].G, b = ui.frames[i + 1].G, p = b.board[move.to];
  if (!p || p.type === 'P' || p.type === 'K') return false;
  const v = E.PIECE_VALUE[p.type], took = a.board[move.to], tookV = took ? E.PIECE_VALUE[took.type] : 0;
  if (tookV >= v) return false;
  const enemy = other(p.owner), hits = E.attackers(b.board, move.to, enemy);
  if (!hits.length) return false;
  const guards = E.attackers(b.board, move.to, p.owner);
  const cheapest = Math.min(...hits.map((s) => E.PIECE_VALUE[b.board[s].type] || 0));
  return !guards.length || cheapest < v;
}
function analyzeGame() {
  const r = ui.review;
  if (!r || r.busy) return;
  const jobs = [];
  for (let i = 0; i + 1 < ui.frames.length; i++) { const fm = frameMove(i); if (fm) jobs.push({ i, ...fm }); }
  if (!jobs.length) { r.note = 'There are no moves to analyze in this game.'; return render(); }
  const res = { byFrame: {}, counts: { w: {}, b: {} }, accs: { w: [], b: [] } };
  let k = 0;
  const finish = () => {
    r.busy = '';
    res.acc = { w: null, b: null };
    for (const c of [W, B]) if (res.accs[c].length) res.acc[c] = Math.round(res.accs[c].reduce((x, y) => x + y, 0) / res.accs[c].length * 10) / 10;
    ui.analysis = res;
    const me = ui.viewer;
    if (res.acc[me] != null && (ui.bot || ui.online)) { // keep your score
      const list = store.get('reviews', []);
      list.unshift({ at: Date.now(), mode: nowMode().key, acc: res.acc[me], counts: res.counts[me], vs: ui.names[other(me)] || '' });
      store.set('reviews', list.slice(0, 50));
    }
    reviewGo(r.k);
  };
  const step = () => {
    if (ui.review !== r) return;
    if (k >= jobs.length) return finish();
    const j = jobs[k++];
    r.busy = `Jules is analyzing move ${k} of ${jobs.length}…`;
    render();
    setTimeout(() => {
      if (ui.review !== r) return;
      if (j.special) { res.byFrame[j.i + 1] = { cls: 'special', color: j.color, hIdx: j.hIdx }; return step(); }
      let out = null;
      try { out = Jules.reviewMove(structuredClone(ui.frames[j.i].G), j.move, 150, true); } catch { out = null; }
      if (!out) { res.byFrame[j.i + 1] = { cls: 'special', color: j.color, hIdx: j.hIdx }; return step(); }
      const before = winP(out.bestScore), after = out.same ? before : winP(out.playedScore), loss = Math.max(0, before - after);
      let cls = out.same ? 'best' : loss <= 0.02 ? 'excellent' : loss <= 0.05 ? 'good' : loss <= 0.10 ? 'inaccuracy' : loss <= 0.20 ? 'mistake' : 'blunder';
      if (loss <= 0.02 && after >= 0.45 && isSacrifice(j.i, j.move)) cls = 'brilliant';
      else if (out.same && out.secondScore != null && before < 0.97 && before - winP(out.secondScore) >= 0.15) cls = 'great';
      res.byFrame[j.i + 1] = { cls, color: j.color, hIdx: j.hIdx, best: out.same ? null : out.best, played: j.move, loss };
      res.counts[j.color][cls] = (res.counts[j.color][cls] || 0) + 1;
      res.accs[j.color].push(moveAccuracy(loss * 100));
      step();
    }, 15);
  };
  r.note = '';
  step();
}
/** Jump to your worst move. */
function reviewHistory() {
  const past = store.get('reviews', []);
  if (!past.length) return '';
  const avg = Math.round(past.reduce((x, y) => x + y.acc, 0) / past.length * 10) / 10;
  const best = past.reduce((m, y) => (y.counts.brilliant || 0) + m, 0), blunders = past.reduce((m, y) => (y.counts.blunder || 0) + m, 0);
  return `<div class="section-label">Game reviews (this device)</div>
    <div class="acct-summary"><div><div class="acct-big">${avg}%</div><div class="muted">Average accuracy (${past.length} game${past.length === 1 ? '' : 's'})</div></div>
      <div><div class="acct-big">${best} ${clsBadge('brilliant')} · ${blunders} ${clsBadge('blunder')}</div><div class="muted">Brilliant moves · blunders</div></div></div>
    <table class="acct-table">${past.slice(0, 5).map((x) => `<tr><td>${new Date(x.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td><td>${esc(modeInfo(x.mode).name)}${x.vs ? ` vs ${esc(x.vs)}` : ''}</td><td class="num"><b>${x.acc}%</b></td></tr>`).join('')}</table>`;
}
function reviewWorst() {
  const a = ui.analysis;
  if (!a) return;
  let worst = null;
  for (const [k, e] of Object.entries(a.byFrame)) if (e.color === ui.viewer && e.cls !== 'special' && (!worst || e.loss > worst.loss)) worst = { k: +k, loss: e.loss };
  if (!worst || worst.loss < 0.05) { ui.review.note = 'You made no real mistakes in this game. Well played!'; return render(); }
  ui.review.note = '';
  reviewGo(worst.k);
}
function reviewCard() {
  const r = ui.review, n = ui.frames.length - 1, h = G.history[G.history.length - 1], a = ui.analysis;
  const label = r.k === 0 ? 'Starting position' : h ? `${Math.ceil(r.k / 2)}. ${h.color === W ? '' : '… '}${moveText(h)}` : '';
  const here = a && a.byFrame[r.k];
  const sanSq = (m) => `${E.sqName(m.from)}→${E.sqName(m.to)}`;
  let verdict = '';
  if (here) {
    const who = nm(here.color);
    verdict = `<div class="verdict">${clsBadge(here.cls, 'big')}<div><b>${here.cls === 'special' ? 'A twist' : CLASS[here.cls].name}</b><span class="muted">${here.cls === 'special' ? `${who} used a power, swap or other twist. Twists aren't rated.`
      : here.best ? `${who}'s move. Jules's best was <b>${sanSq(here.best)}</b> (green arrow).` : `${who} found Jules's best move.`}</span></div></div>`;
  }
  const summary = a ? `<table class="cls-table"><tr><th></th><th>${nm(W)}</th><th>${nm(B)}</th></tr>
      <tr class="acc"><td>Accuracy</td><td>${a.acc.w != null ? `${a.acc.w}%` : '–'}</td><td>${a.acc.b != null ? `${a.acc.b}%` : '–'}</td></tr>
      ${CLASS_ORDER.map((c) => `<tr><td>${clsBadge(c)} ${CLASS[c].name}</td><td>${a.counts.w[c] || 0}</td><td>${a.counts.b[c] || 0}</td></tr>`).join('')}</table>` : '';
  const past = store.get('reviews', []);
  const avg = past.length ? Math.round(past.reduce((x, y) => x + y.acc, 0) / past.length * 10) / 10 : null;
  return `<div class="card"><h3>${I.flip} Game review</h3>
    <p class="review-pos">Position <b>${r.k}</b> of ${n}${label ? ` · <span class="review-move">${label}</span>` : ''}</p>
    ${verdict}
    <div class="review-nav">
      <button class="btn" data-act="review-first" ${r.k ? '' : 'disabled'} title="Start">⏮</button>
      <button class="btn" data-act="review-prev" ${r.k ? '' : 'disabled'} title="Back">◀</button>
      <button class="btn" data-act="review-next" ${r.k < n ? '' : 'disabled'} title="Forward">▶</button>
      <button class="btn" data-act="review-last" ${r.k < n ? '' : 'disabled'} title="End">⏭</button>
    </div>
    ${a ? `${summary}<button class="btn" data-act="review-worst">Jump to my biggest mistake</button>`
      : `<button class="btn primary" data-act="review-analyze" ${r.busy ? 'disabled' : ''}>${I.crown} ${r.busy ? esc(r.busy) : 'Analyze game'}</button>
         <p class="lobby-help">Jules rates every move, from Brilliant to Blunder, and works out each player's accuracy. Every secret is shown on the board.</p>`}
    ${r.note ? `<div class="rated">${r.note}</div>` : ''}
    ${avg != null ? `<p class="lobby-help">Your average accuracy over ${past.length} reviewed game${past.length === 1 ? '' : 's'}: <b>${avg}%</b></p>` : ''}
    <button class="btn" data-act="review-exit">Back to the result</button></div>`;
}
document.addEventListener('keydown', (e) => {
  if (!ui.review || !modal.classList.contains('hidden') || /input|textarea/i.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); reviewGo(ui.review.k - 1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); reviewGo(ui.review.k + 1); }
});

// ---------------------------------------------------------------- friends
let friendsCache = [], friendsOpen = false;
const seenInvites = new Set();
function refreshFriendsBadge() {
  if (!Acc.me()) { friendsCache = []; return paintBadge(); }
  Acc.friendsList().then((list) => { friendsCache = list || []; paintBadge(); if (friendsOpen) drawFriends(); }).catch(() => {});
}
function paintBadge() {
  const n = friendsCache.filter((f) => f.state === 'incoming').length, b = $('friends-badge');
  b.textContent = n;
  b.classList.toggle('hidden', !n);
}
function openFriends(note = '') {
  ui.lobbyOpen = false;
  friendsOpen = true;
  if (!Acc.me()) {
    modal.innerHTML = `<div class="modal" role="dialog" aria-label="Friends"><div class="modal-head"><h2>${I.people} Friends</h2><button class="btn ghost small" data-close>✕</button></div>
      <div class="modal-body"><p class="lobby-help">Sign in to add friends, see when they're online and invite them to games.</p><button class="btn primary big" id="fr-signin">Sign in</button></div></div>`;
    modal.classList.remove('hidden');
    $('fr-signin').addEventListener('click', () => { friendsOpen = false; openAccount(); });
    return;
  }
  modal.innerHTML = `<div class="modal" role="dialog" aria-label="Friends"><div class="modal-head"><h2>${I.people} Friends</h2><button class="btn ghost small" data-close>✕</button></div>
    <div class="modal-body">
      <form class="fr-add" id="fr-add"><input id="fr-name" maxlength="16" placeholder="Add a friend by username" spellcheck="false" aria-label="Username"><button class="btn primary" type="submit">Add</button></form>
      <div class="flash ${note ? '' : 'hidden'}" id="fr-note">${esc(note)}</div>
      <div class="fr-mode">Invites are for <select id="fr-mode" aria-label="Mode for invites">${MODES.map((m) => `<option value="${m.key}" ${m.key === ui.gameMode ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
      <div id="fr-list"><p class="lobby-wait"><span class="spinner"></span>Loading…</p></div>
    </div></div>`;
  modal.classList.remove('hidden');
  $('fr-add').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('fr-name').value.trim();
    if (!name) return;
    Acc.addFriend(name)
      .then((r) => { $('fr-name').value = ''; say(r === 'accepted' ? `You and ${name} are now friends.` : r === 'already' ? `You're already friends with ${name}.` : `Friend request sent to ${name}.`); refreshFriendsBadge(); })
      .catch((x) => say(x.message, true));
  });
  $('fr-mode').addEventListener('change', (e) => { ui.gameMode = e.target.value; store.set('mode', ui.gameMode); });
  drawFriends();
  refreshFriendsBadge();
}
function say(text, bad) {
  const n = $('fr-note');
  if (!n) return;
  n.textContent = text;
  n.classList.toggle('err', !!bad);
  n.classList.remove('hidden');
}
function drawFriends() {
  const box = $('fr-list');
  if (!box || !friendsOpen) return;
  const by = (s) => friendsCache.filter((f) => f.state === s);
  const row = (f, btns, extra = '') => `<div class="fr-row"><span class="fr-dot ${f.online ? 'on' : ''}" title="${f.online ? 'Online' : 'Offline'}"></span>
    <span class="fr-who"><b>${esc(f.display)}</b><span class="muted">${f.rating}${extra}</span></span><span class="fr-btns">${btns}</span></div>`;
  const rec = (f) => (f.games ? ` · you ${f.wins > f.losses ? 'lead' : f.wins < f.losses ? 'trail' : 'are tied'} ${f.wins}–${f.losses}` : '');
  const sec = (title, items) => (items ? `<div class="section-label">${title}</div>${items}` : '');
  const incoming = by('incoming').map((f) => row(f, `<button class="btn small primary" data-fr="accept" data-u="${esc(f.username)}">Accept</button><button class="btn small" data-fr="decline" data-u="${esc(f.username)}">Decline</button><button class="btn small ghost" data-fr="block" data-u="${esc(f.username)}" title="Block">${I.lock}</button>`)).join('');
  const friends = by('friend').map((f) => row(f, `<button class="btn small primary" data-fr="invite" data-u="${esc(f.username)}">Invite to play</button><button class="btn small ghost" data-fr="remove" data-u="${esc(f.username)}" title="Remove friend">✕</button><button class="btn small ghost" data-fr="block" data-u="${esc(f.username)}" title="Block">${I.lock}</button>`, rec(f))).join('');
  const outgoing = by('outgoing').map((f) => row(f, `<button class="btn small" data-fr="cancel" data-u="${esc(f.username)}">Cancel</button>`, ' · request sent')).join('');
  const blocked = blockList.map((b) => `<div class="fr-row"><span class="fr-dot"></span><span class="fr-who"><b>${esc(b.display)}</b><span class="muted">blocked</span></span><span class="fr-btns"><button class="btn small" data-fr="unblock" data-u="${esc(b.username)}">Unblock</button></span></div>`).join('');
  box.innerHTML = ((incoming || friends || outgoing)
    ? sec('Friend requests', incoming) + sec(`Friends (${by('friend').filter((f) => f.online).length} online)`, friends) + sec('Waiting for an answer', outgoing)
    : '<p class="lobby-help">No friends yet. Add someone by their username above.</p>') + sec('Blocked players', blocked);
  box.querySelectorAll('[data-fr]').forEach((b) => b.addEventListener('click', () => {
    const u = b.dataset.u, a = b.dataset.fr;
    b.disabled = true;
    const done = (msg) => { if (msg) say(msg); refreshFriendsBadge(); };
    if (a === 'accept') Acc.respondFriend(u, true).then(() => done()).catch((x) => say(x.message, true));
    if (a === 'decline') Acc.respondFriend(u, false).then(() => done()).catch((x) => say(x.message, true));
    if (a === 'cancel') Acc.removeFriend(u).then(() => done()).catch((x) => say(x.message, true));
    if (a === 'remove' && confirm(`Remove ${u} from your friends?`)) Acc.removeFriend(u).then(() => done()).catch((x) => say(x.message, true));
    else if (a === 'remove') b.disabled = false;
    if (a === 'invite') inviteFriend(u);
    if (a === 'block') {
      if (confirm(`Block ${u}? They won't be able to add you, invite you or be matched with you.`)) Acc.blockPlayer(u).then(() => { loadBlocks(); done(`${u} is blocked.`); }).catch((x) => say(x.message, true));
      else b.disabled = false;
    }
    if (a === 'unblock') Acc.unblockPlayer(u).then(() => { loadBlocks(); done(`${u} is unblocked.`); }).catch((x) => say(x.message, true));
  }));
}
/** Host a game in the chosen mode and send its code to a friend. */
function inviteFriend(username) {
  friendsOpen = false;
  const mode = ui.gameMode, code = makeCode();
  netHost(mode, code);
  ui.lobbyOpen = true;
  renderLobby();
  modal.classList.remove('hidden');
  Acc.invite(username, code, mode)
    .then(() => { ui.flashLobby = `Invite sent to ${username}. The game starts when they join.`; if (ui.lobbyOpen) renderLobby(); })
    .catch((x) => { ui.flashLobby = x.message; if (ui.lobbyOpen) renderLobby(); });
}
function showInvite(inv) {
  if (seenInvites.has(inv.id) || ui.online) return;
  seenInvites.add(inv.id);
  const t = $('toast');
  t.innerHTML = `<div class="toast-text">${I.people}<span><b>${esc(inv.from)}</b> invited you to play <b>${esc(modeInfo(inv.mode).name)}</b>.</span></div>
    <div class="btn-row"><button class="btn primary" data-t="join">Join</button><button class="btn" data-t="no">Not now</button></div>`;
  t.classList.remove('hidden');
  sound('reveal');
  t.querySelector('[data-t="join"]').onclick = () => {
    t.classList.add('hidden');
    Acc.inviteDone(inv.id);
    ui.lobbyOpen = true;
    modal.classList.remove('hidden');
    netJoin(inv.code);
    renderLobby();
  };
  t.querySelector('[data-t="no"]').onclick = () => { t.classList.add('hidden'); Acc.inviteDone(inv.id); };
}
// Every 20 seconds: tell the server you're online and pick up invites; refresh the friends list now and then.
let pings = 0;
setInterval(() => {
  if (!Acc.me()) return;
  Acc.ping().then((invites) => (invites || []).forEach(showInvite));
  if (++pings % 3 === 0 || friendsOpen) refreshFriendsBadge();
}, 20000);
setTimeout(() => { if (Acc.me()) Acc.ping().then((invites) => (invites || []).forEach(showInvite)); }, 3000);
modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) friendsOpen = false; }, true);

// ---------------------------------------------------------------- sidebar
$('logo-mark').innerHTML = pieceSVG('N', 'w').replace(/#ffffff/g, '#81b64c').replace(/#302e2c/g, '#1e2a14');
$('nav-ic-play').innerHTML = pieceSVG('P', 'w');
$('nav-ic-new').innerHTML = I.plus;
$('nav-ic-home').innerHTML = I.home;
$('nav-ic-ach').innerHTML = I.trophy;
$('nav-ic-friends').innerHTML = I.people;
$('nav-ic-online').innerHTML = I.globe;
$('nav-ic-rules').innerHTML = I.book;
$('nav-ic-fly').innerHTML = I.fly;
document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => {
  const n = b.dataset.nav;
  if (n === 'home') showHome();
  if (n === 'play') showGame();
  if (n === 'new') openNewGame();
  if (n === 'online') openLobby();
  if (n === 'rules') openRules();
  if (n === 'friends') openFriends();
  if (n === 'fly') openFly();
  if (n === 'achievements') openAchievements();
}));
function renderSound() {
  $('sound-ic').innerHTML = ui.sound ? I.soundOn : I.soundOff;
  $('sound-label').textContent = ui.sound ? 'Sound on' : 'Sound off';
}
$('sound-toggle').addEventListener('click', () => { ui.sound = !ui.sound; store.set('sound', ui.sound); renderSound(); if (ui.sound) sound('move'); });
renderSound();
$('account-btn').addEventListener('click', () => openAccount());
Acc.onChange(() => { loadBlocks(); syncAchievements(); refreshFriendsBadge(); renderAccountBtn(); if (ui.lobbyOpen) renderLobby(); if (homeOn()) renderHomeAccount(); });
renderAccountBtn();
Acc.init();
window.addEventListener('beforeunload', () => { try { if (ui.net && ui.net.peer) ui.net.peer.destroy(); } catch { /* ignore */ } });

// Expose for debugging / automated checks.
window.__tg = { E, get G() { return G; }, ui };

render();
// Opening an invite link (?join=CODE) jumps straight into that game.
const joinCode = (new URLSearchParams(location.search).get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (joinCode.length === 5 && netAvailable()) {
  history.replaceState(null, '', location.pathname);
  ui.lobbyOpen = true;
  modal.classList.remove('hidden');
  netJoin(joinCode);
  renderLobby();
} else {
  showHome();
  offerRejoin();
}
})();
