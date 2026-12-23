# Gregorious Gambit

Chess with secrets. Pick a game mode, then play a friend on the same device (pass & play) or online.

## Game modes

| Mode | What it does |
|---|---|
| **Secret Queen** | You keep your normal queen and also pick one pawn to be a second, secret queen. It looks like a pawn and stays disguised as long as it moves like one. The first time it makes a move only a queen could, it's revealed. |
| **Traitor** | Secretly mark one enemy piece. Once per game, use your turn to move it as if it were yours, including capturing its own teammates. |
| **Hidden Objective** | Each player draws a secret goal (e.g. *capture both enemy knights*, *land a knight on the enemy back rank*). Complete it, or checkmate the king, to win. |
| **Secret Swap** | Once per game, swap the true identities of two of your pieces. To your opponent they keep their old look until one moves in a way its disguise couldn't. |
| **Landmine** | Each player secretly plants 2 mines in the opponent's half. Any enemy piece except the king that lands on one is blown up. (If the blast would expose that piece's own king, the mine fizzles instead.) |
| **Prophecy** | After your move, secretly predict your opponent's reply. If they play exactly that, your next turn is a double move (lost if the first move gives check). Recharges 5 turns after each use. |
| **Shapeshifter** | Secretly pick one of your pieces. Each time it captures, it becomes the piece it captured, but keeps its old look until it moves in a way that look couldn't, or gives check. |
| **Gambler's Gambit** | Every capture spins a wheel, with odds based on piece value. The winner takes the other piece, and only the king always wins. Earn coins and spend your turn buying new pieces in the shop. If a lost spin exposes your king, you move again. |
| **Historical Chess** | Each player is offered 3 different historical armies (Roman Legion, Mongol Horde, Samurai Japan, Vikings, Ottomans, the French King's Musketeers and more, plus factions like the Golden Age Pirates, led by Davey Jones with his hidden heart, and the Gladiators) and picks one. Each army's special units move in their own way: cannons fire over pieces, longbows and bombards shoot without moving, chariots jump, raiders hop twice. A promoting pawn can become one of its army's special pieces. |
| **Fly Coach** | Your fly plays and you coach it. Before the game, secretly pick its opening, strategy, playstyle and favourite move (10 of each). During the game it moves by itself after 5 seconds; shout orders (*Attack!*, *Defend!*, *Castle!*…), tap one of your pieces to make it move that one (no premoves: it always plays its own moves), and reward or zap its moves. Against Bot v1, Bot 2 or Jules, or another coach's fly online. Online games count on the **fly leaderboard**. |
| **Shuffle** | Every game is a different mode, picked at random (never the same one twice in a row). When a game ends, the next mode is shown and starts by itself after 8 seconds; press *Stop* to take a break. Works against the bots, in pass & play and online, where the host picks for both players. |
| **"Regular chess"** | chess but normal |

## Base rules

Full standard chess, matching the official FIDE rules and chess.com's automatic draws:

- **Checkmate wins.** You can never make a move that leaves your own king in check (pins, no king next to king).
- **Castling:** king and rook unmoved, squares between empty, king not in check, not passing through or landing on an attacked square.
- **En passant** only on the move right after the two-square pawn push.
- **Promotion** to queen, rook, bishop or knight.
- **Draws:** stalemate, threefold repetition, the 50-move rule, insufficient material, or agreement (all declared automatically).

Each player has **10 minutes** on a countdown clock. Running out of time loses, unless the opponent can't possibly checkmate (bare king, or king and one bishop or knight), which is a draw.

With hidden pieces, the game judges everything using each piece's true identity, like an arbiter who can see the whole board. A disguised piece that gives check is revealed immediately.

## Play

No install, no build step: **double-click `index.html`** and it opens in your browser.

- **Pass & Play:** two players on one device. A privacy screen hides the board between turns.
- **Premoves:** in online and bot games, move during your opponent's turn to queue moves (shown in red). Right-click to cancel.
- **Play Bot:** play a computer opponent in any mode (you get White or Black at random):
  - **Bot v1**, a friendly sparring partner.
  - **Bot 2**, the medium opponent: it thinks with Jules's search but only looks two moves (one each) ahead and misjudges positions a little, so it takes what you leave hanging but still falls for deeper plans.
  - **Jules**, a real chess engine: alpha-beta search with iterative deepening, quiescence search, a transposition table and move-ordering heuristics, thinking up to about 2.5 seconds a move. It plays every mode deliberately (mines on your knights' squares, your queen as its traitor, a pawn shapeshifter, searched traitor moves and swaps, prophecies from its own analysis, steering toward its hidden objective). It plays fair: it only knows what Black can see.
  - **The Fly**, a small living creature with a fruit fly's learning circuit. It starts with no opinion about any move and learns from you and from its results: after each move, reward it with sugar or zap it, and a win or loss gently does the same to the moves that led there. It also zaps itself, with no teacher needed, when a move leaves a piece to be taken or lets the other side checkmate it while a safer move was there, so it soon stops blundering. It also looks two moves ahead at the moves it's tempted by and spots traps (a reply that forks, double-attacks or mates whatever it does next), but it only starts avoiding them once you zap it for walking into one. Unless it's losing, it never takes a draw: it won't stalemate, repeat a position or let the game run out, and when it's well ahead in an endgame it boxes the enemy king in until it's checkmate. Its brain copies the mushroom body (2,000 Kenyon cells, about 5% active at once, 14 output neurons, dopamine that weakens the links it just used), with connection strengths and the 3D brain shape taken from [Virtual Fly Brain](https://virtualflybrain.org). It notices 26 kinds of move, from taking a free piece to forks, pins, skewers, discovered attacks, sacrifices, passed pawns, rooks on open files and en passant, and *My Fly* shows what it thinks of each. It also lives there between games: it has moods and habits you can teach too, and a wardrobe (high-top sneakers on all six feet, sunglasses, a baseball cap, a chain and a bow tie). Its brain is saved in the browser, and games against it have no clock. Code: `js/fly.js` (brain and life), `js/fly-ui.js` (what you see), `js/fly-data.js` (brain data).
  - *Fly brain credits:* region shapes adapted from the JRC 2018 templates (Bogovic et al. 2020), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), non-commercial use only; neuron tracings simplified from the Male CNS connectome (Berg et al. 2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Play Online:** click *Play Online → Create Game*, then *Copy invite link* and send it to a friend.
  Clicking the link joins your game instantly (or they can type the 5-letter code under *Join a game*). Colours are picked at random.
- **Find Opponent:** *Play Online → Find Opponent* matches you with any other player searching for the same mode.
  Both players need the game (the files, or a hosted copy) and an internet connection.

Online play runs through **Supabase Realtime** (the same project as Charmed Hold'em), so it works on any network, including ones that block direct connections between devices. The two players' browsers agree on a key and encrypt every message (ECDH + AES-GCM), so nobody else who finds the channel can read the game. If Supabase can't be reached, the game falls back to connecting the browsers directly with [PeerJS](https://peerjs.com). Random matchmaking pairs players waiting in each mode's lobby in the order they arrived. Both browsers hold the full game state, so a player who opens the browser's developer tools could still peek at their opponent's secrets. It's built for friendly games.

**Play it online:** https://oksem42.github.io/twisted-gambit/ (hosted with GitHub Pages; send friends this link).

## Accounts and ratings

Players can sign in with a **username and password** (sidebar, bottom). Online games between two signed-in players are **rated** per mode (everyone starts at 1200; a win is **+50**, a loss **−50**, a draw changes nothing; your overall rating is the **average of the modes you've played**), and games against Bot v1, Bot 2 and Jules are saved to each player's stats. A rated game counts only when **both** players' browsers report the same result, and the ratings are calculated by the database itself, so nobody can edit their own rating.

One-time setup in the Supabase project (the same one used for online play):

1. **SQL Editor → New query**: paste all of `supabase-accounts.sql` and click **Run**. (Safe to run again.)
   Then run `supabase-elo.sql`, `supabase-safety.sql` and `supabase-modes.sql` too (rating rules, the rating floor, blocking and reporting). Reports appear in **Table Editor → gg_player_reports**.
2. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email", then **Save**. Accounts use made-up addresses like `name@players.gerasimos-gambit.com`, which are never emailed.

   If you set this up before Bot 2 existed, run `supabase-bot-2.sql` once so games against it are saved to stats.
3. **Friends and achievements:** also run all of `supabase-social.sql` the same way (after `supabase-accounts.sql`).
4. **Fly leaderboard:** run `supabase-flies.sql` (after `supabase-accounts.sql`). It stores each player's fly (name, outfit, lesson count and rating, never the brain) and rates online Fly Coach games the same way as player games: both coaches must report the same result, +50 / −50.

**Friends:** add people by username (the sidebar's *Friends*). Friends see who's online, their rating and your head-to-head record, and can invite each other to a game with one click; the invite pops up on the friend's screen within about 20 seconds.

**Achievements:** 16 to unlock, one or two for each twist plus some rare ones (including *Impossible*: beat Jules). The *Achievements* tab shows which you've unlocked and which are still to do. They count in games against the bots and online, not pass & play. Signed in, they're saved to your account; signed out, they're kept in the browser and move to the first account that signs in. They're checked in the player's own browser, so unlike ratings they could be faked by someone determined.

Usernames are 3–16 letters, numbers or underscores. There's no password reset by email; you can delete or change a player in **Authentication → Users**.

## Tests

The rules engine (`js/engine.js`) is plain JavaScript with no DOM. Tests live in `tests/engine.test.js`:

- in a browser: open `tests/index.html`
- with Node 18+: `node tests/engine.test.js`

## Project layout

```
index.html        page shell
style.css         chess.com-inspired dark theme: sidebar, green board, tabbed side panel
js/engine.js      rules: move generation, game modes, win conditions
js/pieces.js      original SVG piece set
js/icons.js       original line icons
js/ui.js          board, input, secret setup, pass-and-play and online play, Fly Coach
js/fly.js         the Fly's brain, life, and the coach's game plans and orders
js/fly-ui.js      the Fly on screen: terrarium, 3D brain, wardrobe
tests/            engine tests
```

An earlier experimental **Bluff Moves** mode is removed for now; it's in the git history if it comes back.

## Ideas for next steps

- A simple AI opponent
- Move animations
- More objectives and modes
