(function () {
// Bot v2: the medium opponent, between Bot v1 and Jules.
// It thinks with Jules's search but only looks a couple of moves ahead and misjudges positions a little,
// so it takes what you leave hanging and defends its own pieces, and still falls for deeper plans.
const E = globalThis.TGEngine, Bot = globalThis.TGBot, Jules = globalThis.TGJules;
const LIMIT = { depth: 2, noise: 60, slip: 0.12 };

/** Secret setup: varied like Bot v1's, but it never wastes the traitor on a pawn. */
function setup(s, c) {
  Bot.setup(s, c);
  if (s.twists.traitor) {
    const good = []; s.board.forEach((p, i) => { if (p && p.owner !== c && p.type !== 'K' && p.type !== 'P') good.push(i); });
    if (good.length) E.setTraitor(s, c, good[Math.floor(Math.random() * good.length)]);
  }
}
const chooseAction = (s, opts = {}) => Jules.chooseAction(s, { ms: opts.ms || 900, limit: LIMIT });
/** It takes a draw unless it's clearly better. */
const acceptsDraw = (s) => Jules.acceptsDraw(s, 60);
const pickPush = (s) => Jules.pickPush(s, 12);

globalThis.TGBot2 = { NAME: 'Bot v2', LIMIT, setup, chooseAction, acceptsDraw, pickPush };
})();
