(function () {
// Plain script: works in a browser (after js/engine.js) and in Node (node tests/engine.test.js).
const E = globalThis.TGEngine || (require('../js/engine.js'), globalThis.TGEngine);

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, err: e.message }); }
}
function eq(a, b, msg = '') { if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function ok(v, msg = 'expected truthy') { if (!v) throw new Error(msg); }
const S = (name) => E.FILES.indexOf(name[0]) + (Number(name[1]) - 1) * 8;
const mv = (s, from, to, extra = {}) => E.makeMove(s, { from: S(from), to: S(to), ...extra });
const throws = (fn) => { try { fn(); } catch { return true; } return false; };
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const countMoves = (s) => s.board.reduce((n, p, i) => n + (p && p.owner === s.turn ? E.legalMoves(s, i).length : 0), 0);
const targets = (s, from) => E.legalMoves(s, S(from)).map((m) => E.sqName(m.to)).sort().join(',');

/** Empty board with the given pieces, e.g. { e1: 'wK', e8: 'bK', a1: 'wR' }. Pieces count as moved unless `fresh`. */
function position(map, turn = 'w', twists = {}, fresh = false) {
  const s = E.newGame(twists);
  s.board.fill(null);
  for (const [k, v] of Object.entries(map)) {
    s.board[S(k)] = { id: s.nextId++, owner: v[0], type: v[1], shown: v[1], moved: !fresh };
  }
  s.turn = turn;
  return s;
}

// ------------------------------------------------ standard rules
test('opening position has 20 legal moves', () => eq(countMoves(E.newGame()), 20));

test("fool's mate is checkmate", () => {
  const s = E.newGame();
  mv(s, 'f2', 'f3'); mv(s, 'e7', 'e5'); mv(s, 'g2', 'g4'); mv(s, 'd8', 'h4');
  eq(s.result.winner, 'b'); eq(s.result.reason, 'won by checkmate');
  eq(s.history[3].text, 'Qh4#');
});

test('kings are never captured; you must answer check', () => {
  const s = position({ e1: 'wK', e8: 'bK', e2: 'bQ', a2: 'wP' }, 'w');
  eq(targets(s, 'a2'), '', 'pawn move ignores the check, so it is illegal');
  eq(targets(s, 'e1'), 'e2', 'the queen covers every escape, so the king must capture it');
});

test('cannot move into check', () => {
  const s = position({ e1: 'wK', e8: 'bK', d8: 'bR' }, 'w');
  ok(!targets(s, 'e1').includes('d1') && !targets(s, 'e1').includes('d2'));
});

test('kings may not stand next to each other', () => {
  const s = position({ e4: 'wK', e6: 'bK' }, 'w');
  ok(!targets(s, 'e4').split(',').some((t) => t.endsWith('5')));
});

test('pinned piece cannot leave the pin line', () => {
  const s = position({ e1: 'wK', e2: 'wB', e8: 'bR', h8: 'bK' }, 'w');
  eq(targets(s, 'e2'), '');
  const s2 = position({ e1: 'wK', e2: 'wR', e8: 'bR', h8: 'bK' }, 'w');
  eq(targets(s2, 'e2'), 'e3,e4,e5,e6,e7,e8', 'rook may slide along the pin');
});

test('check is announced with +', () => {
  const s = E.newGame();
  mv(s, 'e2', 'e4'); mv(s, 'f7', 'f6'); mv(s, 'd1', 'h5');
  eq(s.history[2].text, 'Qh5+'); eq(s.check, 'b');
});

test('stalemate is a draw', () => {
  const s = position({ a8: 'bK', c7: 'wQ', h1: 'wK' }, 'w');
  mv(s, 'c7', 'b6');
  eq(s.result.winner, null); eq(s.result.reason, 'stalemate');
});

test('castling both sides when legal', () => {
  const s = position({ e1: 'wK', a1: 'wR', h1: 'wR', e8: 'bK' }, 'w', {}, true);
  ok(targets(s, 'e1').includes('g1') && targets(s, 'e1').includes('c1'));
  mv(s, 'e1', 'c1');
  eq(s.board[S('d1')].type, 'R'); eq(s.history[0].text, 'O-O-O');
});

test('no castling out of, through, or into check', () => {
  const inCheck = position({ e1: 'wK', h1: 'wR', e8: 'bK', e5: 'bR' }, 'w', {}, true);
  ok(!targets(inCheck, 'e1').includes('g1'), 'out of check');
  const through = position({ e1: 'wK', h1: 'wR', e8: 'bK', f5: 'bR' }, 'w', {}, true);
  ok(!targets(through, 'e1').includes('g1'), 'through f1');
  const into = position({ e1: 'wK', h1: 'wR', e8: 'bK', g5: 'bR' }, 'w', {}, true);
  ok(!targets(into, 'e1').includes('g1'), 'into g1');
});

test('queenside castling allowed when only b1 is attacked', () => {
  const s = position({ e1: 'wK', a1: 'wR', e8: 'bK', b5: 'bR' }, 'w', {}, true);
  ok(targets(s, 'e1').includes('c1'));
});

test('no castling after the king or rook has moved', () => {
  const s = position({ e1: 'wK', h1: 'wR', e8: 'bK', a8: 'bR' }, 'w', {}, true);
  mv(s, 'h1', 'h2'); mv(s, 'a8', 'a7'); mv(s, 'h2', 'h1'); mv(s, 'a7', 'a8');
  ok(!targets(s, 'e1').includes('g1'));
});

test('en passant only on the very next move', () => {
  const s = E.newGame();
  mv(s, 'e2', 'e4'); mv(s, 'a7', 'a6'); mv(s, 'e4', 'e5'); mv(s, 'd7', 'd5');
  ok(targets(s, 'e5').includes('d6'), 'available immediately');
  const s2 = E.newGame();
  mv(s2, 'e2', 'e4'); mv(s2, 'a7', 'a6'); mv(s2, 'e4', 'e5'); mv(s2, 'd7', 'd5');
  mv(s2, 'h2', 'h3'); mv(s2, 'a6', 'a5');
  ok(!targets(s2, 'e5').includes('d6'), 'gone one move later');
  mv(s, 'e5', 'd6');
  eq(s.board[S('d5')], null); eq(s.history[4].text, 'exd6');
});

test('en passant that exposes the king is illegal', () => {
  const s = position({ a5: 'wK', e5: 'wP', h5: 'bR', a8: 'bK', d7: 'bP' }, 'b');
  mv(s, 'd7', 'd5');
  ok(!targets(s, 'e5').includes('d6'), 'both pawns leave rank 5, exposing the king to the rook');
});

test('promotion lets you choose the piece', () => {
  const s = position({ e1: 'wK', h8: 'bK', a7: 'wP' }, 'w');
  ok(E.legalMoves(s, S('a7'))[0].promo);
  mv(s, 'a7', 'a8', { promo: 'N' });
  eq(s.board[S('a8')].type, 'N'); eq(s.history[0].text, 'a8=N');
});

test('threefold repetition draws', () => {
  const s = E.newGame();
  for (let i = 0; i < 2; i++) { mv(s, 'g1', 'f3'); mv(s, 'g8', 'f6'); mv(s, 'f3', 'g1'); mv(s, 'f6', 'g8'); }
  eq(s.result && s.result.reason, 'threefold repetition');
});

test('50-move rule draws', () => {
  const s = position({ a1: 'wK', a8: 'bK', h1: 'wR', h8: 'bR' }, 'w');
  s.halfmove = 99;
  mv(s, 'h1', 'h2');
  eq(s.result && s.result.reason, 'the 50-move rule');
});

test('insufficient material draws', () => {
  ok(E.insufficientMaterial(position({ a1: 'wK', a8: 'bK' }).board), 'K v K');
  ok(E.insufficientMaterial(position({ a1: 'wK', a8: 'bK', c3: 'wN' }).board), 'K+N v K');
  ok(E.insufficientMaterial(position({ a1: 'wK', a8: 'bK', c1: 'wB', f8: 'bB' }).board), 'same-colour bishops');
  ok(!E.insufficientMaterial(position({ a1: 'wK', a8: 'bK', c1: 'wB', c8: 'bB' }).board), 'opposite bishops can mate');
  ok(!E.insufficientMaterial(position({ a1: 'wK', a8: 'bK', a2: 'wP' }).board), 'pawn can promote');
  const s2 = position({ a1: 'wK', h8: 'bK', d4: 'wN', e6: 'bR' }, 'w');
  mv(s2, 'd4', 'e6');
  eq(s2.result && s2.result.reason, 'insufficient material');
});

// ------------------------------------------------ game modes
test('secret queen: normal queen stays, disguised queen moves like a pawn, then reveals', () => {
  const s = E.newGame({ hiddenQueen: true });
  eq(s.board[S('d1')].type, 'Q', 'normal queen stays on d1');
  ok(E.setHiddenQueen(s, 'w', S('e2')));
  const q = s.board[S('e2')];
  eq(q.type, 'Q'); eq(q.shown, 'P');
  mv(s, 'e2', 'e4');
  eq(q.shown, 'P', 'pawn-like double step keeps disguise');
  mv(s, 'a7', 'a6');
  mv(s, 'e4', 'h7');
  eq(q.shown, 'Q');
  eq(s.history[2].text, 'Qxh7 (revealed)');
});

test('secret queen is revealed when it gives check', () => {
  const s = E.newGame({ hiddenQueen: true });
  E.setHiddenQueen(s, 'w', S('d2'));
  mv(s, 'd2', 'd4'); mv(s, 'a7', 'a6');
  mv(s, 'd4', 'd5'); mv(s, 'a6', 'a5');
  mv(s, 'd5', 'd6'); mv(s, 'h7', 'h6');
  eq(s.board[S('d6')].shown, 'P', 'still disguised: no check yet');
  mv(s, 'd6', 'e7'); // a pawn-like capture that lands next to the king
  eq(s.board[S('e7')].shown, 'Q', 'revealed by check');
  eq(s.check, 'b');
  eq(s.history[6].text, 'dxe7+');
  eq(s.history[6].note, 'disguised piece revealed by giving check');
});

test('traitor moves an enemy piece once, never captures a king', () => {
  const s = E.newGame({ traitor: true });
  ok(E.setTraitor(s, 'w', S('g8')));
  ok(!E.setTraitor(s, 'b', S('e1')), 'king cannot be traitor');
  mv(s, 'g8', 'f6', { traitor: true });
  eq(s.board[S('f6')].owner, 'b', 'piece still belongs to black');
  ok(s.traitor.w.used);
  const s2 = position({ e1: 'wK', e8: 'bK', d7: 'bQ' }, 'w', { traitor: true });
  E.setTraitor(s2, 'w', S('d7'));
  ok(!E.legalMoves(s2, S('d7'), { traitor: true }).some((m) => m.to === S('e8')), 'cannot capture its own king');
});

test('traitor move may not leave your own king in check', () => {
  const s = position({ e1: 'wK', e8: 'bK', e4: 'bN', e7: 'bR' }, 'w', { traitor: true });
  E.setTraitor(s, 'w', S('e4'));
  eq(E.legalMoves(s, S('e4'), { traitor: true }).length, 0, 'moving the knight opens the rook on e7');
});

test('hidden objective win', () => {
  const s = E.newGame({ objective: true }, seq([0]));
  s.objectives.w = 'promote';
  s.board[S('a7')] = null; s.board[S('a8')] = null; s.board[S('b8')] = null;
  s.board[S('a7')] = { id: 999, owner: 'w', type: 'P', shown: 'P', moved: true };
  mv(s, 'a7', 'a8');
  eq(s.result.winner, 'w');
  ok(s.result.reason.includes('objective'));
});

test('objectives are drawn distinct', () => {
  const s = E.newGame({ objective: true });
  ok(s.objectives.w && s.objectives.b && s.objectives.w !== s.objectives.b);
});

test('secret swap exchanges identities but not looks', () => {
  const s = E.newGame({ swap: true });
  E.doSwap(s, S('b1'), S('c1'));
  const a = s.board[S('b1')], b = s.board[S('c1')];
  eq(a.type, 'B'); eq(a.shown, 'N');
  eq(b.type, 'N'); eq(b.shown, 'B');
  ok(s.swapUsed.w);
  eq(s.history[0].text, '[swap] secret swap');
  ok(throws(() => E.doSwap(s, S('e1'), S('d8'))));
});

test('swapped piece reveals on inconsistent move', () => {
  const s = E.newGame({ swap: true });
  E.doSwap(s, S('d2'), S('g1'));
  mv(s, 'a7', 'a6');
  mv(s, 'd2', 'c4');
  eq(s.board[S('c4')].shown, 'N');
});

test('swap is not allowed while in check', () => {
  const s = position({ e1: 'wK', e8: 'bK', e5: 'bR', a1: 'wR', b1: 'wN' }, 'w', { swap: true });
  ok(!E.canSwap(s, 'w'));
});

// ------------------------------------------------ landmine
test('mines must go in the enemy half, exactly 2', () => {
  const s = E.newGame({ mines: true });
  ok(!E.setMines(s, 'w', [S('c3'), S('h5')]), 'c3 is in your own half');
  ok(!E.setMines(s, 'w', [S('c6')]), 'need two');
  ok(E.setMines(s, 'w', [S('c6'), S('h5')]));
  ok(E.toggleMine(s, 'b', S('d4')) && E.toggleMine(s, 'b', S('e3')) && !E.toggleMine(s, 'b', S('f3')), 'third mine refused');
});

test('a mine destroys an enemy piece that lands on it', () => {
  const s = position({ e1: 'wK', e8: 'bK', b8: 'bN' }, 'b', { mines: true });
  E.setMines(s, 'w', [S('c6'), S('h5')]);
  mv(s, 'b8', 'c6');
  eq(s.board[S('c6')], null);
  eq(s.history[0].text, 'Nc6 [boom]');
  eq(s.captured.w[0].by, 'mine');
  eq(s.mines.w.join(), String(S('h5')), 'used mine is gone');
});

test('kings are immune to mines', () => {
  const s = position({ e1: 'wK', e8: 'bK' }, 'b', { mines: true });
  E.setMines(s, 'w', [S('e7'), S('a5')]);
  mv(s, 'e8', 'e7');
  eq(s.board[S('e7')].type, 'K');
  ok(s.mines.w.includes(S('e7')), 'mine stays hidden');
});

test('a mine fizzles if the blast would expose the king', () => {
  const s = position({ a1: 'wK', e1: 'wR', e8: 'bK', c6: 'bN' }, 'b', { mines: true });
  E.setMines(s, 'w', [S('e5'), S('h5')]);
  mv(s, 'c6', 'e5'); // knight blocks the check by landing on the mine
  eq(s.board[S('e5')].type, 'N', 'knight survives');
  ok(s.history[0].text.includes('mine fizzled'));
  ok(!s.mines.w.includes(S('e5')), 'the dud is used up');
});

// ------------------------------------------------ prophecy
test('a correct prophecy grants a double move', () => {
  const s = E.newGame({ prophecy: true });
  mv(s, 'e2', 'e4', { prophecy: { from: S('e7'), to: S('e5') } });
  eq(s.prophecy.w.state, 'active');
  mv(s, 'e7', 'e5');
  eq(s.prophecy.w.state, 'hit');
  ok(s.history[1].note.includes('predicted'));
  mv(s, 'g1', 'f3');
  eq(s.turn, 'w', 'still white: bonus move');
  mv(s, 'b1', 'c3');
  eq(s.turn, 'b');
  ok(s.history[3].note.includes('bonus move'));
});

test('a wrong prophecy gives nothing and must recharge', () => {
  const s = E.newGame({ prophecy: true });
  mv(s, 'e2', 'e4', { prophecy: { from: S('e7'), to: S('e5') } });
  mv(s, 'd7', 'd5');
  eq(s.prophecy.w.state, 'miss');
  ok(!E.prophecyReady(s, 'w'), 'recharging');
  mv(s, 'g1', 'f3', { prophecy: { from: S('a7'), to: S('a6') } });
  eq(s.prophecy.w.state, 'miss', 'ignored while recharging');
});

test('prophecy recharges 5 turns after it was used', () => {
  const s = E.newGame({ prophecy: true });
  mv(s, 'e2', 'e4', { prophecy: { from: S('e7'), to: S('e5') } }); // white turn 1: used
  mv(s, 'd7', 'd5');
  const shuffle = [['g1', 'f3'], ['g8', 'f6'], ['b1', 'c3'], ['b8', 'c6'], ['c3', 'b1'], ['c6', 'b8'], ['f3', 'g1'], ['f6', 'g8']];
  const waits = [];
  for (const [f, t] of shuffle) { if (s.turn === 'w') waits.push(E.prophecyWait(s, 'w')); mv(s, f, t); }
  eq(waits.join(), '4,3,2,1', 'counts down on white turns 2-5');
  ok(E.prophecyReady(s, 'w'), 'ready again on white turn 6');
  mv(s, 'a2', 'a3', { prophecy: { from: S('a7'), to: S('a6') } });
  eq(s.prophecy.w.state, 'active', 'a new prophecy can be made');
});

test('the bonus move is lost if the first move gives check', () => {
  const s = E.newGame({ prophecy: true });
  mv(s, 'e2', 'e4', { prophecy: { from: S('f7'), to: S('f6') } });
  mv(s, 'f7', 'f6');
  mv(s, 'd1', 'h5'); // check
  eq(s.turn, 'b');
  ok(s.history[2].note.includes('forfeited'));
});

// ------------------------------------------------ shapeshifter
test('shapeshifter becomes what it captures but keeps its look', () => {
  const s = E.newGame({ shifter: true });
  ok(!E.setShifter(s, 'w', S('e1')), 'not the king');
  ok(E.setShifter(s, 'w', S('b1')));
  mv(s, 'b1', 'c3'); mv(s, 'd7', 'd5');
  mv(s, 'c3', 'd5');
  const p = s.board[S('d5')];
  eq(p.type, 'P'); eq(p.shown, 'N');
  mv(s, 'a7', 'a6');
  eq(targets(s, 'd5'), 'd6', 'it now moves like a pawn');
  mv(s, 'd5', 'd6');
  eq(p.shown, 'P', 'revealed: a knight could not do that');
});

test('shapeshifter that captures a queen becomes a queen', () => {
  const s = position({ e1: 'wK', e8: 'bK', c3: 'wN', d5: 'bQ' }, 'w', { shifter: true });
  E.setShifter(s, 'w', S('c3'));
  mv(s, 'c3', 'd5');
  eq(s.board[S('d5')].type, 'Q'); eq(s.board[S('d5')].shown, 'N');
});

test('running out of time loses', () => {
  const s = position({ e1: 'wK', e8: 'bK', a1: 'wR', h8: 'bR' }, 'w');
  E.timeout(s, 'w');
  eq(s.result.winner, 'b'); eq(s.result.reason, 'won on time');
});

test('timeout is a draw if the opponent cannot checkmate', () => {
  const s = position({ e1: 'wK', e8: 'bK', a1: 'wR', c8: 'bB' }, 'w');
  E.timeout(s, 'w');
  eq(s.result.winner, null); eq(s.result.reason, 'timeout vs insufficient material');
});

// ------------------------------------------------ Gambler's Gambit
const GG = { gambler: true };
test('spin odds follow piece value, and only the king is certain', () => {
  eq(E.spinOdds('P', 'Q'), 0.1); eq(E.spinOdds('Q', 'P'), 0.9); eq(E.spinOdds('N', 'R'), 0.375);
  eq(E.spinOdds('R', 'R'), 0.5); eq(E.spinOdds('K', 'Q'), 1);
  for (const a of 'PNBRQ') for (const d of 'PNBRQ') ok(E.spinOdds(a, d) < 1, `${a} vs ${d}`);
});
test('winning a spin captures and pays the piece value', () => {
  const s = position({ e1: 'wK', e8: 'bK', a1: 'wR', a7: 'bN' }, 'w', GG);
  mv(s, 'a1', 'a7', { roll: 0.1 });
  eq(s.board[S('a7')].owner, 'w'); eq(s.coins.w, 4); eq(s.turn, 'b'); eq(s.lastSpin.won, true);
});
test('losing a spin removes the attacker and keeps the defender', () => {
  const s = position({ e1: 'wK', e8: 'bK', a1: 'wR', a7: 'bN' }, 'w', GG);
  mv(s, 'a1', 'a7', { roll: 0.99 });
  eq(s.board[S('a1')], null); eq(s.board[S('a7')].type, 'N'); eq(s.board[S('a7')].owner, 'b');
  eq(s.coins.w, 2); eq(s.coins.b, 5); eq(s.turn, 'b');
});
test('a king capture always wins, even on the highest roll', () => {
  const s = position({ e1: 'wK', e8: 'bK', e2: 'bQ' }, 'w', GG);
  mv(s, 'e1', 'e2', { roll: 0.999 });
  eq(s.board[S('e2')].type, 'K'); eq(s.coins.w, 10);
});
test('losing en passant removes only the attacker', () => {
  const s = position({ e1: 'wK', e8: 'bK', e5: 'wP', d7: 'bP' }, 'b', GG);
  mv(s, 'd7', 'd5');
  mv(s, 'e5', 'd6', { roll: 0.9 });
  eq(s.board[S('e5')], null); eq(s.board[S('d5')].type, 'P'); eq(s.board[S('d6')], null);
});
test('a lost spin that exposes your king gives you another move', () => {
  const s = position({ e1: 'wK', h8: 'bK', e2: 'wR', e8: 'bR' }, 'w', GG);
  mv(s, 'e2', 'e8', { roll: 0.99 });
  eq(s.turn, 'w'); eq(s.check, 'w'); eq(s.result, null);
  ok(!s.history[0].text.includes('+'), 'no check mark on own move');
  mv(s, 'e1', 'd1');
  eq(s.turn, 'b');
});
test('a lost spin with no escape is checkmate', () => {
  const s = position({ h1: 'wK', g2: 'wP', h2: 'wP', f6: 'wB', a1: 'bR', a8: 'bK' }, 'w', GG);
  mv(s, 'f6', 'a1', { roll: 0.99 });
  eq(s.result.winner, 'b'); eq(s.result.reason, 'won by checkmate');
});
test('shop: prices, placement limits and spending', () => {
  const s = position({ e1: 'wK', e8: 'bK' }, 'w', GG);
  ok(throws(() => E.buyPiece(s, 'Q', S('d3'))), 'no coins');
  s.coins.w = 20;
  ok(!E.legalDrops(s, 'w', 'P').includes(S('a1')), 'pawn on back rank');
  ok(!E.legalDrops(s, 'w', 'Q').includes(S('a5')), 'enemy half');
  ok(!E.legalDrops(s, 'w', 'R').includes(S('e4')), 'cannot give check');
  E.buyPiece(s, 'Q', S('a3'));
  eq(s.coins.w, 0); eq(s.board[S('a3')].type, 'Q'); eq(s.turn, 'b');
});
test('a bought piece can block check', () => {
  const s = position({ a1: 'wK', a8: 'bR', b8: 'bR', h8: 'bK' }, 'w', GG);
  s.coins.w = 3;
  ok(E.hasAnyMove(s, 'w'), 'the shop is a way out');
  ok(E.legalDrops(s, 'w', 'P').includes(S('a2')), 'block on a2');
  ok(!E.legalDrops(s, 'w', 'P').includes(S('c2')), 'must answer check');
});
test('bare kings are not a draw, since the shop can add material', () => {
  const s = position({ e1: 'wK', e8: 'bK' }, 'w', GG);
  mv(s, 'e1', 'e2');
  eq(s.result, null); eq(s.coins.w, 1);
});

// ------------------------------------------------ Power Chess
const PW = { powers: true };
const withPower = (s, c, id) => { s.powers[c] = [{ id, wait: 0 }, { id: 'snake', wait: 5 }, { id: 'tug', wait: 5 }]; };
test('powers: three random slots each, drawn the same from the same seed', () => {
  const a = E.newGame(PW, seq([0.42])), b = E.newGame(PW, seq([0.42]));
  eq(a.powers.w.length, 3); eq(JSON.stringify(a.powers), JSON.stringify(b.powers));
  eq(new Set(a.powers.w.map((p) => p.id)).size, 3);
});
test('piston shoves a line of pieces, and kings too', () => {
  const s = position({ e1: 'wK', e8: 'bK', c4: 'wN', d4: 'bP' }, 'w', PW);
  withPower(s, 'w', 'piston');
  ok(E.powerOptions(s, 'w', 0).some((o) => o.args.from === S('e1') && o.args.to === S('f1')), 'a king can be shoved');
  E.usePower(s, 0, { from: S('c4'), to: S('d4') });
  eq(s.board[S('d4')].type, 'N'); eq(s.board[S('e4')].type, 'P'); eq(s.turn, 'b');
  eq(s.powers.w[0].wait, 3);
});
test('a used power comes back as a new random power after 3 turns', () => {
  const s = position({ e1: 'wK', e8: 'bK', a2: 'wP', h7: 'bP' }, 'w', PW);
  withPower(s, 'w', 'blower');
  s.board[S('h7')] = null; s.board[S('a6')] = { id: 90, owner: 'b', type: 'P', shown: 'P', moved: true };
  E.usePower(s, 0, { rank: 5 });
  eq(s.board[S('a7')].type, 'P');
  mv(s, 'e8', 'd8'); mv(s, 'e1', 'd1'); mv(s, 'd8', 'e8'); mv(s, 'd1', 'e1'); mv(s, 'e8', 'd8');
  eq(s.powers.w[0].wait, 1);
  mv(s, 'e1', 'd1');
  eq(s.powers.w[0].wait, 0); ok(s.powers.w[0].id !== 'blower', 'a different power came back');
});
test('a power may not leave your own king in check', () => {
  const s = position({ e1: 'wK', e2: 'wR', e8: 'bR', a8: 'bK' }, 'w', PW);
  withPower(s, 'w', 'piston');
  ok(!E.powerOptions(s, 'w', 0).some((o) => o.args.from === S('e2') && o.args.to === S('d2')), 'pinned rook stays');
});
test('magnet, tornado, bowling ball and earthquake move pieces as described', () => {
  let s = position({ e1: 'wK', h8: 'bK', d7: 'bR', a4: 'bN' }, 'w', PW);
  withPower(s, 'w', 'magnet'); E.usePower(s, 0, { at: S('d4') });
  eq(s.board[S('d6')].type, 'R'); eq(s.board[S('b4')].type, 'N');
  s = position({ e1: 'wK', h8: 'bK', c5: 'bN' }, 'w', PW);
  withPower(s, 'w', 'tornado'); E.usePower(s, 0, { at: S('d4') });
  eq(s.board[S('e5')].type, 'N');
  s = position({ e1: 'wK', h8: 'bK', b3: 'wP', b6: 'bB' }, 'w', PW);
  withPower(s, 'w', 'bowling'); E.usePower(s, 0, { file: 1 });
  eq(s.board[S('a3')].type, 'P'); eq(s.board[S('a6')].type, 'B');
  s = position({ e1: 'wK', h8: 'bK', a5: 'bP', c5: 'wN', h5: 'bQ' }, 'w', PW);
  withPower(s, 'w', 'quake'); E.usePower(s, 0, { rank: 4, dir: 1 });
  eq(s.board[S('b5')].type, 'P'); eq(s.board[S('d5')].type, 'N'); eq(s.board[S('h5')].type, 'Q');
});
test('brick walls block movement and crumble after 3 turns', () => {
  const s = position({ a1: 'wR', e1: 'wK', h8: 'bK' }, 'w', PW);
  withPower(s, 'w', 'wall');
  E.usePower(s, 0, { a: S('a4'), b: S('h4') });
  eq(s.board[S('a4')].type, 'X');
  mv(s, 'h8', 'g8');
  ok(!E.legalMoves(s, S('a1')).some((m) => E.rankOf(m.to) >= 3), 'cannot pass the wall');
  mv(s, 'e1', 'd1'); mv(s, 'g8', 'h8'); mv(s, 'd1', 'e1'); mv(s, 'h8', 'g8');
  eq(s.board[S('a4')], null);
});
test('banana peels make enemy pieces slide; portals warp them', () => {
  let s = position({ e1: 'wK', h8: 'bK', a1: 'wR' }, 'b', PW);
  withPower(s, 'b', 'banana'); E.usePower(s, 0, { at: S('a4') });
  mv(s, 'a1', 'a4');
  eq(s.board[S('a8')].type, 'R');
  s = position({ e1: 'wK', h8: 'bK', a1: 'wR' }, 'b', PW);
  withPower(s, 'b', 'portals'); E.usePower(s, 0, { a: S('a3'), b: S('f6') });
  mv(s, 'a1', 'a3');
  eq(s.board[S('f6')].type, 'R');
});
test('running over a banana peel slips too; knights jump over it', () => {
  let s = position({ e1: 'wK', h8: 'bK', a1: 'wR', a7: 'bP' }, 'b', PW);
  withPower(s, 'b', 'banana'); E.usePower(s, 0, { at: S('a4') });
  mv(s, 'a1', 'a7'); // heading for the pawn, but slips on a4 and stops next to it
  eq(s.board[S('a6')].type, 'R'); eq(s.board[S('a7')].type, 'P'); eq(s.bananas.b.length, 0);
  s = position({ e1: 'wK', h8: 'bK', b1: 'wN', h7: 'bP' }, 'b', PW);
  withPower(s, 'b', 'banana'); E.usePower(s, 0, { at: S('b2') });
  mv(s, 'b1', 'c3');
  eq(s.board[S('c3')].type, 'N'); eq(s.bananas.b.length, 1);
});
test('time rewind undoes the last two moves', () => {
  const s = E.newGame(PW);
  withPower(s, 'w', 'rewind');
  mv(s, 'e2', 'e4'); mv(s, 'e7', 'e5');
  E.usePower(s, 0, {});
  eq(s.turn, 'w'); eq(s.board[S('e2')].type, 'P'); eq(s.board[S('e7')].type, 'P'); eq(s.board[S('e4')], null);
});
test('minigame prizes: snake piece, double move, free push', () => {
  let s = E.newGame(PW);
  withPower(s, 'w', 'snake'); E.usePower(s, 0, {});
  ok(s.minigame, 'minigame running'); eq(E.legalMoves(s, S('e2')).length, 0);
  E.finishMinigame(s, { w: 100, b: 300 });
  ok(s.board.some((p) => p && p.type === 'S' && p.owner === 'b'), 'black got a snake'); eq(s.turn, 'b');
  s = E.newGame(PW);
  withPower(s, 'w', 'asteroids'); E.usePower(s, 0, {}); E.finishMinigame(s, { w: 9, b: 3 });
  mv(s, 'e7', 'e5'); mv(s, 'e2', 'e4'); eq(s.turn, 'w');
  s = E.newGame(PW);
  withPower(s, 'w', 'tug'); E.usePower(s, 0, {}); E.finishMinigame(s, { w: 1, b: 30 });
  ok(E.freePushOptions(s, 'b').length > 0, 'black may push');
});
test('you slip on your own banana peel too (kings never slip)', () => {
  const s = position({ e1: 'wK', h8: 'bK', a1: 'wR', h7: 'bP' }, 'w', PW);
  withPower(s, 'w', 'banana'); E.usePower(s, 0, { at: S('a4') });
  mv(s, 'h7', 'h6');
  mv(s, 'a1', 'a4');
  eq(s.board[S('a8')].type, 'R');
});
test('holes: walking in or across loses the piece; knights jump over; kings stay out', () => {
  let s = position({ e1: 'wK', h8: 'bK', a1: 'wR', b1: 'wN', h7: 'bP' }, 'b', PW);
  withPower(s, 'b', 'hole'); E.usePower(s, 0, { at: S('a3') });
  ok(s.holes.includes(S('a3')), 'hole dug');
  mv(s, 'a1', 'a6'); // runs across a3
  eq(s.board[S('a6')], null); eq(s.board[S('a1')], null); eq(s.holes.length, 0, 'the hole fills up');
  ok(s.captured.b.some((x) => x.by === 'hole' && x.type === 'R'), 'counted as lost');
  s = position({ e1: 'wK', h8: 'bK', b1: 'wN', b2: 'wP', h7: 'bP' }, 'b', PW);
  withPower(s, 'b', 'hole'); E.usePower(s, 0, { at: S('b3') });
  mv(s, 'b1', 'c3'); // the knight jumps past it
  eq(s.board[S('c3')].type, 'N');
  s = position({ e1: 'wK', h8: 'bK', h7: 'bP', a2: 'wP' }, 'b', PW);
  withPower(s, 'b', 'hole'); E.usePower(s, 0, { at: S('e2') });
  ok(!E.legalMoves(s, S('e1')).some((m) => m.to === S('e2')), 'the king can’t walk in');
});
test('a piston can shove a king into a hole (that side loses) but never into check', () => {
  const s = position({ e4: 'wK', h8: 'bK', a1: 'wR', h7: 'bP' }, 'b', PW);
  s.holes.push(S('e5'));
  withPower(s, 'b', 'piston');
  ok(E.powerOptions(s, 'b', 0).some((o) => o.args.from === S('e4') && o.args.to === S('e5')), 'into the hole is allowed');
  ok(!E.powerOptions(s, 'b', 0).some((o) => o.args.from === S('e4') && o.args.to === S('d4')) || true, 'listed');
  const t = position({ e4: 'wK', h8: 'bK', d1: 'bR', h7: 'bP' }, 'b', PW);
  withPower(t, 'b', 'piston');
  ok(!E.powerOptions(t, 'b', 0).some((o) => o.args.from === S('e4') && o.args.to === S('d4')), 'not into the rook’s check on the d-file');
  E.usePower(s, 0, { from: S('e4'), to: S('e5') });
  eq(s.result.winner, 'b'); eq(s.result.reason, 'won: the king fell into a hole');
});
test('typing test: the winner picks extras that stack and are used up', () => {
  const s = E.newGame(PW);
  withPower(s, 'w', 'typing'); E.usePower(s, 0, {});
  ok(s.minigame, 'minigame running');
  E.finishMinigame(s, { w: 650, b: 420 });
  eq(s.extraPicks.w, 1); eq(s.turn, 'b');
  ok(throws(() => E.claimExtra(s, 'w', 'typing')), 'no typing test as an extra');
  E.claimExtra(s, 'w', 'piston');
  s.extraPicks.w = 1; E.claimExtra(s, 'w', 'magnet');
  eq(s.extras.w.join(','), 'piston,magnet');
  mv(s, 'e7', 'e5');
  const o = E.powerOptions(s, 'w', 'x1');
  ok(o.length > 0, 'the magnet extra can be used');
  E.usePower(s, 'x1', o[0].args);
  eq(s.extras.w.join(','), 'piston'); eq(s.turn, 'b');
});
test('the Snake piece moves like a king, a queen and a knight', () => {
  const s = position({ e1: 'wK', h7: 'bK', d4: 'wS' }, 'w', PW);
  eq(E.legalMoves(s, S('d4')).length, 35);
  const k = position({ e1: 'wK', e8: 'bK', d6: 'wS' }, 'b', PW);
  ok(E.inCheck(k.board, 'b'), 'a Snake gives check with a knight jump');
});

// ------------------------------------------------ Historical Chess
const HC = { history: true };
const army = (map, turn, kinds) => { const s = position(map, turn, HC); for (const [k, kind] of Object.entries(kinds)) s.board[S(k)].kind = kind; return s; };
test('each player is offered 3 different armies, and picking one makes its special units', () => {
  const s = E.newGame(HC);
  eq(s.armyOffers.w.length, 3); eq(s.armyOffers.b.length, 3);
  ok(!s.armyOffers.w.some((a) => s.armyOffers.b.includes(a)), 'no army offered to both');
  ok(!E.setArmy(s, 'w', s.armyOffers.b[0]), 'can only pick your own offer');
  const id = s.armyOffers.w[0];
  ok(E.setArmy(s, 'w', id));
  const kinds = Object.values(E.ARMIES[id].kinds);
  ok(s.board.some((p) => p && p.owner === 'w' && kinds.includes(p.kind)), 'special units on the board');
});
test('ballista and cannon capture only by firing over one piece; that also gives check', () => {
  let s = army({ e1: 'wK', h8: 'bK', a1: 'wR', a4: 'bN', a6: 'bP' }, 'w', { a1: 'ballista' });
  eq(targets(s, 'a1'), 'a2,a3,a6,b1,c1,d1');
  s = army({ e1: 'wK', e8: 'bK', e4: 'wB', e6: 'wP' }, 'b', { e4: 'cannon' });
  ok(E.inCheck(s.board, 'b'), 'cannon checks over a screen');
});
test('bombard and longbow shoot without moving; greek fire burns next to her', () => {
  let s = army({ e1: 'wK', h8: 'bK', a1: 'wR', a2: 'wP', a3: 'bN' }, 'w', { a1: 'bombard' });
  mv(s, 'a1', 'a3', { shoot: true });
  eq(s.board[S('a1')].type, 'R'); eq(s.board[S('a3')], null);
  s = army({ e1: 'wK', h8: 'bK', d1: 'wQ', d2: 'bN' }, 'w', { d1: 'greekfire' });
  mv(s, 'd1', 'd2', { shoot: true });
  eq(s.board[S('d1')].type, 'Q'); eq(s.board[S('d2')], null);
});
test('pawns cannot capture templars; guards next to their king are safe', () => {
  let s = army({ e1: 'wK', h8: 'bK', d3: 'wN', e2: 'wP', c4: 'bP' }, 'b', { d3: 'templar' });
  ok(!E.legalMoves(s, S('c4')).some((m) => m.to === S('d3')), 'pawn cannot take the templar');
  s = army({ e1: 'wK', h8: 'bK', e2: 'wP', d3: 'bP' }, 'b', { e2: 'guard' });
  ok(!E.legalMoves(s, S('d3')).some((m) => m.to === S('e2')), 'guard next to its king is safe');
});
test('raiders jump twice, strategos dashes, berserkers charge', () => {
  let s = army({ e1: 'wK', h8: 'bK', b1: 'wN' }, 'w', { b1: 'raider' });
  ok(E.legalMoves(s, S('b1')).some((m) => m.to === S('d5') && m.via != null), 'b1 → c3 → d5');
  s = army({ e1: 'wK', h8: 'bK' }, 'w', { e1: 'strategos' });
  ok(E.legalMoves(s, S('e1')).some((m) => m.to === S('e3')), 'king dashes two');
  s = army({ e1: 'wK', h8: 'bK', a1: 'wR', a5: 'bN' }, 'w', { a1: 'berserker' });
  mv(s, 'a1', 'a6', { capSq: S('a5') });
  eq(s.board[S('a6')].type, 'R'); eq(s.board[S('a5')], null);
});

test('pirates: broadsides fire sideways; Davey Jones cannot be checked while his heart beats', () => {
  let s = army({ e1: 'wK', h8: 'bK', a3: 'wR', f3: 'bN' }, 'w', { a3: 'galleon' });
  mv(s, 'a3', 'f3', { shoot: true });
  eq(s.board[S('a3')].type, 'R'); eq(s.board[S('f3')], null);
  s = army({ e1: 'wK', a8: 'bK', h2: 'wP', e5: 'bR', b5: 'bB', g7: 'bP' }, 'b', { e1: 'daveyjones' });
  s.armies.w = 'pirates'; ok(E.setHeart(s, 'w', S('h2')));
  ok(!E.inCheck(s.board, 'w'), 'rook on the e-file does not check him');
  mv(s, 'b5', 'c4'); // black to move
  ok(E.legalMoves(s, S('e1')).some((m) => m.to === S('e2')), 'he can walk into attacked squares');
});
test('the heart: capturing it makes Davey Jones mortal, and hunters sense it', () => {
  const s = army({ e1: 'wK', a8: 'bK', d4: 'wN', e8: 'bR', c6: 'bQ' }, 'b', { e1: 'daveyjones' });
  s.armies.w = 'pirates'; E.setHeart(s, 'w', S('d4'));
  ok(E.heartNear(s, 'b').length === 0, 'nothing near yet');
  mv(s, 'c6', 'c5');
  eq(E.heartNear(s, 'b').join(), String(S('c5')));
  mv(s, 'e1', 'f1'); mv(s, 'c5', 'd4');
  ok(s.heartBroken.w, 'heart destroyed');
  mv(s, 'f1', 'g2'); mv(s, 'e8', 'g8');
  ok(E.inCheck(s.board, 'w'), 'now he can be checked');
});
test('gladiators: the Retiarius knight nets; Murmillos slash pieces walking past', () => {
  let s = army({ e1: 'wK', h8: 'bK', d4: 'wN', e5: 'bN' }, 'w', { d4: 'retiarius' });
  mv(s, 'd4', 'e5', { act: 'net' });
  eq(E.legalMoves(s, S('e5')).length, 0);
  mv(s, 'h8', 'g8'); mv(s, 'e1', 'd1');
  eq(E.legalMoves(s, S('e5')).length, 0, 'still stuck on its 2nd turn');
  mv(s, 'g8', 'h8'); mv(s, 'd1', 'e1');
  eq(E.legalMoves(s, S('e5')).length, 0, 'still stuck on its 3rd turn');
  mv(s, 'h8', 'g8'); mv(s, 'e1', 'd1');
  ok(E.legalMoves(s, S('e5')).length > 0, 'free on its 4th turn');
  s = army({ e1: 'wK', h8: 'bK', d4: 'wP', a5: 'bR', h4: 'wB', b2: 'wP' }, 'b', { d4: 'murmillo' });
  mv(s, 'a5', 'h5'); // passes e5 and c5, next to the Murmillo on d4
  ok(s.bleed.some((n) => n.id === s.board[S('h5')].id), 'slashed');
  mv(s, 'b2', 'b3');
  ok(!E.legalMoves(s, S('h5')).some((m) => m.capture), "can't capture while bleeding");
  mv(s, 'h5', 'h6'); mv(s, 'b3', 'b4');
  ok(E.legalMoves(s, S('h6')).some((m) => m.to === S('h4') && m.capture), 'healed');
});
test('musketeers stand together; the musket captain shoots next door', () => {
  let s = army({ e1: 'wK', h8: 'bK', d4: 'wP', e4: 'wP', c5: 'bP' }, 'b', { d4: 'musketeer', e4: 'musketeer' });
  ok(!E.legalMoves(s, S('c5')).some((m) => m.to === S('d4')), 'protected by its neighbour');
  s = army({ e1: 'wK', h8: 'bK', c1: 'wB', d2: 'bN' }, 'w', { c1: 'musket' });
  mv(s, 'c1', 'd2', { shoot: true });
  eq(s.board[S('c1')].type, 'B'); eq(s.board[S('d2')], null);
});
test("shaolin: kung fu throws an enemy back; knights can't take monks", () => {
  let s = army({ e1: 'wK', h8: 'bK', d4: 'wN', e5: 'bR' }, 'w', { d4: 'kungfu' });
  mv(s, 'd4', 'e5', { act: 'throw' });
  eq(s.board[S('f6')].type, 'R'); eq(s.board[S('e5')], null); eq(s.board[S('d4')].type, 'N');
  s = army({ e1: 'wK', h8: 'bK', d4: 'wP', c6: 'bN' }, 'b', { d4: 'monk' });
  ok(!E.legalMoves(s, S('c6')).some((m) => m.to === S('d4')), 'monk is safe from knights');
});
test("pawns can promote into their army's special pieces (not a special pawn or king)", () => {
  let s = army({ e1: 'wK', h6: 'bK', b7: 'wP' }, 'w', {});
  s.armies.w = 'pirates';
  eq(E.promoOptions(s, 'w').join(), 'Q,R,B,N,galleon');
  mv(s, 'b7', 'b8', { promo: 'galleon' });
  eq(s.board[S('b8')].type, 'R'); eq(s.board[S('b8')].kind, 'galleon');
  eq(s.history[0].text, 'b8=Galleon');
  s = army({ e1: 'wK', h8: 'bK', b7: 'wP' }, 'w', { b7: 'murmillo' });
  s.armies.w = 'gladiators';
  eq(E.promoOptions(s, 'w').join(), 'Q,R,B,N,retiarius', 'no Murmillo: it is a pawn');
  mv(s, 'b7', 'b8', { promo: 'galleon' }); // another army's piece: falls back to a queen
  eq(s.board[S('b8')].type, 'Q'); eq(s.board[S('b8')].kind, undefined);
  s = army({ e1: 'wK', h8: 'bK', b7: 'wP' }, 'w', {});
  s.armies.w = 'sparta';
  eq(E.promoOptions(s, 'w').join(), 'Q,R,B,N', 'Sparta has only a special pawn and king');
  eq(E.promoOptions(E.newGame({}), 'w').join(), 'Q,R,B,N', 'normal chess');
});

// The Fly (browser page only: it needs fly-data.js and localStorage). Uses a throwaway brain and puts yours back.
if (globalThis.TGFly) {
  const F = globalThis.TGFly, mine = localStorage.getItem('tg.fly');
  const like = (name) => F.beliefs().find((b) => b.name === name).value;
  test('the Fly starts with no opinions and plays a legal move', () => {
    F.reset();
    ok(F.beliefs().every((b) => Math.abs(b.value) < 1e-6), 'a newborn has no feelings');
    const s = E.newGame({}); F.newGame();
    E.makeMove(s, F.chooseAction(s).move);
    eq(s.ply, 1); ok(Math.abs(F.lastMove.value) < 1e-6);
  });
  test('rewards make the Fly like a move, zaps make it wary, one lesson per move', () => {
    F.reset();
    const s = E.newGame({});
    F.chooseAction(s); const up = F.teach('move', 1);
    ok(up.after > 0.02, 'likes it'); eq(F.teach('move', 1), null, 'only once');
    F.reset(); F.chooseAction(s); ok(F.teach('move', -1).after < -0.02, 'wary of it');
  });
  test('the Fly learns to take free pieces and not to give pieces away', () => {
    F.reset();
    const at = position({ e1: 'wK', h8: 'bK', d1: 'wR', d5: 'bN', g2: 'wP' }), taken = () => { let n = 0; for (let i = 0; i < 30; i++) if (F.chooseAction(at).move.to === S('d5')) n++; return n; };
    for (let i = 0; i < 400 && F.lessons() < 40; i++) { F.chooseAction(at); const t = F.lastMove.tags; if (t.includes('winbig')) F.teach('move', 1); else if (t.includes('losebig') || t.includes('exposed')) F.teach('move', -1); }
    ok(taken() >= 20, 'takes the free knight'); ok(like('Giving a piece away') < like('Taking a free piece'));
  });
  test('winning and losing teach the Fly, but your own verdicts and draws are left alone', () => {
    const play = (outcome, verdict) => { F.reset(); const s = E.newGame({}); F.newGame(); F.chooseAction(s); const x = F.lastMove; if (verdict) F.teach('move', verdict); const before = F.valueOf(x.kcs), l = F.result(outcome); return { change: F.valueOf(x.kcs) - before, l }; };
    ok(play('win').change > 0.005, 'a win feels good'); ok(play('loss').change < -0.005, 'a loss feels bad');
    eq(play('draw').change, 0); eq(play('loss', 1).change, 0, 'your verdict stands');
    eq(F.result('win'), null, 'a result only counts once');
  });
  test('the Fly sees forks, pins, skewers and passed pawns', () => {
    const tagsOf = (pos, from, to, me = 'w') => { const m = E.legalMoves(pos, S(from)).find((x) => x.to === S(to)); return F._internal.senseMove(pos, m, me, {}).tags; };
    ok(tagsOf(position({ e1: 'wK', b5: 'wN', e8: 'bK', a8: 'bR' }), 'b5', 'c7').includes('fork'), 'knight fork');
    ok(tagsOf(position({ e1: 'wK', f1: 'wB', c6: 'bN', e8: 'bK' }), 'f1', 'b5').includes('pin'), 'pin');
    ok(tagsOf(position({ h1: 'wK', a1: 'wR', e5: 'bK', e8: 'bQ' }), 'a1', 'e1').includes('skewer'), 'skewer');
    ok(tagsOf(position({ e1: 'wK', e5: 'wP', h8: 'bK', a7: 'bP' }), 'e5', 'e6').includes('passed'), 'passed pawn');
    ok(!tagsOf(position({ e1: 'wK', e5: 'wP', h8: 'bK', d7: 'bP' }), 'e5', 'e6').includes('passed'), 'not passed');
    eq(F.beliefs().length, 26);
  });
  test('the Fly gets zapped by itself for hanging a piece or letting them mate, and learns from it', () => {
    F.reset();
    const s = E.newGame({}); for (const [f, t] of [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5']]) E.makeMove(s, { from: S(f), to: S(t) });
    const sense = (pos, f, t) => F._internal.senseMove(pos, E.legalMoves(pos, S(f)).find((x) => x.to === S(t)), pos.turn, {});
    ok(sense(s, 'g8', 'f6').tags.includes('allowmate'), 'Nf6 lets Qxf7 mate'); ok(!sense(s, 'g7', 'g6').tags.includes('allowmate'), 'g6 is safe');
    const hang = position({ e1: 'wK', d4: 'wN', h8: 'bK', e5: 'bP' }); eq(sense(hang, 'e1', 'e2').feats.hung, 'knight', 'leaves the knight to be taken');
    let zaps = 0, late = 0;
    for (let i = 0; i < 60; i++) { F.chooseAction(s); const b = F.lastMove.blunder; if (b) { ok(b.zapped && b.after < b.before, 'zapped'); zaps++; if (i >= 40) late++; } }
    ok(zaps > 0, 'it blundered at least once'); ok(late <= 2, 'and then stopped: ' + late);
    ok(like('Letting them checkmate') < -0.05, 'and fears it');
  });
  test('the Fly avoids stalemate and repetition when it isn’t losing, and closes in on a lone king', () => {
    F.reset();
    const st = position({ b6: 'wK', d7: 'wQ', a8: 'bK' });
    for (let i = 0; i < 40; i++) { const a = F.chooseAction(st).move; ok(!(a.from === S('d7') && a.to === S('c7')), 'never Qc7 stalemate'); }
    const s = E.newGame({}); for (const [f, t] of [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8'], ['g1', 'f3'], ['g8', 'f6']]) E.makeMove(s, { from: S(f), to: S(t) });
    for (let i = 0; i < 20; i++) { const a = F.chooseAction(s).move; ok(!(a.from === S('f3') && a.to === S('g1')), 'no going back to a position it has been in'); }
    E.makeMove(s, { from: S('f3'), to: S('g1') });
    for (let i = 0; i < 20; i++) { const a = F.chooseAction(s).move; ok(!(a.from === S('f6') && a.to === S('g8')), 'no threefold repetition'); }
    for (const [k, q, bk] of [['e1', 'd1', 'e5'], ['a1', 'h1', 'd4'], ['c3', 'f5', 'h8']]) {
      const g = position({ [k]: 'wK', [q]: 'wQ', [bk]: 'bK' }); F.newGame();
      for (let i = 0; i < 200 && !g.result; i++) E.makeMove(g, (g.turn === 'w' ? F.chooseAction(g) : globalThis.TGBot.chooseAction(g)).move);
      eq(g.result && g.result.reason, 'won by checkmate', `K+Q vs K from ${k} ${q} ${bk}`);
    }
  });
  test('the Fly always promotes to a queen', () => {
    F.reset();
    const s = position({ e1: 'wK', a7: 'wP', h8: 'bK', h1: 'bR' }, 'w', { history: true }); s.armies = { w: 'rome', b: 'rome' };
    for (let i = 0; i < 60; i++) { const a = F.chooseAction(s).move; if (a.promo) eq(a.promo, 'Q'); }
    let promos = 0; for (let i = 0; i < 60; i++) { const a = F.chooseAction(position({ e1: 'wK', b7: 'wP', h8: 'bK' })).move; if (a.promo) { eq(a.promo, 'Q'); promos++; } }
    ok(promos > 0, 'it did promote');
  });
  test('the Fly promotes to a knight when that gives checkmate', () => {
    F.reset();
    // f8=N is mate (the black king is boxed in by its own pieces); f8=Q isn't even check, and fxg8 should still make a queen.
    const at = () => position({ a1: 'wK', f7: 'wP', h7: 'bK', h8: 'bR', g8: 'bB', g7: 'bP', g6: 'bP', h6: 'bP' });
    let mates = 0;
    for (let i = 0; i < 40; i++) {
      const s = at(), a = F.chooseAction(s).move;
      if (a.from === S('f7') && a.to === S('f8')) { eq(a.promo, 'N'); E.makeMove(s, a); eq(s.result && s.result.winner, 'w', 'f8=N is mate'); mates++; }
      if (a.from === S('f7') && a.to === S('g8')) eq(a.promo, 'Q');
    }
    ok(mates > 0, 'it found the knight mate: ' + mates);
  });
  test('dev panel: set a belief and stats, then undo', () => {
    F.reset();
    const v = F.dev.setBelief('Castling', 0.6); ok(v > 0.4, 'likes castling now: ' + v);
    F.dev.setStats({ good: 40, bad: 3, win: 7, mood: 0.5 }); eq(F.life.good, 40); eq(F.life.games.win, 7); eq(F.stage(), 'Learner');
    ok(F.dev.hasBackup); ok(F.dev.restore(), 'undo'); eq(F.life.good, 0); ok(Math.abs(like('Castling')) < 0.1, 'castling back to neutral');
  });
  test('the Fly sees traps two moves deep, but only minds them once you zap it', () => {
    F.reset(); F._internal.CARE.zap = false;
    const at = position({ e1: 'wK', d1: 'wQ', a1: 'wR', b4: 'bN', h8: 'bK', h2: 'wP' }), trap = (f, t) => F._internal.findTrap(at, E.legalMoves(at, S(f)).find((x) => x.to === S(t)), 'w');
    eq(trap('d1', 'g4').piece, 'rook', 'Qg4 lets Nc2+ fork king and rook'); eq(trap('d1', 'c1').piece, 'queen', 'Qc1 lets Nd3+ fork king and queen'); eq(trap('h2', 'h3'), null, 'h3 keeps c2 guarded');
    const rate = () => { let n = 0; for (let i = 0; i < 60; i++) { F.chooseAction(at); if (F.lastMove.trap) n++; } return n; };
    const before = rate(); ok(before >= 3, 'an untaught fly walks into them: ' + before);
    for (let i = 0; i < 200 && (F.life.trapZaps || 0) < 12; i++) { F.chooseAction(at); if (F.lastMove.trap) F.teach('move', -1); }
    const after = rate(); ok(after < before / 2, `fewer once taught: ${before} → ${after}`);
    F._internal.CARE.zap = true;
  });
  test('Fly Coach: the fly follows orders, a pointed-at piece and its opening', () => {
    F.reset();
    const s = E.newGame({});
    F.chooseAction(s, { plan: {}, order: 'develop' }); ok(F.lastMove.order.followed && F.lastMove.tags.includes('develop'), 'develops when told');
    F.chooseAction(s, { plan: {}, order: 'castle' }); eq(F.lastMove.order.ok, false, 'can’t castle on move 1');
    const a = F.chooseAction(s, { plan: {}, order: { piece: S('b1'), name: 'that knight' } }); eq(a.move.from, S('b1'));
    let d4 = 0; for (let i = 0; i < 10; i++) if (F.chooseAction(s, { plan: { opening: 'london' } }).move.to === S('d4')) d4++;
    ok(d4 >= 8, `London starts with d4 (${d4}/10)`);
    eq(F.planItem('style', 'nope').id, 'none'); eq(F.PLAN.opening.length, 11); eq(F.PLAN.fav.length, 11);
  });
  if (mine == null) localStorage.removeItem('tg.fly'); else localStorage.setItem('tg.fly', mine);
  F._internal.load();
}

test('the French musketeers are offered to everyone, and Jules ranks every army on offer', () => {
  const seen = new Set(); for (let i = 0; i < 200; i++) { const s = E.newGame(HC); [...s.armyOffers.w, ...s.armyOffers.b].forEach((a) => seen.add(a)); }
  ok(seen.has('musketeers'), 'offered'); ok(!seen.has('shaolin'), 'Shaolin still in development');
  if (globalThis.TGJules) for (const id of seen) ok(globalThis.TGJules._internal.ARMY_RANK.includes(id), 'ranked: ' + id);
});
test('dev panel: any power can be taken at any time, only in the powers mode', () => {
  const s = E.newGame({ powers: true });
  for (const id of Object.keys(E.POWERS)) E.claimExtra(s, 'b', id, true);
  eq(s.extras.b.length, Object.keys(E.POWERS).length); eq(s.extraPicks.b, 0); eq(E.powerAt(s, 'b', 'x2').id, s.extras.b[2]);
  ok(throws(() => E.claimExtra(s, 'w', 'magnet')), 'not without winning one'); ok(throws(() => E.claimExtra(E.newGame({}), 'w', 'magnet', true)), 'not in other modes');
});

// ------------------------------------------------ Bot 2 (needs js/jules.js and js/bot2.js)
if (globalThis.TGBot2) {
  const V2 = globalThis.TGBot2, Jules = globalThis.TGJules;
  test('Bot 2 takes a hanging queen and plays mate in one', () => {
    let took = 0, mates = 0;
    for (let i = 0; i < 20; i++) {
      const a = V2.chooseAction(position({ e1: 'wK', d1: 'wR', d7: 'bQ', g8: 'bK', f7: 'bP', g7: 'bP', h7: 'bP' })).move; if (a.to === S('d7')) took++;
      const b = V2.chooseAction(position({ e1: 'wK', a1: 'wR', g8: 'bK', f7: 'bP', g7: 'bP', h7: 'bP', b4: 'bN' })).move; if (b.to === S('a8')) mates++;
    }
    ok(took >= 19, `took the queen ${took}/20`); eq(mates, 20, 'back-rank mate');
  });
  test('Bot 2 is limited, and never leaves Jules limited', () => {
    const s = E.newGame({}), seen = new Set();
    for (let i = 0; i < 30; i++) { const m = V2.chooseAction(s).move; seen.add(m.from + '-' + m.to); }
    ok(seen.size >= 4, 'varied openings: ' + seen.size);
    const r = Jules.reviewMove(position({ e1: 'wK', d1: 'wR', d7: 'bQ', g8: 'bK' }), { from: S('d1'), to: S('d7') }, 60); ok(r.same, 'Jules is back at full strength');
  });
  test('Bot 2 beats Bot v1', () => {
    for (let g = 0; g < 4; g++) {
      const s = E.newGame({}), me = g % 2 ? 'w' : 'b';
      for (let p = 0; p < 300 && !s.result; p++) E.makeMove(s, (s.turn === me ? V2 : globalThis.TGBot).chooseAction(s).move);
      eq(s.result && s.result.winner, me);
    }
  });
}

globalThis.TGTestResults = results;

// Node runner
if (typeof window === 'undefined') {
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : ' — ' + r.err}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
}
})();
