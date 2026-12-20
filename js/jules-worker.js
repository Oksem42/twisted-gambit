// Runs Jules's search in the background so the board stays usable (premoves, clocks) while it thinks.
importScripts('engine.js', 'jules.js');

self.onmessage = (e) => {
  const { id, game, ms, limit } = e.data; // limit: the weaker settings Bot v2 plays with
  let action = null;
  try { action = self.TGJules.chooseAction(game, { ms, limit }); } catch { /* the page falls back */ }
  self.postMessage({ id, action });
};
