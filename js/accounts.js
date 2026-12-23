(function () {
// Accounts for Gregorious Gambit, on the same Supabase project as online play (see supabase-accounts.sql).
// Players sign in with a username and password. Supabase needs an email address, so each username gets a
// made-up one (name@players.gerasimos-gambit.com) that is never sent mail ("Confirm email" is turned off).
const Relay = globalThis.TGRelay;
const DOMAIN = 'players.gerasimos-gambit.com';
const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
let client = null, profile = null, ratings = {}, problem = '', seq = 0;
const listeners = [];
const emailFor = (name) => `${name.trim().toLowerCase()}@${DOMAIN}`;
const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

async function need() {
  if (!Relay || !Relay.available()) throw new Error('Accounts need an internet connection.');
  if (!client) {
    try { client = await Relay.load(); } catch { throw new Error('Could not reach the account server. Check your internet connection.'); }
  }
  return client;
}
function friendly(e) {
  const m = String((e && (e.message || e.msg || e.error_description)) || e || '');
  const code = e && e.code;
  if (/gg_fl(y|ies)/.test(m)) return 'The fly leaderboard isn’t set up on the server yet: run supabase-flies.sql in Supabase (see the README).';
  if (/bad mode|_mode_check/.test(m)) return 'This mode isn’t rated on the server yet: run supabase-modes.sql in Supabase (see the README).';
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883' || /gg_|schema cache|does not exist/.test(m)) {
    return 'Accounts aren’t set up on the server yet: run supabase-accounts.sql in Supabase (see the README).';
  }
  if (/already registered|Database error saving new user|duplicate key/i.test(m)) return 'That username is taken.';
  if (/signups? (are |is )?(not allowed|disabled)/i.test(m)) return 'New sign-ups are turned off in Supabase.';
  if (/rate limit/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  if (/email/i.test(m) && /invalid|not authorized/i.test(m)) return 'Supabase didn’t accept the sign-up. Check the "Confirm email" setting in the README.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Could not reach the account server. Check your internet connection.';
  return m || 'Something went wrong.';
}

async function loadMe() {
  const mine = ++seq; // a slower, older check must not overwrite a newer sign-in
  const { data: s } = await client.auth.getSession();
  const user = s && s.session && s.session.user;
  if (mine !== seq) return;
  if (!user) { profile = null; ratings = {}; return; }
  const { data, error } = await client.from('gg_profiles').select('id, username, display').eq('id', user.id).maybeSingle();
  if (mine !== seq) return;
  if (error) { problem = friendly(error); profile = null; return; }
  profile = data || null;
  await loadRatings();
}
async function loadRatings() {
  if (!profile) return;
  const { data } = await client.from('gg_ratings').select('*').eq('player', profile.id);
  ratings = Object.fromEntries((data || []).map((r) => [r.mode, r]));
  emit();
}

async function init() {
  try {
    await need();
    await loadMe();
    client.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { profile = null; ratings = {}; emit(); } });
  } catch { /* offline: accounts just stay signed out */ }
  emit();
}

async function signUp(name, password) {
  name = name.trim();
  if (!NAME_RE.test(name)) throw new Error('Usernames are 3 to 16 letters, numbers or underscores.');
  if (password.length < 6) throw new Error('Passwords need at least 6 characters.');
  const c = await need();
  const free = await c.rpc('gg_username_free', { p_username: name });
  if (free.error) throw new Error(friendly(free.error));
  if (free.data === false) throw new Error('That username is taken.');
  const { data, error } = await c.auth.signUp({ email: emailFor(name), password, options: { data: { app: 'gerasimos', username: name } } });
  if (error) throw new Error(friendly(error));
  if (!data.session) throw new Error('The account was made, but Supabase is waiting for an email confirmation that will never come. Turn off "Confirm email" in Supabase (see the README), then sign in.');
  await loadMe();
  if (!profile) throw new Error(problem || 'The account was made, but its profile is missing.');
  emit();
  return profile;
}
async function signIn(name, password) {
  const c = await need();
  const { error } = await c.auth.signInWithPassword({ email: emailFor(name), password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'Wrong username or password.' : friendly(error));
  await loadMe();
  if (!profile) { await c.auth.signOut(); throw new Error(problem || 'That account has no Gregorious Gambit profile.'); }
  emit();
  return profile;
}
async function signOut() {
  try { if (client) await client.auth.signOut(); } catch { /* already gone */ }
  profile = null; ratings = {};
  emit();
}

/** Report how an online game ended. Returns { pending } until the opponent reports too, then the finished game. */
async function report(gid, mode, color, outcome, opponent) {
  const c = await need();
  const { data, error } = await c.rpc('gg_report', { p_gid: gid, p_mode: mode, p_color: color, p_outcome: outcome, p_opponent: opponent });
  if (error) throw new Error(friendly(error));
  if (data && data.rated) loadRatings();
  return data;
}
async function gameResult(gid) {
  const c = await need();
  const { data } = await c.from('gg_games').select('*').eq('gid', gid).maybeSingle();
  if (data && data.rated) loadRatings();
  return data;
}
async function reportBot(bot, mode, outcome) {
  if (!profile) return;
  try { await (await need()).rpc('gg_bot_result', { p_bot: bot, p_mode: mode, p_outcome: outcome }); } catch { /* stats only */ }
}
async function getProfile(username) {
  const { data, error } = await (await need()).rpc('gg_profile', { p_username: username });
  if (error) throw new Error(friendly(error));
  return data;
}
/** The top-rated players overall (only players with at least one rated game). */
async function leaderboard(limit = 5) {
  const c = await need();
  const { data, error } = await c.from('gg_ratings').select('rating, games, wins, gg_profiles(display)')
    .eq('mode', 'all').gt('games', 0).order('rating', { ascending: false }).limit(limit);
  if (error) throw new Error(friendly(error));
  return (data || []).map((r) => ({ name: r.gg_profiles && r.gg_profiles.display, rating: r.rating, games: r.games, wins: r.wins }));
}
// ---------------------------------------------------------------- friends
async function call(fn, args) {
  const { data, error } = await (await need()).rpc(fn, args || {});
  if (error) throw new Error(/does not exist|schema cache|PGRST202/.test(error.message + error.code) ? 'Friends aren’t set up on the server yet: run supabase-social.sql in Supabase.' : error.message.replace(/^.*?: /, ''));
  return data;
}
const friendsList = () => call('gg_friends_list');
const addFriend = (username) => call('gg_friend_request', { p_username: username });
const respondFriend = (username, accept) => call('gg_friend_respond', { p_username: username, p_accept: accept });
const removeFriend = (username) => call('gg_friend_remove', { p_username: username });
const ping = () => (profile ? call('gg_ping').catch(() => []) : Promise.resolve([]));
const invite = (username, code, mode) => call('gg_invite', { p_username: username, p_code: code, p_mode: mode });
async function myAchievements() {
  if (!profile) return [];
  const { data } = await (await need()).from('gg_achievements').select('code, earned_at').eq('player', profile.id);
  return data || [];
}
const award = (codes) => (profile && codes.length ? call('gg_award', { p_codes: codes }).catch(() => {}) : Promise.resolve());
const blockPlayer = (username) => call('gg_block', { p_username: username });
const unblockPlayer = (username) => call('gg_unblock', { p_username: username });
const myBlocks = () => (profile ? call('gg_my_blocks').catch(() => []) : Promise.resolve([]));
const reportPlayer = (username, reason, note, game) => call('gg_report_player', { p_username: username, p_reason: reason, p_note: note || '', p_game: game || '' });
const inviteDone = (id) => call('gg_invite_done', { p_id: id }).catch(() => {});

async function ratingOf(uid, mode) {
  try {
    const { data } = await (await need()).from('gg_ratings').select('rating').eq('player', uid).eq('mode', mode).maybeSingle();
    return data ? data.rating : 1200;
  } catch { return null; }
}

// ---------------------------------------------------------------- flies (Fly Coach)
/** Put your fly's name, outfit and lesson count on the server (it never sends the brain itself). */
async function saveFly(card) {
  if (!profile) return null;
  const { data, error } = await (await need()).rpc('gg_fly_save', { p_name: card.name, p_look: card.look || {}, p_lessons: card.lessons || 0 });
  if (error) throw new Error(friendly(error));
  return data;
}
async function flyLeaderboard(limit = 10) {
  const { data, error } = await (await need()).from('gg_flies').select('name, look, rating, games, wins, losses, draws, lessons, gg_profiles(display)')
    .order('rating', { ascending: false }).order('games', { ascending: false }).order('lessons', { ascending: false }).limit(limit);
  if (error) throw new Error(friendly(error));
  return (data || []).map((r) => ({ ...r, coach: r.gg_profiles && r.gg_profiles.display }));
}
async function flyOf(uid) {
  const { data, error } = await (await need()).from('gg_flies').select('*').eq('owner', uid).maybeSingle();
  if (error) throw new Error(friendly(error));
  return data;
}
const flyRatingOf = (uid) => flyOf(uid).then((f) => (f ? f.rating : 1200)).catch(() => null);
async function reportFly(gid, color, outcome, opponent) {
  const { data, error } = await (await need()).rpc('gg_fly_report', { p_gid: gid, p_color: color, p_outcome: outcome, p_opponent: opponent });
  if (error) throw new Error(friendly(error));
  return data;
}
async function flyGameResult(gid) {
  const { data } = await (await need()).from('gg_fly_games').select('*').eq('gid', gid).maybeSingle();
  return data;
}

globalThis.TGAccounts = {
  saveFly, flyLeaderboard, flyOf, flyRatingOf, reportFly, flyGameResult,
  NAME_RE, init, signUp, signIn, signOut, report, gameResult, reportBot, getProfile, ratingOf, leaderboard,
  friendsList, addFriend, respondFriend, removeFriend, ping, invite, inviteDone, myAchievements, award, blockPlayer, unblockPlayer, myBlocks, reportPlayer,
  onChange: (f) => listeners.push(f),
  me: () => profile,
  rating: (mode) => (ratings[mode] ? ratings[mode].rating : 1200),
  record: (mode) => ratings[mode] || null,
};
})();
