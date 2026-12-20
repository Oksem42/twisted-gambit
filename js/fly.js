(function () {
// The Fly: a small living creature that starts out knowing nothing about chess and learns only from its teacher and its results.
// Its brain follows the fruit fly's learning circuit (wiring numbers from Virtual Fly Brain, see fly-data.js):
//   optic lobes see a move -> ~5% of 2,000 Kenyon cells fire -> output neurons vote "go" or "stay away".
//   Sugar releases dopamine from the PAM cells, which weakens the "stay away" links that were just active;
//   a zap releases it from the PPL1 cells, which weakens the "go" links. Winning or losing a game does the same, more gently, to
//   the moves that led there. Nothing else ever changes the brain.
const E = globalThis.TGEngine, Bot = globalThis.TGBot, D = globalThis.TGFlyData;

const rngFrom = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- the wiring (the same in every fly)
// Input cells by brain region: medulla (what and where), lobula (targets), lobula plate (danger), body state.
const BLOCK = { ME: [0, 50], LO: [50, 60], LOP: [110, 50], BODY: [160, 30] };
const PN = 190, KC = 2000, CLAWS = 6, ACTIVE = 100;
const KC_TYPES = [['γ', 922], ['α/β', 809], ["α'/β'", 269]]; // in proportion to the real counts
const MBON = D.WIRING.map(([n, zone, sign, share]) => ({ name: 'MBON' + String(n).padStart(2, '0'), zone, sign, share: [share[1], share[0], share[2]] }));
const SPEED = (m) => (/γ/.test(m.zone) ? 0.5 : /'/.test(m.zone) ? 0.38 : 0.24); // gamma lobe learns fast, the alpha/beta lobes slowly
const kcType = new Uint8Array(KC), claws = new Uint8Array(KC * CLAWS), link = MBON.map(() => new Float32Array(KC)), quirk = new Float32Array(KC);
{
  const r = rngFrom(101567);
  let t = 0, left = KC_TYPES[0][1];
  for (let k = 0; k < KC; k++) {
    if (!left) left = KC_TYPES[++t][1];
    left--; kcType[k] = t; quirk[k] = r() * 0.01;
    for (let c = 0; c < CLAWS; c++) claws[k * CLAWS + c] = Math.floor(r() * PN);
    MBON.forEach((m, j) => { const [p, syn] = m.share[t]; link[j][k] = r() < p ? syn : 0; });
  }
}
const pnCache = new Map();
function cellsFor(region, token) {
  const key = region + ':' + token;
  let a = pnCache.get(key);
  if (!a) { const [from, n] = BLOCK[region], r = rngFrom(hash(key)); a = []; while (a.length < 4) { const x = from + Math.floor(r() * n); if (!a.includes(x)) a.push(x); } pnCache.set(key, a); }
  return a;
}
/** Which Kenyon cells fire for what it senses. Like the real APL neuron, only the most excited ~5% get through. */
const pn = new Float32Array(PN), drive = new Float32Array(KC), order = new Uint16Array(KC);
function kenyon(senses) {
  pn.fill(0);
  for (const [region, token, gain] of senses) for (const c of cellsFor(region, token)) pn[c] += gain;
  for (let k = 0; k < KC; k++) { let x = quirk[k]; for (let c = k * CLAWS, e = c + CLAWS; c < e; c++) x += pn[claws[c]]; drive[k] = x; order[k] = k; }
  const on = Array.from(order.sort((a, b) => drive[b] - drive[a]).subarray(0, ACTIVE));
  let sum = 0; for (const k of on) sum += drive[k];
  force = clamp(sum / ACTIVE / 5, 0.35, 2.2); // stronger signals make the cells fire harder, so big things feel bigger
  return on;
}
let force = 1;

// ---------------------------------------------------------------- what this fly has learnt (the only part that changes)
let w = null; // one weight per Kenyon cell -> output neuron link, 1 = untouched
const blank = () => MBON.map(() => new Float32Array(KC).fill(1));
function votes(kcs) {
  return MBON.map((m, j) => { let a = 0, n = 0; const L = link[j], W = w[j]; for (const k of kcs) { a += L[k] * W[k]; n += L[k]; } return n ? a / n : 1; });
}
function valueOf(kcs) {
  const v = votes(kcs); let go = 0, no = 0, ng = 0, nn = 0;
  MBON.forEach((m, j) => { if (m.sign > 0) { go += v[j]; ng++; } else { no += v[j]; nn++; } });
  return go / ng - no / nn; // -1 (terrified) .. 1 (loves it)
}
/** How a set of senses feels: the cells that fire, what they vote, and that vote scaled by how hard they fire. */
function feel(senses) { const kcs = kenyon(senses), f = force, value = valueOf(kcs); return { kcs, force: f, value, felt: clamp(value * f, -1, 1) }; }
function dopamine(kcs, sign, strength) {
  MBON.forEach((m, j) => {
    const rate = clamp(SPEED(m) * strength * 0.8, 0, 0.9), W = w[j];
    if (m.sign !== sign) for (const k of kcs) W[k] *= 1 - rate; // sugar quiets "stay away", a zap quiets "go"
    else for (const k of kcs) W[k] += (1 - W[k]) * rate * 0.25; // and the opposite side recovers
  });
}
/** Dopamine cells fire for what wasn't expected: a lesson it already knows changes little. */
const surprise = (kcs, sign) => clamp((0.7 - sign * valueOf(kcs)) / 0.7, 0.03, 1.8);

// ---------------------------------------------------------------- seeing a chess move
const VAL = (t) => (t === 'K' ? 50 : E.PIECE_VALUE[t] || 0);
/** What the owner stands to lose on this square, roughly (cheapest attacker against defenders). */
function atRisk(board, i) {
  const p = board[i]; if (!p || p.type === 'K') return 0;
  const att = E.attackers(board, i, E.other(p.owner)); if (!att.length) return 0;
  const def = E.attackers(board, i, p.owner), v = VAL(p.type);
  const cheapest = Math.min(...att.map((a) => VAL((board[a] || {}).type)));
  if (!def.length) return v;
  return Math.max(0, v - cheapest);
}
function afterBoard(s, m) {
  const b = s.board.slice(), p = { ...b[m.from] };
  if (m.act === 'net') return b;
  if (m.act === 'throw') { b[m.dest] = b[m.to]; b[m.to] = null; return b; }
  if (m.shoot) { b[m.to] = null; return b; }
  if (m.ep) b[E.sq(E.fileOf(m.to), E.rankOf(m.from))] = null;
  if (m.capSq != null) b[m.capSq] = null;
  if (m.promo) { const k = E.KINDS[m.promo]; p.type = k ? k.base : m.promo; if (k) p.kind = m.promo; else delete p.kind; }
  b[m.from] = null; b[m.to] = p;
  if (m.castle) { const h = E.rankOf(m.from), [a, z] = m.castle === 'K' ? [7, 5] : [0, 3]; b[E.sq(z, h)] = b[E.sq(a, h)]; b[E.sq(a, h)] = null; }
  return b;
}
const SEES = { // sense -> how the fly would put it
  mate: 'checkmate', check: 'giving check', win: 'taking something for free', winbig: 'taking something big', even: 'a fair trade', lose: 'losing a pawn', losebig: 'giving a piece away',
  flee: 'saving a piece in danger', exposed: 'leaving a piece in danger', threat: 'scaring an enemy piece', develop: 'bringing out a new piece', castle: 'castling', kingwalk: 'walking the king around',
  center: 'the middle of the board', edge: 'the edge of the board', again: 'moving the same piece again', promote: 'becoming a bigger piece',
  fork: 'a fork', pin: 'pinning a piece', skewer: 'a skewer', discover: 'a discovered attack', sac: 'a sacrifice', ep: 'en passant', fianchetto: 'a fianchetto',
  allowmate: 'letting them checkmate me', draw: 'ending the game in a draw', repeat: 'repeating a position', trap: 'walking into a trap', passed: 'pushing a passed pawn', openfile: 'a rook on an open file', kingattack: 'attacking the king', queenout: 'bringing the queen out early',
};
const DIRS = { B: [[1, 1], [1, -1], [-1, 1], [-1, -1]], R: [[1, 0], [-1, 0], [0, 1], [0, -1]] }; DIRS.Q = [...DIRS.B, ...DIRS.R];
const seenVal = (q) => VAL(q.type === 'K' ? 'K' : q.shown || q.type); // what an enemy piece looks like it's worth
let before = { board: null, me: null, map: null }; // who attacked each enemy piece before the move (the same for every move it looks at)
function attackedBefore(s, me) {
  if (before.board !== s.board || before.me !== me) {
    const map = new Map(); s.board.forEach((q, i) => { if (q && q.owner !== me && seenVal(q) >= 3) map.set(i, E.attackers(s.board, i, me)); });
    before = { board: s.board, me, map };
  }
  return before.map;
}
const snap = (s) => structuredClone({ ...s, snaps: [], history: s.history.slice(-2) });
/** After this move, can the other side checkmate straight away? (Only checks can mate, so only those are tried.) */
/** The game as it would be after this move (null if it can't tell). */
function future(s, m) { try { const t = snap(s); E.makeMove(t, { ...m, promo: m.promo || undefined }); return t; } catch { return null; } }
function opensMate(s, m, me) { const t = future(s, m); return !!t && mateNext(t, me); }
function mateNext(t, me) {
  if (t.result || t.turn === me) return false; // the game ended, or it's a bonus move
  const foe = t.turn;
  for (let i = 0; i < 64; i++) {
    const p = t.board[i]; if (!p || p.owner !== foe) continue;
    for (const r of E.legalMoves(t, i)) {
      const r1 = { ...r, promo: r.promo ? 'Q' : undefined };
      let b; try { b = afterBoard(t, r1); } catch { continue; }
      if (!E.inCheck(b, me)) continue;
      try { const u = snap(t); E.makeMove(u, r1); if (u.result && u.result.winner === foe) return true; } catch { /* can't tell */ }
    }
  }
  return false;
}
/** Looking two moves ahead: after this move, is there a reply that wins something whatever it does next
    (a fork, a double attack, a check that also attacks) or that mates whatever it does next? */
function findTrap(s, m, me) {
  let t; try { t = snap(s); E.makeMove(t, { ...m, promo: m.promo || undefined }); } catch { return null; }
  if (t.result || t.turn === me) return null;
  const foe = t.turn; let found = null;
  for (let i = 0; i < 64; i++) {
    const p = t.board[i]; if (!p || p.owner !== foe) continue;
    for (const r of E.legalMoves(t, i)) {
      const r1 = { ...r, promo: r.promo ? 'Q' : undefined };
      let b; try { b = afterBoard(t, r1); } catch { continue; }
      const check = E.inCheck(b, me);
      let threats = 0; for (let j = 0; j < 64; j++) { const q = b[j]; if (q && q.owner === me && atRisk(b, j) >= 2) threats++; }
      if (!check && threats < 2) continue; // one threat can just be answered; only checks and double attacks trap
      let u; try { u = snap(t); E.makeMove(u, r1); } catch { continue; }
      if (u.result || u.turn !== me) continue;
      let best = Infinity, lose = null, mates = check, any = false;
      scan: for (let j = 0; j < 64; j++) {
        const q = u.board[j]; if (!q || q.owner !== me) continue;
        for (const m2 of E.legalMoves(u, j)) {
          const m3 = { ...m2, promo: m2.promo ? 'Q' : undefined }; any = true;
          let b2; try { b2 = afterBoard(u, m3); } catch { continue; }
          const cs = m3.ep ? E.sq(E.fileOf(m3.to), E.rankOf(m3.from)) : m3.capSq != null ? m3.capSq : m3.to, prey = !m3.act && u.board[cs] && u.board[cs].owner === foe ? u.board[cs] : null;
          let worst = 0, at = -1; for (let k = 0; k < 64; k++) { const z = b2[k]; if (z && z.owner === me) { const v = atRisk(b2, k); if (v > worst) { worst = v; at = k; } } }
          const h = worst - (prey ? VAL(prey.shown || prey.type) : 0) - (m3.promo ? 8 : 0);
          if (h < best) { best = h; lose = at >= 0 ? b2[at] : null; }
          if (mates && !opensMate(u, m3, me)) mates = false;
          if (best < 2 && !mates) break scan;
        }
      }
      if (!any) continue; // already mate: the one-move check covers that
      if (mates) return { kind: 'mate' };
      if (best >= 2 && (!found || best > found.loss)) found = { kind: 'piece', loss: best, piece: lose ? PIECE_NAME[lose.type] || 'piece' : 'piece' };
    }
  }
  return found;
}
const PIECE_NAME = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
function senseMove(s, m, me, seen) {
  const foe = E.other(me), p = s.board[m.from], b = afterBoard(s, m), out = [], tags = [];
  const add = (region, token, gain, tag) => { out.push([region, token, gain]); if (tag) tags.push(tag); };
  const type = p.type, early = s.ply < 20, capSq = m.ep ? E.sq(E.fileOf(m.to), E.rankOf(m.from)) : m.capSq != null ? m.capSq : m.to;
  const prey = m.act ? null : s.board[capSq] && s.board[capSq].owner === foe ? s.board[capSq] : null;
  const gain = prey ? VAL(prey.shown || prey.type) : 0, stays = m.shoot || m.act, at = stays ? m.from : m.to;
  const risk = atRisk(b, at), net = gain + (m.promo ? VAL(b[m.to].type) - 1 : 0) - risk;
  // medulla: what is moving, and where
  add('ME', 'piece ' + type, 1);
  const f = E.fileOf(m.to), r = E.rankOf(m.to), ring = Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5));
  if (ring < 1) add('ME', 'center', 1.2, 'center'); else if (ring > 3) add('ME', 'edge', 0.8, 'edge'); else add('ME', 'middle ring', 0.5);
  add('ME', early ? 'early' : s.board.filter(Boolean).length > 12 ? 'mid' : 'late', 0.5);
  const home = me === E.W ? 0 : 7;
  if (m.castle) add('ME', 'castle', 3.5, 'castle');
  else if (type === 'K' && !prey && early) add('ME', 'kingwalk', 2.2, 'kingwalk');
  if ((type === 'N' || type === 'B') && E.rankOf(m.from) === home && r !== home) add('ME', 'develop', 2, 'develop');
  else if (early && seen && seen.lastId === p.id) add('ME', 'again', 1.2, 'again');
  const step = (r - E.rankOf(m.from)) * (me === E.W ? 1 : -1);
  add('ME', step > 0 ? 'forward' : step < 0 ? 'back' : 'sideways', 0.5);
  // lobula: prey
  if (prey) { add('LO', 'prey ' + (prey.shown || prey.type), 1.2); if (net >= 1) add('LO', 'win', 3, net >= 3 ? 'winbig' : 'win'); else if (net > -1) add('LO', 'even', 1.6, 'even'); if (net >= 3) add('LO', 'win big', 2); }
  if (m.promo) { add('LO', 'promote', 2.5, 'promote'); add('LO', 'become ' + m.promo, 1.5); }
  const k = E.kingSq(b, foe), fut = s.twists.mines ? null : future(s, m); // played out in its head (not with hidden mines about)
  if (k >= 0 && E.inCheck(b, foe)) {
    add('LO', 'check', 1.4, 'check');
    if (fut && fut.result && fut.result.winner === me) add('LO', 'mate', 6, 'mate');
  }
  // draws: a move that ends the game level (stalemate, threefold repetition, the 50-move rule, too little left to mate),
  // or one that goes back to a position it has already been in (the third time is a draw)
  const draw = fut && fut.result && !fut.result.winner ? fut.result.reason : null;
  const repeat = !!fut && !fut.result && (fut.positions[E.positionKey(fut)] || 0) >= 2;
  if (draw) add('BODY', 'draw', 3, 'draw'); else if (repeat) add('BODY', 'repeat', 2, 'repeat');
  // lobula plate: looming danger
  if (net <= -1) { add('LOP', 'lose', 3, net <= -2 ? 'losebig' : 'lose'); if (net <= -2) add('LOP', 'lose big', 2.4); } else if (!risk) add('LOP', 'safe', 0.8);
  if (!stays && !risk && atRisk(s.board, m.from) >= 1) add('LOP', 'flee', 2.4, 'flee');
  let worst = 0, worstAt = -1, scare = 0;
  for (let i = 0; i < 64; i++) { const q = b[i]; if (!q || i === at || q.owner !== me) continue; const v = atRisk(b, i); if (v > worst) { worst = v; worstAt = i; } }
  if (worst >= 2) add('LOP', 'exposed', 2, 'exposed');
  const opens = !tags.includes('mate') && !!fut && mateNext(fut, me);
  if (opens) add('LOP', 'allowmate', 4, 'allowmate');
  if (!stays && !risk) for (let i = 0; i < 64; i++) { const q = b[i]; if (q && q.owner === foe && q.type !== 'K' && VAL(q.shown || q.type) >= 3 && E.attackers(b, i, me).includes(at)) { scare = 1; break; } }
  if (scare) add('LO', 'threat', 1.2, 'threat');
  // tactics and plans: what a coach would call them
  const mover = b[at], f0 = E.fileOf(m.from), check = tags.includes('check'), plain = mover && !mover.kind && !stays;
  let fork = 0, kingattack = 0, storm = 0;
  if (plain) {
    let hits = 0;
    for (let i = 0; i < 64; i++) { const q = b[i]; if (!q || q.owner !== foe || seenVal(q) < 3) continue; if ((q.type === 'K' || seenVal(q) > VAL(mover.type) || !E.attackers(b, i, foe).length) && E.attackers(b, i, me).includes(at)) hits++; }
    if (hits >= 2) { fork = 1; add('LO', 'fork', 2.4, 'fork'); }
    if (DIRS[mover.type]) {
      let pin = 0, skewer = 0;
      for (const [df, dr] of DIRS[mover.type]) {
        let x = E.fileOf(at) + df, y = E.rankOf(at) + dr, first = null;
        while (x >= 0 && x < 8 && y >= 0 && y < 8) {
          const q = b[E.sq(x, y)];
          if (q) { if (q.owner !== foe) break; if (!first) first = q; else { const v1 = seenVal(first), v2 = seenVal(q); if (first.type !== 'K' && v2 > v1 && (v1 >= 3 || q.type === 'K')) pin = 1; else if (v1 > v2 && v2 >= 3) skewer = 1; break; } }
          x += df; y += dr;
        }
      }
      if (pin) add('LO', 'pin', 2, 'pin');
      if (skewer) add('LO', 'skewer', 2, 'skewer');
    }
    if (k >= 0 && !check) {
      const kf = E.fileOf(k), kr = E.rankOf(k);
      for (let df = -1; df <= 1 && !kingattack; df++) for (let dr = -1; dr <= 1; dr++) { const x = kf + df, y = kr + dr; if ((df || dr) && x >= 0 && x < 8 && y >= 0 && y < 8 && E.attackers(b, E.sq(x, y), me).includes(at)) { kingattack = 1; break; } }
      if (kingattack) add('LO', 'kingattack', 1.6, 'kingattack');
      if (type === 'P' && step > 0 && Math.abs(f - kf) <= 1 && (me === E.W ? r : 7 - r) >= 3) storm = 1;
    }
  }
  let disc = 0;
  if (!m.castle && !stays) for (const [i, was] of attackedBefore(s, me)) { const q = b[i]; if (q && q.owner === foe && E.attackers(b, i, me).some((a) => a !== at && !was.includes(a))) { disc = 1; add('LO', 'discover', 2, 'discover'); break; } }
  if (net <= -2 && (check || fork || disc)) add('LOP', 'sac', 2.2, 'sac');
  if (m.ep) add('ME', 'ep', 2, 'ep');
  if (type === 'B' && !p.kind && E.rankOf(m.from) === home && r === (me === E.W ? 1 : 6) && (f === 1 || f === 6)) add('ME', 'fianchetto', 2, 'fianchetto');
  if (type === 'P' && step > 0) {
    let free = true; const dir = me === E.W ? 1 : -1;
    for (let x = Math.max(0, f - 1); x <= Math.min(7, f + 1) && free; x++) for (let y = r + dir; y >= 0 && y < 8; y += dir) { const q = b[E.sq(x, y)]; if (q && q.owner === foe && q.type === 'P') { free = false; break; } }
    if (free) add('ME', 'passed', 1.8, 'passed');
  }
  if (type === 'R' && !p.kind && !m.castle && f !== f0 && !b.some((q, i) => q && q.owner === me && q.type === 'P' && E.fileOf(i) === f)) add('ME', 'openfile', 1.6, 'openfile');
  if (type === 'Q' && !prey && s.ply < 12) add('ME', 'queenout', 1.6, 'queenout');
  // harm: what this move really costs (material it leaves to be taken, minus what it wins). Letting them mate costs everything.
  const harm = tags.includes('mate') ? -99 : opens ? 40 : Math.max(risk, worst) - gain - (m.promo ? VAL(b[m.to].type) - 1 : 0);
  const hung = opens ? null : worst > risk ? b[worstAt] : risk ? mover : null;
  const feats = { capture: !!prey, safe: !risk, pawn: type === 'P', push: type === 'P' && step > 0, back: step < 0, storm, quiet: !prey && !check && !scare,
    harm, hung: hung ? PIECE_NAME[hung.type] || 'piece' : null, opens, draw, repeat, fut };
  return { senses: out, tags, feats };
}

// ---------------------------------------------------------------- the fly's life
const KEY = 'tg.fly', HOUR = 36e5;
const b64 = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 4096) t += String.fromCharCode(...u8.subarray(i, i + 4096)); return btoa(t); };
const newLife = () => ({ v: 1, name: 'The Fly', born: Date.now(), at: Date.now(), mood: 0.1, fear: 0, good: 0, bad: 0, recent: [], games: { win: 0, loss: 0, draw: 0 }, look: {}, trapZaps: 0, blunders: 0 });
let played = []; // every move it made this game, for when the result comes in
let life = null, lastMove = null, lastAct = null, saveTimer = null;
const listeners = new Set();
let mute = false; // quiet while the dev panel trains it in the background
const tell = (what, data) => !mute && listeners.forEach((f) => { try { f(what, data); } catch (e) { console.error(e); } });
function save() {
  clearTimeout(saveTimer); saveTimer = null;
  const u = new Uint8Array(KC * MBON.length);
  w.forEach((W, j) => { for (let k = 0; k < KC; k++) u[j * KC + k] = Math.round(W[k] * 255); });
  try { localStorage.setItem(KEY, JSON.stringify({ ...life, w: b64(u) })); } catch { /* storage unavailable: it lives until the page closes */ }
}
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(save, 1500); };
function load() {
  w = blank(); life = newLife();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && d.v === 1 && d.w) {
      const bin = atob(d.w); delete d.w;
      if (bin.length === KC * MBON.length) { for (let i = 0; i < bin.length; i++) w[Math.floor(i / KC)][i % KC] = bin.charCodeAt(i) / 255; for (const k of Object.keys(life)) if (k in d) life[k] = d[k]; }
    }
  } catch { /* start fresh */ }
}
/** Time passes: fear fades and its mood settles. */
function tick() {
  const now = Date.now(), dt = Math.max(0, now - life.at) / HOUR; life.at = now;
  life.fear = clamp(life.fear - dt * 20);
  life.mood += (0.1 - life.mood) * Math.min(1, dt * 4);
}

const STAGES = [[0, 'Newborn'], [8, 'Curious'], [25, 'Learner'], [60, 'Clever'], [120, 'Sharp'], [250, 'Brilliant'], [500, 'Genius']];
const lessons = () => life.good + life.bad;
const stage = () => STAGES.filter(([n]) => lessons() >= n).pop()[1];
const nextStage = () => STAGES.find(([n]) => lessons() < n) || null;

// ---------------------------------------------------------------- the coach's game plan (Fly Coach mode)
// It never changes the brain: it only tips the balance when the fly picks a move. Lists: the most played openings and the
// strategies, playing styles and tactics that chess teaching sites list most often.
const L = (t) => t.split(' ');
const PLAN = {
  opening: [
    { id: 'none', name: 'No opening', desc: 'It makes up its own mind from the first move.' },
    { id: 'sicilian', name: 'Sicilian Defence', desc: '1.e4 c5. The most popular answer to 1.e4: Black fights for the centre from the side.', w: L('e2e4 g1f3 d2d4 f3d4 b1c3 f1e2 e1g1'), b: L('c7c5 d7d6 c5d4 g8f6 a7a6 e7e5 f8e7 e8g8') },
    { id: 'ruy', name: 'Ruy Lopez', desc: '1.e4 e5 2.Nf3 Nc6 3.Bb5. Nearly 500 years old and still a top choice: pressure on the knight that guards e5.', w: L('e2e4 g1f3 f1b5 e1g1 f1e1 c2c3 d2d4'), b: L('e7e5 b8c6 a7a6 g8f6 f8e7 b7b5 d7d6 e8g8') },
    { id: 'italian', name: 'Italian Game', desc: '1.e4 e5 2.Nf3 Nc6 3.Bc4. The bishop aims straight at f7, the weakest square.', w: L('e2e4 g1f3 f1c4 c2c3 d2d3 e1g1 f1e1'), b: L('e7e5 b8c6 f8c5 g8f6 d7d6 e8g8 a7a6') },
    { id: 'qgambit', name: "Queen's Gambit", desc: '1.d4 d5 2.c4. White offers a pawn to pull Black away from the centre.', w: L('d2d4 c2c4 b1c3 c1g5 e2e3 g1f3 f1d3'), b: L('d7d5 e7e6 g8f6 f8e7 e8g8 b8d7 c7c6') },
    { id: 'french', name: 'French Defence', desc: '1.e4 e6 2.d4 d5. A solid wall of pawns, then a counter-attack on the centre.', w: L('e2e4 d2d4 b1c3 e4e5 g1f3 f1d3'), b: L('e7e6 d7d5 g8f6 c7c5 b8c6 d8b6') },
    { id: 'caro', name: 'Caro-Kann Defence', desc: '1.e4 c6 2.d4 d5. Very safe: Black gets the light bishop out before locking the pawns.', w: L('e2e4 d2d4 b1c3 c3e4 g1f3 f1d3'), b: L('c7c6 d7d5 d5e4 c8f5 e7e6 b8d7 g8f6') },
    { id: 'kid', name: "King's Indian Defence", desc: '1.d4 Nf6 2.c4 g6. Black lets White build a big centre, then attacks it and the king.', w: L('d2d4 c2c4 b1c3 e2e4 g1f3 f1e2 e1g1'), b: L('g8f6 g7g6 f8g7 d7d6 e8g8 e7e5 b8c6') },
    { id: 'english', name: 'English Opening', desc: '1.c4. A quiet side pawn first, then the bishop on g2 watches the long diagonal.', w: L('c2c4 b1c3 g2g3 f1g2 g1f3 e1g1 d2d3'), b: L('e7e5 g8f6 b8c6 d7d5 f8b4 e8g8') },
    { id: 'london', name: 'London System', desc: '1.d4 and Bf4. The same easy set-up almost every game: d4, Bf4, e3, Nf3, c3, Bd3.', w: L('d2d4 c1f4 e2e3 g1f3 c2c3 f1d3 b1d2 e1g1'), b: L('d7d5 g8f6 c8f5 e7e6 c7c5 b8c6 f8d6 e8g8') },
    { id: 'scandi', name: 'Scandinavian Defence', desc: '1.e4 d5. Black hits the e4 pawn straight away and brings the queen out to take back.', w: L('e2e4 e4d5 b1c3 d2d4 g1f3 f1c4'), b: L('d7d5 d8d5 d5a5 g8f6 c8f5 c7c6 e7e6') },
  ],
  strategy: [
    { id: 'none', name: 'No strategy', desc: 'It follows its own feelings.' },
    { id: 'center', name: 'Control the centre', desc: 'Pieces and pawns on the middle squares.', want: { center: 1.2, develop: 0.4, edge: -0.5 } },
    { id: 'develop', name: 'Develop fast', desc: 'Knights and bishops out before anything else.', want: { develop: 1.4, castle: 0.6, again: -0.6, queenout: -0.7 } },
    { id: 'safety', name: 'King safety first', desc: 'Castle early and keep the king at home.', want: { castle: 2, kingwalk: -1.4, exposed: -0.5 } },
    { id: 'kinghunt', name: 'Attack the king', desc: 'Every piece heads for the enemy king.', want: { kingattack: 1.2, check: 0.8, storm: 0.6, mate: 3 } },
    { id: 'material', name: 'Win material', desc: 'Take whatever it can, keep what it has.', want: { win: 1.4, winbig: 0.6, lose: -1, capture: 0.3 } },
    { id: 'trade', name: 'Trade when ahead', desc: 'Swap pieces off when it has more, keep them when it has less.', want: { tradeAhead: 1.4, tradeBehind: -0.8 } },
    { id: 'storm', name: 'Pawn storm', desc: 'March the pawns at the enemy king.', want: { storm: 1.5, push: 0.4 } },
    { id: 'files', name: 'Rooks on open files', desc: 'Get the rooks onto files with no pawns in the way.', want: { openfile: 1.5, castle: 0.5 } },
    { id: 'protect', name: 'Keep everything protected', desc: 'Never leave a piece hanging.', want: { exposed: -1.2, lose: -1.4, losebig: -0.8, flee: 1, safe: 0.4 } },
    { id: 'promote', name: 'Promote a pawn', desc: 'Push passed pawns until they become queens.', want: { passed: 1.4, promote: 2.5, push: 0.3 } },
  ],
  style: [
    { id: 'none', name: 'Its own style', desc: 'Exactly what you taught it, nothing added.' },
    { id: 'aggressive', name: 'Aggressive', desc: 'Always going forward with threats and checks.', want: { threat: 0.8, check: 0.6, kingattack: 0.6, capture: 0.4, back: -0.6 } },
    { id: 'tactical', name: 'Tactical', desc: 'Looks for forks, pins, skewers and discovered attacks.', want: { fork: 1.3, pin: 1, skewer: 1, discover: 1, check: 0.3 } },
    { id: 'positional', name: 'Positional', desc: 'Slow and clever: good squares, open files, no weaknesses.', want: { center: 0.6, develop: 0.6, openfile: 0.6, edge: -0.4, lose: -0.6 }, sharp: 1.15 },
    { id: 'defensive', name: 'Defensive', desc: 'Soaks up pressure and waits for a mistake.', want: { flee: 0.8, safe: 0.5, exposed: -0.9, lose: -0.9, kingwalk: -0.5, back: 0.2 } },
    { id: 'universal', name: 'All-rounder', desc: 'A bit of everything, like most strong players.', want: { win: 0.3, develop: 0.3, center: 0.3, threat: 0.3, exposed: -0.3 } },
    { id: 'romantic', name: 'Gambiteer', desc: 'Gives away pawns and pieces for a wild attack.', want: { sac: 1.4, check: 0.5, kingattack: 0.5, push: 0.2 } },
    { id: 'counter', name: 'Counter-puncher', desc: 'Lets you come, then hits back hard.', want: { win: 0.7, even: 0.3, threat: 0.4, flee: 0.4, push: -0.2 } },
    { id: 'grinder', name: 'Endgame grinder', desc: 'Trades down and wins slowly with pawns.', want: { tradeAhead: 0.8, even: 0.4, passed: 0.9, promote: 1.5 } },
    { id: 'cautious', name: 'Cautious', desc: 'Safety above everything; quiet moves only.', want: { safe: 0.7, quiet: 0.3, exposed: -1.2, lose: -1.2 }, sharp: 1.2 },
    { id: 'chaos', name: 'Chaos gremlin', desc: 'Unpredictable. Even it doesn’t know what it will do.', want: { edge: 0.3, queenout: 0.5, kingwalk: 0.3 }, sharp: 0.45 },
  ],
  fav: [
    { id: 'none', name: 'No favourite', desc: 'It has no favourite move.' },
    { id: 'fork', name: 'The fork', desc: 'One piece attacks two at once.' },
    { id: 'pin', name: 'The pin', desc: 'A piece can’t move without exposing a bigger one behind it.' },
    { id: 'skewer', name: 'The skewer', desc: 'A big piece is attacked and the one behind it falls.' },
    { id: 'discover', name: 'The discovered attack', desc: 'One piece moves out of the way and another one strikes.' },
    { id: 'check', name: 'Check!', desc: 'It loves putting your king in check.' },
    { id: 'castle', name: 'Castling', desc: 'Tucking the king away behind the rook.' },
    { id: 'sac', name: 'The sacrifice', desc: 'Giving something away for an attack.' },
    { id: 'promote', name: 'Promotion', desc: 'Turning a pawn into a queen.' },
    { id: 'ep', name: 'En passant', desc: 'The sneaky pawn capture.' },
    { id: 'fianchetto', name: 'The fianchetto', desc: 'A bishop on the long diagonal, at b2, g2, b7 or g7.' },
  ],
};
const ORDERS = [
  { id: 'attack', name: 'Attack!', say: 'Attacking!', want: { threat: 1, check: 1, kingattack: 1, capture: 0.6, fork: 1 } },
  { id: 'defend', name: 'Defend!', say: 'Shields up!', want: { flee: 1.5, safe: 0.5, exposed: -1.5, lose: -1.5 } },
  { id: 'king', name: 'Go for the king!', say: 'King hunt!', want: { check: 1.2, kingattack: 1, mate: 4, storm: 0.6 } },
  { id: 'grab', name: 'Take something!', say: 'Grabbing it!', want: { capture: 1, win: 1, winbig: 0.6, lose: -0.6 } },
  { id: 'trade', name: 'Trade pieces!', say: 'Let’s swap!', want: { even: 1.5, capture: 0.4 } },
  { id: 'pawns', name: 'Push pawns!', say: 'Pawns forward!', want: { push: 1, passed: 0.6, promote: 2 } },
  { id: 'castle', name: 'Castle!', say: 'Hiding the king!', want: { castle: 2 } },
  { id: 'develop', name: 'Develop!', say: 'Bringing them out!', want: { develop: 1.5, fianchetto: 0.5, castle: 0.5 } },
];
const planItem = (cat, id) => PLAN[cat].find((x) => x.id === id) || PLAN[cat][0];
const sq2 = (t) => E.sq(t.charCodeAt(0) - 97, +t[1] - 1);
const score = (want, cats) => { let v = 0; for (const k in want) if (cats[k]) v += want[k]; return v; };
/** How much the coach's plan and order tip this move, on top of the fly's own feeling (-1..1). */
function coachBonus(list, s, me, coach) {
  const plan = coach.plan || {}, op = planItem('opening', plan.opening), st = planItem('strategy', plan.strategy), sy = planItem('style', plan.style), fav = planItem('fav', plan.fav);
  const order = coach.order ? (typeof coach.order === 'object' ? coach.order : ORDERS.find((o) => o.id === coach.order)) : null;
  let mat = 0; s.board.forEach((p) => { if (p && p.type !== 'K') mat += (p.owner === me ? 1 : -1) * VAL(p.type); });
  const book = new Map();
  if (op[me] && s.ply < 24) { let first = true; for (const t of op[me]) { const from = sq2(t), p = s.board[from]; if (!p || p.owner !== me) continue; const k = from * 64 + sq2(t.slice(2)); if (list.some((x) => x.m.from * 64 + x.m.to === k)) { book.set(k, first ? 0.6 : 0.15); first = false; } } }
  let best = 0;
  for (const x of list) {
    const cats = { ...x.feats }; for (const t of x.tags) cats[t] = 1;
    if (cats.even) { cats.tradeAhead = mat >= 2 ? 1 : 0; cats.tradeBehind = mat <= -2 ? 1 : 0; }
    let b = 0.1 * (score(st.want || {}, cats) + score(sy.want || {}, cats)) + (fav.id !== 'none' && cats[fav.id] ? 0.25 : 0) + (book.get(x.m.from * 64 + x.m.to) || 0);
    x.ord = order ? (order.piece != null ? (x.m.from === order.piece ? 1 : 0) : score(order.want, cats)) : 0;
    if (x.ord > 0) b += order.piece != null ? 3 : 0.7 + 0.15 * x.ord;
    best = Math.max(best, x.ord); x.bonus = b;
  }
  return { order, obeyed: best > 0, sharp: sy.sharp || 1 };
}

// ---------------------------------------------------------------- thinking and choosing
function setup(s, c) { Bot.setup(s, c); }
function acceptsDraw(s) { return Bot.acceptsDraw(s); }
const seenBy = { gid: null, lastId: null };
function softPick(list, sharp, u = Math.random()) {
  const top = Math.max(...list.map((x) => x.value)), p = list.map((x) => Math.exp((x.value - top) * sharp)), sum = p.reduce((a, b) => a + b, 0);
  let r = u * sum; for (let i = 0; i < list.length; i++) { r -= p[i]; if (r <= 0) return list[i]; } return list[list.length - 1];
}
/** Its next action. Every legal move is looked at, each one lights up its own set of memory cells, and they vote. */
function chooseAction(s, coach) {
  if (!life) load();
  tick();
  const me = s.turn, list = [];
  if (s.ply < 2) seenBy.lastId = null;
  const extra = s.twists.powers || s.twists.gambler || s.twists.swap || s.twists.traitor ? Bot.chooseAction(s) : null;
  if (extra && (extra.type !== 'move' || extra.move.traitor)) { // twists (powers, swaps, purchases): it just tries things
    const kcs = kenyon([['BODY', 'try ' + (extra.type === 'move' ? 'traitor' : extra.type), 3]]);
    lastMove = { kcs, value: valueOf(kcs), tags: [], taught: 0, what: { power: 'use a power', swap: 'swap two pieces', buy: 'buy a piece', move: 'use the traitor' }[extra.type], ply: s.ply };
    played.push(lastMove); tell('think', lastMove);
    return extra;
  }
  s.board.forEach((p, i) => {
    if (!p || p.owner !== me) return;
    for (const m of E.legalMoves(s, i)) {
      const promo = m.promo ? (knightMates(s, m, me) ? 'N' : 'Q') : undefined; // a queen, unless a knight gives checkmate
      const mv = { ...m, promo }, { senses, tags, feats } = senseMove(s, mv, me, seenBy), x = feel(senses);
      list.push({ m: mv, senses, tags, feats, kcs: x.kcs, force: x.force, raw: x.value, value: x.value * x.force, id: p.id, type: p.type });
    }
  });
  if (!list.length) return Bot.chooseAction(s);
  // No draws unless it's losing: a move that ends the game level, or goes back to a position it has already been in
  // (the third time is a draw), is ruled out while a safe move that doesn't is there.
  const lead = standing(s, me), behind = lead <= -3, skipped = [], safe = (x) => !x.feats.draw && !x.feats.opens && x.feats.harm < 2;
  const drop = (bad) => { for (let i = list.length - 1; i >= 0; i--) if (bad(list[i])) skipped.unshift(list.splice(i, 1)[0]); };
  if (!behind) {
    if (list.some((x) => !x.feats.draw && !x.feats.opens)) drop((x) => x.feats.draw);
    if (list.some((x) => safe(x) && !x.feats.repeat)) drop((x) => x.feats.repeat);
  }
  // Closing in: well ahead in an endgame that's going nowhere, it squeezes the enemy king instead of wandering until the 50-move rule.
  if (lead >= 3 && (s.board.filter(Boolean).length <= 10 || s.halfmove >= 20)) {
    let low = 0; for (const x of list) if (safe(x)) { x.drive = closeIn(x, me); low = Math.min(low, x.drive); }
    for (const x of list) if (!safe(x)) x.drive = low - 2; // giving material back always ranks below every safe move
  }
  // A frightened fly is less careful; a taught one trusts its feelings more.
  let sharp = (16 + Math.min(34, lessons() / 4)) * (1 - 0.35 * life.fear), told = null;
  if (coach) { told = coachBonus(list, s, me, coach); sharp *= told.sharp; }
  const pv = (x) => x.value + (coach ? x.bonus : 0) + (x.drive || 0); // what it picks by: its feeling, plus the coach and the closing-in instinct
  // It looks two moves ahead at the few moves it's most tempted by. Seeing a trap only changes its mind once you've zapped it for one.
  const look = (x) => { // returns true if it spotted a trap
    if (x.looked || s.twists.mines) return false; x.looked = true;
    if (x.feats.harm >= 2 || x.feats.opens || x.tags.includes('mate')) return false; // the danger is already plain to see
    const trap = findTrap(s, x.m, me); if (!trap) return false;
    x.trap = trap; x.senses.push(TRAP_SENSE); x.tags.push('trap');
    const y = feel(x.senses); Object.assign(x, { kcs: y.kcs, force: y.force, raw: y.value, value: y.value * y.force });
    return true;
  };
  for (const x of list.slice().sort((a, b) => pv(b) - pv(a)).slice(0, LOOK_AHEAD)) look(x);
  const u = Math.random(), choose = () => { const c = softPick(list.map((x) => ({ ...x, value: pv(x) })), sharp, u); return list.find((x) => x.m === c.m); };
  let pick = choose();
  // It always looks ahead at the move it's about to play. Seeing a trap there only changes its mind if it has learnt to mind traps
  // (the same roll of the dice is used again, so an untaught fly makes the same choice).
  for (let k = 0; k < 4 && look(pick); k++) pick = choose();
  seenBy.lastId = pick.id;
  const top = []; // the moves it was torn between, one line each
  for (const x of [pick, ...list.slice().sort((a, b) => b.value - a.value)]) { if (top.length < 3 && !top.some((y) => y.m.from === x.m.from && y.m.to === x.m.to)) top.push(x); }
  const label = (x) => ({ text: x.m.castle ? (x.m.castle === 'K' ? 'O-O' : 'O-O-O') : `${x.type === 'P' ? '' : x.type}${E.sqName(x.m.to)}`, value: clamp(x.value, -1, 1), tags: x.tags });
  lastMove = { kcs: pick.kcs, value: pick.raw, force: pick.force, tags: pick.tags, taught: 0, what: label(pick).text, options: top.map(label), looked: list.length, ply: s.ply,
    order: told && told.order ? { name: told.order.name || 'that piece', say: told.order.say, ok: told.obeyed, followed: pick.ord > 0 } : null };
  lastMove.blunder = blunderOf(pick, list); lastMove.trap = pick.trap || null;
  if (skipped.length) { const x = skipped.find((y) => y.feats.draw) || skipped[0]; lastMove.noDraw = { what: label(x).text, why: x.feats.draw || 'it would repeat a position, and the third time is a draw', n: skipped.length }; }
  played.push(lastMove); tell('think', lastMove);
  if (lastMove.blunder && CARE.zap && !(pick.ord > 0)) zapBlunder(lastMove); // following the coach's order isn't its own mistake
  saveSoon();
  const m = pick.m;
  return { type: 'move', move: { from: m.from, to: m.to, promo: m.promo, shoot: m.shoot || undefined, act: m.act || undefined, capSq: m.capSq != null ? m.capSq : undefined } };
}

/** Promoting to a knight checkmates (it would rather do that than make a queen). */
function knightMates(s, m, me) {
  if (s.twists.mines || !E.promoOptions(s, me).includes('N')) return false;
  const t = future(s, { ...m, promo: 'N' });
  return !!(t && t.result && t.result.winner === me);
}

// ---------------------------------------------------------------- blunders: punished straight away, with no teacher needed
// A blunder is a move that leaves a piece to be taken (or lets them mate) when another move didn't.
const CARE = { zap: true, strength: 1 }, LOOK_AHEAD = 6;
// Its input cells were picked so they barely overlap the dangers it gets zapped for automatically: it only learns to mind traps from you.
const TRAP_SENSE = ['LOP', 'loss in two', 3];
function blunderOf(pick, list) {
  const h = pick.feats.harm, best = Math.min(...list.map((x) => x.feats.harm));
  if (h < 2 || h - best < 2) return null;
  const mate = pick.feats.opens;
  return { kind: mate ? 'mate' : 'hang', note: mate ? 'That let them checkmate it' : `That left its ${pick.feats.hung || 'piece'} to be taken` };
}
/** Material: its pieces minus what the other side's look like (it can't see through disguises). */
function standing(s, me) { let n = 0; for (const p of s.board) if (p && p.type !== 'K') n += p.owner === me ? E.PIECE_VALUE[p.type] || 0 : -(VAL(p.shown || p.type)); return n; }
/** How much a move closes in on the enemy king: fewer squares for it, own king nearer, it pushed to the edge; pawns and captures
    also reset the 50-move count. */
function closeIn(x, me) {
  const t = x.feats.fut; if (!t || t.result || t.turn === me) return 0;
  const ek = E.kingSq(t.board, t.turn), mk = E.kingSq(t.board, me); if (ek < 0 || mk < 0) return 0;
  if (x.tags.includes('mate')) return 5;
  // the box: every square the enemy king could walk to without stepping onto an attacked square
  const free = (i) => !(t.board[i] && t.board[i].owner === me) && !E.attackers(t.board, i, me).length;
  const seen = new Set([ek]), todo = [ek];
  while (todo.length) { const i = todo.pop(); for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) { const f = E.fileOf(i) + df, r = E.rankOf(i) + dr, j = E.sq(f, r); if ((df || dr) && f >= 0 && f < 8 && r >= 0 && r < 8 && !seen.has(j) && free(j)) { seen.add(j); todo.push(j); } } }
  const room = E.legalMoves(t, ek).length, apart = Math.max(Math.abs(E.fileOf(ek) - E.fileOf(mk)), Math.abs(E.rankOf(ek) - E.rankOf(mk)));
  return -0.06 * seen.size - 0.05 * room - 0.1 * apart + (x.type === 'P' ? 0.25 : 0) + (x.feats.capture ? 0.3 : 0);
}
function zapBlunder(x) {
  const bl = x.blunder, before = x.value;
  dopamine(x.kcs, -1, CARE.strength * (bl.kind === 'mate' ? 1.4 : 1) * surprise(x.kcs, -1)); // the move itself
  // and the danger it ignored, on its own, so the lesson is about the danger and not about every move that looks like this one
  const idea = bl.kind === 'mate' ? [['LOP', 'allowmate', 4]] : [['LOP', 'lose', 3], ['LOP', 'exposed', 2]];
  const k = kenyon(idea); dopamine(k, -1, CARE.strength * 0.6 * surprise(k, -1));
  x.value = valueOf(x.kcs);
  Object.assign(bl, { zapped: true, before, after: x.value });
  life.fear = clamp(life.fear + 0.1); life.blunders = (life.blunders || 0) + 1;
  tell('blunder', { ...bl, kcs: x.kcs, force: x.force || 1, what: x.what });
}

// ---------------------------------------------------------------- teaching
/** Reward (1) or punish (-1) the last chess move ('move') or the last thing it did at home ('act'). */
function teach(kind, sign) {
  tick();
  const x = kind === 'act' ? lastAct : lastMove;
  if (!x || x.taught) return null;
  x.taught = sign;
  const before = x.value;
  dopamine(x.kcs, sign, surprise(x.kcs, sign)); // like real flies, a surprise teaches more than something already known
  if (sign < 0 && x.trap) { life.trapZaps = (life.trapZaps || 0) + 1; const k = kenyon([TRAP_SENSE]); dopamine(k, -1, 0.6 * surprise(k, -1)); } // the trap itself, not just this move
  x.value = valueOf(x.kcs);
  if (kind !== 'act') { life.recent.push(sign); if (life.recent.length > 20) life.recent.shift(); }
  if (sign > 0) { life.good++; life.mood = clamp(life.mood + 0.3, -1, 1); life.fear = clamp(life.fear - 0.2); }
  else { life.bad++; life.mood = clamp(life.mood - 0.3, -1, 1); life.fear = clamp(life.fear + 0.3); }
  saveSoon();
  const out = { kind, sign, before, after: x.value, force: x.force || 1, tags: x.tags, what: x.what, kcs: x.kcs };
  tell('taught', out);
  return out;
}
/** What it likes and fears: how much each idea changes its feeling about an ordinary move. */
const IDEAS = [
  ['Taking a free piece', [['LO', 'prey N', 1.2], ['LO', 'win', 3], ['LO', 'win big', 2]]], ['Giving a piece away', [['LOP', 'lose', 3], ['LOP', 'lose big', 2.4]]],
  ['Saving a piece in danger', [['LOP', 'flee', 2.4]]], ['Leaving a piece in danger', [['LOP', 'exposed', 2]]], ['Letting them checkmate', [['LOP', 'allowmate', 4]]], ['Bringing out new pieces', [['ME', 'develop', 2]]],
  ['Castling', [['ME', 'castle', 3.5]]], ['Walking the king around', [['ME', 'kingwalk', 2.2]]], ['Giving check', [['LO', 'check', 1.4]]],
  ['Forks', [['LO', 'fork', 2.4]], 'Tactics'], ['Pins', [['LO', 'pin', 2]], 'Tactics'], ['Skewers', [['LO', 'skewer', 2]], 'Tactics'], ['Discovered attacks', [['LO', 'discover', 2]], 'Tactics'],
  ['Sacrifices', [['LOP', 'lose', 3], ['LOP', 'sac', 2.2], ['LO', 'check', 1.4]], 'Tactics'], ['Scaring enemy pieces', [['LO', 'threat', 1.2]], 'Tactics'], ['Checkmate', [['LO', 'check', 1.4], ['LO', 'mate', 6]], 'Tactics'], ['Walking into a trap', [['LOP', 'loss in two', 3]], 'Tactics'],
  ['Taking the centre', [['ME', 'center', 1.2]], 'Plans'], ['Fair trades', [['LO', 'prey N', 1.2], ['LO', 'even', 1.6]], 'Plans'], ['Attacking the king', [['LO', 'kingattack', 1.6]], 'Plans'],
  ['Pushing a passed pawn', [['ME', 'piece P', 1], ['ME', 'passed', 1.8]], 'Plans'], ['Promoting a pawn', [['LO', 'promote', 2.5], ['LO', 'become Q', 1.5]], 'Plans'], ['Rooks on open files', [['ME', 'piece R', 1], ['ME', 'openfile', 1.6]], 'Plans'],
  ['Fianchetto', [['ME', 'piece B', 1], ['ME', 'fianchetto', 2]], 'Plans'], ['En passant', [['ME', 'piece P', 1], ['ME', 'ep', 2]], 'Plans'], ['Bringing the queen out early', [['ME', 'piece Q', 1], ['ME', 'queenout', 1.6]], 'Plans'],
];
const beliefs = () => IDEAS.map(([name, senses, group = 'Basics']) => ({ name, group, value: ['P', 'N', 'B', 'Q'].reduce((a, t) => a + feel([['ME', 'piece ' + t, 1], ['ME', 'middle ring', 0.5], ['ME', 'mid', 0.5], ['ME', 'forward', 0.5], ...senses]).felt, 0) / 4 }));

// ---------------------------------------------------------------- living: what it does when it isn't playing
const ACTS = {
  walk: { say: ['Off for a walk.', 'What is over there?'], what: 'went for a walk', secs: 7 },
  groom: { say: ['Clean legs, clear mind.', 'Must wash my face.'], what: 'cleaned itself', secs: 6 },
  fly: { say: ['Bzzzzzz!', 'Look, no feet!'], what: 'flew a lap', secs: 5 },
  dance: { say: ['Left wing, right wing!', 'This is my dance.'], what: 'did a dance', secs: 5 },
  glass: { say: ['Bonk. Why is the air hard?', 'Bonk. Bonk. Bonk.'], what: 'bumped its head on the glass', secs: 5 },
  stare: { say: ['I can see you. 760 times per eye.', 'You are very big.'], what: 'stared at you', secs: 5 },
};
const feeling = () => (life.fear > 0.45 ? 'scared' : life.mood > 0.3 ? 'happy' : life.mood < -0.35 ? 'sad' : 'calm');
/** Pick something to do: its mood pushes it, taught likes and dislikes steer it, and a bit of chance. */
function nextAct() {
  tick();
  const urge = { walk: 0.5, groom: 0.3, fly: 0.3 + life.mood * 0.4, dance: life.mood * 1.2 - 0.2, glass: 0.2 + life.fear, stare: 0 };
  const list = Object.keys(ACTS).map((id) => { const kcs = kenyon([['BODY', 'do ' + id, 3], ['BODY', 'feel ' + feeling(), 0.4]]), value = valueOf(kcs); return { id, kcs, felt: value, value: urge[id] + value * 5 }; });
  const x = softPick(list, 1.6), a = ACTS[x.id];
  lastAct = { id: x.id, kcs: x.kcs, value: x.felt, tags: [], taught: 0, what: a.what, secs: a.secs, say: a.say[Math.floor(Math.random() * a.say.length)] };
  saveSoon(); tell('act', lastAct);
  return lastAct;
}
/** The game is over. A win releases sugar dopamine and a loss shock dopamine for the moves that led there:
    strongest for the last ones, fading towards the opening. Moves you judged yourself keep your verdict. */
const RESULT = { strength: 0.15, fade: 0.9 };
function learnFromResult(outcome) {
  const sign = outcome === 'win' ? 1 : outcome === 'loss' ? -1 : 0, moves = played; played = [];
  if (!sign) return null;
  let n = 0, strength = RESULT.strength; const cells = new Set();
  for (let i = moves.length - 1; i >= 0 && strength > 0.01; i--, strength *= RESULT.fade) {
    const x = moves[i]; if (x.taught) continue;
    dopamine(x.kcs, sign, strength * surprise(x.kcs, sign)); x.value = valueOf(x.kcs); n++;
    for (const k of x.kcs) cells.add(k);
  }
  return n ? { sign, n, kcs: [...cells] } : null;
}
function result(outcome) { const lesson = learnFromResult(outcome); life.games[outcome]++; life.mood = clamp(life.mood + (outcome === 'win' ? 0.5 : outcome === 'loss' ? -0.2 : 0), -1, 1); save(); tell('result', { outcome, lesson }); return lesson; }
function reset() { const name = life.name; w = blank(); life = newLife(); life.name = name; lastMove = lastAct = null; played = []; save(); tell('reset'); }

// ---------------------------------------------------------------- dev panel (unlocked with the secret code)
let backup = null, training = null;
const keepBackup = () => { if (backup == null) { save(); backup = localStorage.getItem(KEY); } };
/** What a teacher who knows chess would say about a move: 1 good, -1 bad, 0 nothing to say. */
function judge(t) {
  const has = (...k) => k.some((x) => t.includes(x));
  if (has('mate', 'winbig')) return 1;
  if (has('allowmate', 'trap', 'losebig', 'lose', 'draw')) return -1;
  if (has('exposed')) return has('win') ? 0 : -1;
  if (has('win', 'flee', 'promote', 'fork')) return 1;
  if (has('kingwalk', 'repeat')) return -1;
  if (has('develop', 'castle')) return 1;
  return 0;
}
/** Play `games` games against Bot v1, Bot v2 or Jules without showing them, learning from each result (and from a teacher, if on). */
const JULES_MS = 150; // how long Jules thinks per move while training (it runs on the page, so it's kept short)
async function train({ games = 10, teacher = true, perGame = 12, vs = 'v1' } = {}, onProgress) {
  if (training) return null;
  const Foe = { v2: globalThis.TGBot2, jules: globalThis.TGJules }[vs] || null; // null = Bot v1
  if (vs !== 'v1' && !Foe) return null;
  const foe = (st) => { let a = null; if (Foe) try { a = Foe.chooseAction(st, { ms: JULES_MS }); } catch { a = null; } return a && a.type === 'move' ? a : Bot.chooseAction(st); };
  keepBackup(); training = { stop: false };
  const keep = { fear: life.fear, mood: life.mood }, sum = { win: 0, loss: 0, draw: 0, decided: 0, rewards: 0, zaps: 0, blunders: 0 };
  const worth = (st, c) => st.board.reduce((a, p) => a + (p && p.type !== 'K' ? (E.PIECE_VALUE[p.type] || 0) * (p.owner === c ? 1 : -1) : 0), 0);
  mute = true;
  try {
    for (let g = 0; g < games && !training.stop; g++) {
      const st = E.newGame({}), me = g % 2 ? E.W : E.B; newGameState(); life.fear = 0;
      let taught = 0, ply = 0;
      for (; ply < 300 && !st.result && !training.stop; ply++) {
        if (st.turn === me) {
          const a = chooseAction(st), x = lastMove;
          if (x.blunder && x.blunder.zapped) sum.blunders++;
          else if (teacher && taught < perGame) { const j = judge(x.tags); if (j) { teach('move', j); taught++; sum[j > 0 ? 'rewards' : 'zaps']++; } }
          life.fear = 0;
          E.makeMove(st, a.move);
        } else E.makeMove(st, foe(st).move);
        if (Foe ? st.turn === me : ply % 12 === 11) await new Promise((res) => setTimeout(res)); // let the page breathe (after every move of a bot that thinks)
      }
      if (training.stop && !st.result) break;
      let out;
      if (st.result) out = !st.result.winner ? 'draw' : st.result.winner === me ? 'win' : 'loss';
      else { const v = worth(st, me); out = v >= 5 ? 'win' : v <= -5 ? 'loss' : 'draw'; sum.decided++; } // a long game: decided on material
      result(out); sum[out]++;
      if (onProgress) onProgress(g + 1, games, sum);
    }
  } finally { mute = false; life.fear = keep.fear; life.mood = keep.mood; training = null; lastMove = null; played = []; save(); tell('dev'); }
  return sum;
}
const newGameState = () => { lastMove = null; played = []; seenBy.lastId = null; };
/** Set how much it likes an idea (-1..1) by giving the matching cells sugar or shocks until it's there. Nearby ideas move a little too. */
function setBelief(name, target) {
  const idea = IDEAS.find(([n]) => n === name); if (!idea) return null;
  keepBackup();
  const pats = ['P', 'N', 'B', 'Q'].map((t) => [['ME', 'piece ' + t, 1], ['ME', 'middle ring', 0.5], ['ME', 'mid', 0.5], ['ME', 'forward', 0.5], ...idea[1]]);
  const now = () => pats.reduce((a, p) => a + feel(p).felt, 0) / 4;
  for (let i = 0; i < 120; i++) {
    const d = target - now(); if (Math.abs(d) < 0.03) break;
    for (const p of pats) dopamine(kenyon(p), d > 0 ? 1 : -1, clamp(Math.abs(d) * 0.6, 0.03, 0.4));
  }
  save(); tell('dev');
  return now();
}
function setStats(o) {
  keepBackup();
  const n = (v, a, b) => (Number.isFinite(+v) ? clamp(Math.round(+v), a, b) : undefined), f = (v, a, b) => (Number.isFinite(+v) ? clamp(+v, a, b) : undefined);
  const put = (obj, k, v) => { if (v !== undefined) obj[k] = v; };
  put(life, 'good', n(o.good, 0, 1e6)); put(life, 'bad', n(o.bad, 0, 1e6)); put(life, 'mood', f(o.mood, -1, 1)); put(life, 'fear', f(o.fear, 0, 1));
  for (const k of ['win', 'loss', 'draw']) put(life.games, k, n(o[k], 0, 1e6));
  save(); tell('dev');
}
function restoreBackup() {
  if (backup == null) return false;
  try { localStorage.setItem(KEY, backup); } catch { return false; }
  load(); newGameState(); backup = null; tell('reset');
  return true;
}

load();
globalThis.TGFly = {
  get NAME() { return life.name; }, setup, chooseAction, acceptsDraw, teach, nextAct, beliefs, result, reset, tick, feeling, stage, nextStage, lessons, votes, valueOf, save, SEES, MBON, KC, ACTIVE, kcType,
  get life() { return life; }, get lastMove() { return lastMove; }, get lastAct() { return lastAct; },
  PLAN, ORDERS, planItem,
  setLook(look) { life.look = { ...look }; save(); tell('look'); },
  card() { return { name: life.name, look: life.look || {}, lessons: lessons() }; },
  rename(n) { life.name = String(n).trim().slice(0, 16) || 'The Fly'; save(); tell('name'); },
  newGame: newGameState, on(f) { listeners.add(f); return () => listeners.delete(f); },
  _internal: { kenyon, senseMove, dopamine, load, CARE, findTrap, standing },
  dev: { train, stop() { if (training) training.stop = true; }, get training() { return !!training; }, setBelief, setStats, restore: restoreBackup, get hasBackup() { return backup != null; }, CARE },
};
})();
