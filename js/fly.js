(function () {
// The Fly: a small living creature that starts out knowing nothing about chess and learns only from its teacher.
// Its brain follows the fruit fly's learning circuit (wiring numbers from Virtual Fly Brain, see fly-data.js):
//   optic lobes see a move -> ~5% of 2,000 Kenyon cells fire -> output neurons vote "go" or "stay away".
//   Sugar releases dopamine from the PAM cells, which weakens the "stay away" links that were just active;
//   a zap releases it from the PPL1 cells, which weakens the "go" links. Nothing else ever changes the brain.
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
};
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
  const k = E.kingSq(b, foe);
  if (k >= 0 && E.inCheck(b, foe)) {
    add('LO', 'check', 1.4, 'check');
    if (!s.twists.mines) try { const t = structuredClone({ ...s, snaps: [], history: s.history.slice(-2) }); E.makeMove(t, { ...m, promo: m.promo || undefined }); if (t.result && t.result.winner === me) add('LO', 'mate', 6, 'mate'); } catch { /* can't tell */ }
  }
  // lobula plate: looming danger
  if (net <= -1) { add('LOP', 'lose', 3, net <= -2 ? 'losebig' : 'lose'); if (net <= -2) add('LOP', 'lose big', 2.4); } else if (!risk) add('LOP', 'safe', 0.8);
  if (!stays && !risk && atRisk(s.board, m.from) >= 1) add('LOP', 'flee', 2.4, 'flee');
  let worst = 0, scare = 0;
  for (let i = 0; i < 64; i++) { const q = b[i]; if (!q || i === at) continue; if (q.owner === me) worst = Math.max(worst, atRisk(b, i)); }
  if (worst >= 2) add('LOP', 'exposed', 2, 'exposed');
  if (!stays && !risk) for (let i = 0; i < 64; i++) { const q = b[i]; if (q && q.owner === foe && q.type !== 'K' && VAL(q.shown || q.type) >= 3 && E.attackers(b, i, me).includes(at)) { scare = 1; break; } }
  if (scare) add('LO', 'threat', 1.2, 'threat');
  return { senses: out, tags };
}

// ---------------------------------------------------------------- the fly's life
const KEY = 'tg.fly', HOUR = 36e5;
const b64 = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 4096) t += String.fromCharCode(...u8.subarray(i, i + 4096)); return btoa(t); };
const newLife = () => ({ v: 1, name: 'The Fly', born: Date.now(), at: Date.now(), hunger: 0.45, energy: 0.9, mood: 0.1, fear: 0, asleep: false, good: 0, bad: 0, recent: [], fresh: [], slept: 0, games: { win: 0, loss: 0, draw: 0 } });
let life = null, lastMove = null, lastAct = null, saveTimer = null;
const listeners = new Set();
const tell = (what, data) => listeners.forEach((f) => { try { f(what, data); } catch (e) { console.error(e); } });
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
      if (bin.length === KC * MBON.length) { for (let i = 0; i < bin.length; i++) w[Math.floor(i / KC)][i % KC] = bin.charCodeAt(i) / 255; Object.assign(life, d); }
    }
  } catch { /* start fresh */ }
}
/** Time passes: it gets hungry and tired, fear fades, and sleep refreshes it. Works for any gap, so it lives on while you're away. */
function tick() {
  const now = Date.now(), dt = Math.max(0, now - life.at) / HOUR; life.at = now;
  const away = dt > 0.3;
  if (away) { // it looked after itself: napped, went over its lessons, and got hungry
    const n = life.fresh.length; while (life.fresh.length) rehearse(1);
    life.asleep = false; life.energy = 1; life.hunger = clamp(life.hunger + dt / 9, 0, 1); life.fear = 0; life.mood *= 0.5;
    life.awayNote = n ? `While you were away I slept, and dreamt about ${n} lesson${n === 1 ? '' : 's'}.` : 'You were gone a while. I had a nap.';
    save();
  } else {
    life.hunger = clamp(life.hunger + dt / 3);
    life.energy = clamp(life.energy + (life.asleep ? dt * 12 : -dt / 2.5));
    life.fear = clamp(life.fear - dt * 20);
    life.mood += (0.1 - life.hunger * 0.4 - life.mood) * Math.min(1, dt * 4);
    if (life.asleep && life.energy >= 1 && !life.fresh.length) wake();
  }
}
function wake() { if (life.asleep) { life.asleep = false; tell('wake'); } }
/** Asleep, the brain plays the day's lessons again and they sink in deeper. */
function rehearse(n) { for (let i = 0; i < n && life.fresh.length; i++) { const [kcs, sign] = life.fresh.shift(); dopamine(kcs, sign, 0.3 * surprise(kcs, sign)); life.slept++; if (life.asleep) tell('dream', { kcs, sign }); } }

const STAGES = [[0, 'Newborn'], [8, 'Curious'], [25, 'Learner'], [60, 'Clever'], [120, 'Sharp'], [250, 'Brilliant'], [500, 'Genius']];
const lessons = () => life.good + life.bad;
const stage = () => STAGES.filter(([n]) => lessons() >= n).pop()[1];
const nextStage = () => STAGES.find(([n]) => lessons() < n) || null;

// ---------------------------------------------------------------- thinking and choosing
function setup(s, c) { Bot.setup(s, c); }
function acceptsDraw(s) { return Bot.acceptsDraw(s); }
const seenBy = { gid: null, lastId: null };
function softPick(list, sharp) {
  const top = Math.max(...list.map((x) => x.value)), p = list.map((x) => Math.exp((x.value - top) * sharp)), sum = p.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum; for (let i = 0; i < list.length; i++) { r -= p[i]; if (r <= 0) return list[i]; } return list[list.length - 1];
}
/** Its next action. Every legal move is looked at, each one lights up its own set of memory cells, and they vote. */
function chooseAction(s) {
  if (!life) load();
  tick(); wake();
  const me = s.turn, list = [];
  if (s.ply < 2) seenBy.lastId = null;
  const extra = s.twists.powers || s.twists.gambler || s.twists.swap || s.twists.traitor ? Bot.chooseAction(s) : null;
  if (extra && (extra.type !== 'move' || extra.move.traitor)) { // twists (powers, swaps, purchases): it just tries things
    const kcs = kenyon([['BODY', 'try ' + (extra.type === 'move' ? 'traitor' : extra.type), 3]]);
    lastMove = { kcs, value: valueOf(kcs), tags: [], taught: 0, what: { power: 'use a power', swap: 'swap two pieces', buy: 'buy a piece', move: 'use the traitor' }[extra.type], ply: s.ply };
    tell('think', lastMove);
    return extra;
  }
  s.board.forEach((p, i) => {
    if (!p || p.owner !== me) return;
    for (const m of E.legalMoves(s, i)) for (const promo of m.promo ? E.promoOptions(s, me) : [undefined]) {
      const mv = { ...m, promo }, { senses, tags } = senseMove(s, mv, me, seenBy), x = feel(senses);
      list.push({ m: mv, tags, kcs: x.kcs, force: x.force, raw: x.value, value: x.value * x.force, id: p.id, type: p.type });
    }
  });
  if (!list.length) return Bot.chooseAction(s);
  // A tired or frightened fly is less careful; a taught one trusts its feelings more.
  const sharp = (16 + Math.min(34, lessons() / 4)) * (0.55 + 0.45 * Math.min(1, life.energy * 2)) * (1 - 0.35 * life.fear);
  const pick = softPick(list, sharp);
  seenBy.lastId = pick.id;
  const top = []; // the moves it was torn between, one line each
  for (const x of [pick, ...list.slice().sort((a, b) => b.value - a.value)]) { if (top.length < 3 && !top.some((y) => y.m.from === x.m.from && y.m.to === x.m.to)) top.push(x); }
  const label = (x) => ({ text: `${x.type === 'P' ? '' : x.type}${E.sqName(x.m.to)}`, value: clamp(x.value, -1, 1), tags: x.tags });
  lastMove = { kcs: pick.kcs, value: pick.raw, force: pick.force, tags: pick.tags, taught: 0, what: label(pick).text, options: top.map(label), looked: list.length, ply: s.ply };
  life.energy = clamp(life.energy - 0.004);
  tell('think', lastMove); saveSoon();
  const m = pick.m;
  return { type: 'move', move: { from: m.from, to: m.to, promo: m.promo, shoot: m.shoot || undefined, act: m.act || undefined, capSq: m.capSq != null ? m.capSq : undefined } };
}

// ---------------------------------------------------------------- teaching
/** Reward (1) or punish (-1) the last chess move ('move') or the last thing it did at home ('act'). */
function teach(kind, sign) {
  tick();
  const x = kind === 'act' ? lastAct : lastMove;
  if (!x || x.taught) return null;
  x.taught = sign;
  // Like real flies: sugar teaches best when hungry, and a surprise teaches more than something already known.
  const hungry = sign > 0 ? 0.75 + 0.5 * life.hunger : 1;
  const before = x.value;
  dopamine(x.kcs, sign, surprise(x.kcs, sign) * hungry);
  x.value = valueOf(x.kcs);
  life.fresh.push([x.kcs, sign]); if (life.fresh.length > 40) life.fresh.shift();
  if (kind !== 'act') { life.recent.push(sign); if (life.recent.length > 20) life.recent.shift(); }
  if (sign > 0) { life.good++; life.hunger = clamp(life.hunger - 0.06); life.mood = clamp(life.mood + 0.3, -1, 1); life.fear = clamp(life.fear - 0.2); }
  else { life.bad++; life.mood = clamp(life.mood - 0.3, -1, 1); life.fear = clamp(life.fear + 0.3); }
  saveSoon();
  const out = { kind, sign, before, after: x.value, force: x.force || 1, tags: x.tags, what: x.what, kcs: x.kcs };
  tell('taught', out);
  return out;
}
/** What it likes and fears: how much each idea changes its feeling about an ordinary move. */
const IDEAS = [
  ['Taking a free piece', [['LO', 'prey N', 1.2], ['LO', 'win', 3], ['LO', 'win big', 2]]], ['Giving a piece away', [['LOP', 'lose', 3], ['LOP', 'lose big', 2.4]]],
  ['Saving a piece in danger', [['LOP', 'flee', 2.4]]], ['Leaving a piece in danger', [['LOP', 'exposed', 2]]], ['Bringing out new pieces', [['ME', 'develop', 2]]],
  ['Castling', [['ME', 'castle', 3.5]]], ['Walking the king around', [['ME', 'kingwalk', 2.2]]], ['Giving check', [['LO', 'check', 1.4]]],
];
const beliefs = () => IDEAS.map(([name, senses]) => ({ name, value: ['P', 'N', 'B', 'Q'].reduce((a, t) => a + feel([['ME', 'piece ' + t, 1], ['ME', 'middle ring', 0.5], ['ME', 'mid', 0.5], ['ME', 'forward', 0.5], ...senses]).felt, 0) / 4 }));

// ---------------------------------------------------------------- living: what it does when it isn't playing
const ACTS = {
  walk: { say: ['Off for a walk.', 'What is over there?'], what: 'went for a walk', secs: 7 },
  groom: { say: ['Clean legs, clear mind.', 'Must wash my face.'], what: 'cleaned itself', secs: 6 },
  fly: { say: ['Bzzzzzz!', 'Look, no feet!'], what: 'flew a lap', secs: 5 },
  dance: { say: ['Left wing, right wing!', 'This is my dance.'], what: 'did a dance', secs: 5 },
  glass: { say: ['Bonk. Why is the air hard?', 'Bonk. Bonk. Bonk.'], what: 'bumped its head on the glass', secs: 5 },
  stare: { say: ['I can see you. 760 times per eye.', 'You are very big.'], what: 'stared at you', secs: 5 },
  nap: { say: ['Zzz…'], what: 'took a nap', secs: 20 },
  eat: { say: ['Mmm. Sugar.'], what: 'ate the sugar', secs: 5 },
};
let food = 0;
const feeling = () => (life.asleep ? 'asleep' : life.fear > 0.45 ? 'scared' : life.hunger > 0.75 ? 'hungry' : life.energy < 0.25 ? 'sleepy' : life.mood > 0.3 ? 'happy' : life.mood < -0.35 ? 'sad' : 'calm');
/** Pick something to do: body needs push it, taught likes and dislikes steer it, and a bit of chance. */
function nextAct() {
  tick();
  const h = new Date().getHours(), night = h >= 22 || h < 7, urge = { walk: 0.5, groom: 0.3, fly: 0.3 + life.mood * 0.4, dance: life.mood * 1.2 - 0.2, glass: 0.2 + life.fear, stare: 0, nap: (1 - life.energy) * 3.4 - (night ? 0.9 : 1.9), eat: food ? 1 + life.hunger * 4 : -99 };
  const list = Object.keys(ACTS).map((id) => { const kcs = kenyon([['BODY', 'do ' + id, 3], ['BODY', 'feel ' + feeling(), 0.4]]), value = valueOf(kcs); return { id, kcs, felt: value, value: urge[id] + value * 5 }; });
  const x = softPick(list, 1.6), a = ACTS[x.id];
  if (x.id === 'nap') { life.asleep = true; tell('sleep'); }
  if (x.id === 'eat') { food = Math.max(0, food - 1); life.hunger = clamp(life.hunger - 0.35); life.mood = clamp(life.mood + 0.15, -1, 1); }
  lastAct = { id: x.id, kcs: x.kcs, value: x.felt, tags: [], taught: 0, what: a.what, secs: a.secs, say: a.say[Math.floor(Math.random() * a.say.length)] };
  saveSoon(); tell('act', lastAct);
  return lastAct;
}
function result(outcome) { life.games[outcome]++; life.mood = clamp(life.mood + (outcome === 'win' ? 0.5 : outcome === 'loss' ? -0.2 : 0), -1, 1); save(); tell('result', outcome); }
function reset() { const name = life.name; w = blank(); life = newLife(); life.name = name; lastMove = lastAct = null; food = 0; save(); tell('reset'); }

load();
globalThis.TGFly = {
  get NAME() { return life.name; }, setup, chooseAction, acceptsDraw, teach, nextAct, beliefs, result, reset, tick, wake, rehearse, feeling, stage, nextStage, lessons, votes, valueOf, save, SEES, MBON, KC, ACTIVE, kcType,
  get life() { return life; }, get lastMove() { return lastMove; }, get lastAct() { return lastAct; }, feed() { food = Math.min(3, food + 1); wake(); tell('food'); }, get food() { return food; },
  rename(n) { life.name = String(n).trim().slice(0, 16) || 'The Fly'; save(); tell('name'); },
  newGame() { lastMove = null; seenBy.lastId = null; }, on(f) { listeners.add(f); return () => listeners.delete(f); },
  _internal: { kenyon, senseMove, dopamine, load },
};
})();
