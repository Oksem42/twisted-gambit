(function () {
// Achievements for Gregorious Gambit. Each one is checked from the game state in the player's own browser,
// only in games against a bot or online (never pass & play). Signed-in players' unlocks are saved to their
// account (see supabase-social.sql). Signed out, they're kept in this browser, and move to the first account that signs in.
const I = globalThis.TGIcons;
const COLOR = { w: 'White', b: 'Black' };
const other = (c) => (c === 'w' ? 'b' : 'w');
const mine = (G, me) => G.history.filter((h) => h.color === me);
const lostPieces = (G, me) => [...G.captured.w, ...G.captured.b].filter((x) => x.owner === me).length;

// live: can unlock mid-game. end: checked when the game ends (most need a win).
const LIST = [
  { id: 'undercover', mode: 'hiddenQueen', name: 'Undercover', icon: 'queen', desc: 'Win a Secret Queen game with your secret queen still disguised.',
    end: (c) => c.won && (() => { const f = c.find(c.G.hiddenQueen[c.me]); return f && f.piece.shown === 'P'; })() },
  { id: 'royal_reveal', mode: 'hiddenQueen', name: 'Royal Reveal', icon: 'queen', desc: 'Checkmate with your secret queen.',
    end: (c) => c.won && c.mate && c.G.lastMove && (() => { const p = c.G.board[c.G.lastMove.to]; return p && p.id === c.G.hiddenQueen[c.me]; })() },
  { id: 'mission', mode: 'objective', name: 'Mission Accomplished', icon: 'objective', desc: 'Win a Hidden Objective game by completing your secret objective.',
    end: (c) => c.won && /secret objective/.test(c.G.result.reason) },
  { id: 'switcheroo', mode: 'swap', name: 'Switcheroo', icon: 'swap', desc: 'Win a Secret Swap game after using your swap.',
    end: (c) => c.won && c.G.swapUsed[c.me] },
  { id: 'minesweeper', mode: 'mines', name: 'Minesweeper', icon: 'mine', desc: 'Blow up an enemy queen with one of your mines.',
    live: (c) => c.G.captured[c.me].some((x) => x.by === 'mine' && x.type === 'Q' && x.owner !== c.me) },
  { id: 'oracle', mode: 'prophecy', name: 'Oracle', icon: 'prophecy', desc: 'Make 2 correct prophecies in one game.',
    live: (c) => c.G.history.filter((h) => (h.note || '').includes(`${COLOR[c.me]} predicted this move`)).length >= 2 },
  { id: 'evolution', mode: 'shifter', name: 'Evolution', icon: 'shifter', desc: 'Your shapeshifter becomes a queen.',
    live: (c) => { const f = c.find(c.G.shifter[c.me]); return !!f && f.piece.type === 'Q'; } },
  { id: 'long_shot', mode: 'gambler', name: 'Long Shot', icon: 'wheel', desc: 'Win a capture spin with 25% odds or less.',
    live: (c) => { const s = c.G.lastSpin; return !!s && s.color === c.me && s.won && s.odds <= 0.25; } },
  { id: 'big_spender', mode: 'gambler', name: 'Big Spender', icon: 'coin', desc: 'Buy a queen from the shop.',
    live: (c) => mine(c.G, c.me).some((h) => /^Q@/.test(h.text)) },
  { id: 'slippery', mode: 'powers', name: 'Slippery', icon: 'pw_banana', desc: 'An enemy piece slips on one of your banana peels.',
    live: (c) => c.G.history.some((h) => h.color === other(c.me) && (h.note || '').includes(`slipped on ${COLOR[c.me]}'s peel`)) },
  { id: 'speedrun', name: 'Speedrun', icon: 'bolt', desc: 'Win by checkmate in 15 moves or fewer.', rare: true,
    end: (c) => c.won && c.mate && mine(c.G, c.me).length <= 15 },
  { id: 'photo_finish', name: 'Photo Finish', icon: 'clock', desc: 'Win with less than 5 seconds left on your clock.', rare: true,
    end: (c) => c.won && c.timeLeft < 5000 },
  { id: 'comeback', name: 'Comeback Kid', icon: 'flip', desc: 'Win after being down a queen’s worth of material (9 points).', rare: true,
    end: (c) => c.won && c.maxDeficit >= 9 },
  { id: 'pawn_star', name: 'Pawn Star', icon: 'plus', desc: 'Promote 3 pawns in one game.', rare: true,
    live: (c) => c.G.stats[c.me].promotions >= 3 },
  { id: 'untouchable', name: 'Untouchable', icon: 'lock', desc: 'Win without losing a single piece.', rare: true,
    end: (c) => c.won && lostPieces(c.G, c.me) === 0 },
  { id: 'impossible', name: 'Impossible', icon: 'crown', desc: 'Beat Jules, the strongest bot.', rare: true,
    end: (c) => c.won && c.bot === 'jules' },
];
const byId = Object.fromEntries(LIST.map((a) => [a.id, a]));

// ---------------------------------------------------------------- what this browser has unlocked
const KEY = 'tg.achievements';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage unavailable */ } };
let local = load(), server = {};

/** Everything unlocked, here or on the signed-in account: { id: date }. */
const unlocked = () => ({ ...local, ...server });

/** Check the game; returns the achievements that are newly unlocked. `final` = the game just ended. */
function check(ctx, final, signedIn) {
  const have = unlocked(), fresh = [];
  for (const a of LIST) {
    if (have[a.id]) continue;
    const test = a.live || (final ? a.end : null);
    let ok = false;
    try { ok = !!(test && test(ctx)); } catch { ok = false; }
    if (ok) fresh.push(a);
  }
  if (fresh.length) {
    const now = new Date().toISOString();
    for (const a of fresh) { if (signedIn) server[a.id] = now; else local[a.id] = now; }
    if (!signedIn) save(local);
  }
  return fresh;
}
function setServer(rows) {
  server = Object.fromEntries((rows || []).filter((r) => byId[r.code]).map((r) => [r.code, r.earned_at]));
}

const clearLocal = () => { local = {}; save(local); };

globalThis.TGAch = { LIST, byId, check, unlocked, local: () => local, setServer, clearLocal, icon: (a) => I[a.icon] || I.trophy };
})();
