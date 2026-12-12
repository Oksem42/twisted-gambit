(function () {
// What you see of the Fly: the creature in its terrarium, its real 3D brain lighting up as it thinks, and the lesson buttons.
const F = globalThis.TGFly, D = globalThis.TGFlyData, I = globalThis.TGIcons;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), pick = (a) => a[Math.floor(Math.random() * a.length)];
const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = document.createElement('div');
el.className = 'fly-box';
el.innerHTML = `
  <div class="fly-head"><b class="fly-name"></b><span class="fly-stage"></span><span class="fly-feel"></span></div>
  <div class="fly-home"><canvas class="fly-world"></canvas><div class="fly-say" role="status" aria-live="polite"></div></div>
  <div class="fly-teach">
    <button class="fly-btn good" data-fly="good"><span class="fly-drop"></span>Good!</button>
    <button class="fly-btn bad" data-fly="bad"><span class="fly-zap"></span>Bad!</button>
  </div>
  <div class="fly-lesson"></div>
  <div class="fly-brain"><canvas class="fly-cortex" aria-label="The fly's brain in 3D. Drag to turn it."></canvas><div class="fly-phase"></div></div>
  <div class="fly-vote"><span>Stay away</span><div class="fly-bar"><i></i></div><span>Go for it</span></div>
  <div class="fly-options"></div>
  <div class="fly-more"></div>`;
const q = (s) => el.querySelector(s), world = q('.fly-world'), cortex = q('.fly-cortex');
let mode = 'move', onReply = null;

// ---------------------------------------------------------------- the brain
const decode = (t) => { const bin = atob(t), a = new Float32Array(bin.length); for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i) * 2.5; return a; };
const HUE = { eye: [90, 170, 255], link: [120, 220, 255], memory: [190, 130, 255], choice: [245, 200, 90], body: [120, 150, 140], smell: [120, 170, 120], other: [105, 105, 115], brake: [160, 160, 190], approach: [120, 220, 90], avoid: [255, 130, 70], sugar: [255, 215, 70], shock: [255, 70, 90] };
const regions = D.REGIONS.map(([ab, name, sys, , pts]) => ({ ab, name, sys, p: decode(pts) }));
const neurons = D.NEURONS.map(([name, sys, lines]) => ({ name, sys, lines: lines.map(decode) }));
const glow = {}; Object.keys(HUE).forEach((k) => { glow[k] = 0; });
const kcAt = new Float32Array(F.KC * 3), kcGlow = new Float32Array(F.KC); // Kenyon cell bodies sit around the calyx
{ const ca = regions.find((r) => r.ab === 'CA').p, n = ca.length / 3; let h = 7; const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 1 | 0; return ((h >>> 8) & 0xffff) / 65535; };
  for (let k = 0; k < F.KC; k++) { const i = Math.floor(rnd() * n) * 3; kcAt[k * 3] = ca[i] + (rnd() - 0.5) * 16; kcAt[k * 3 + 1] = ca[i + 1] + (rnd() - 0.5) * 16; kcAt[k * 3 + 2] = ca[i + 2] + rnd() * 14; } }
let yaw = 0.35, tilt = 0.08, spin = calm ? 0 : 1, grab = null, queue = [], phase = '';
const later = (ms, fn) => queue.push([performance.now() + ms, fn]);
const setPhase = (t) => { phase = t; q('.fly-phase').textContent = t; };
const fire = (kcs, v = 1) => { for (const k of kcs) kcGlow[k] = v; };
function showVote(v) { const i = q('.fly-bar i'); i.style.left = `${v < 0 ? 50 + v * 50 : 50}%`; i.style.width = `${Math.abs(v) * 50}%`; i.className = v < 0 ? 'no' : 'go'; }
/** Play a thought through the real route: eyes, then memory cells, then the vote. */
function showThought(x) {
  queue = []; const f = clamp(x.value * (x.force || 1), -1, 1);
  glow.eye = 1; setPhase('Eyes: looking at the board');
  later(280, () => { glow.link = 1; });
  later(480, () => { glow.memory = 1; fire(x.kcs); setPhase(`Memory: ${F.ACTIVE} of ${F.KC.toLocaleString('en-US')} cells light up`); });
  later(760, () => { glow.brake = 1; });
  later(1050, () => { glow.choice = 0.8; glow.approach = clamp(0.35 + f); glow.avoid = clamp(0.35 - f); showVote(f); setPhase(Math.abs(f) < 0.06 ? 'Vote: no feelings yet, just guessing' : f > 0 ? 'Vote: go for it' : 'Vote: did it anyway, with a bad feeling'); });
}
function showLesson(x) {
  queue = []; fire(x.kcs); glow.memory = 0.7; glow[x.sign > 0 ? 'sugar' : 'shock'] = 1.6;
  setPhase(x.sign > 0 ? 'Sugar dopamine: “stay away” links get weaker' : 'Shock dopamine: “go for it” links get weaker');
  later(700, () => { showVote(clamp(x.after * x.force, -1, 1)); });
}
function fit(c) { const r = c.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * d), H = Math.round(r.height * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return [c.getContext('2d'), W, H, d]; }
function drawBrain(dt, t) {
  const [g, W, H, d] = fit(cortex); if (!W || !H) return;
  if (spin && !grab) yaw = 0.55 * Math.sin(t / 5200);
  const s = Math.min(W / 640, H / 275), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const X = (x, z) => W / 2 + ((x - 313) * cy + (z - 85) * sy) * s, Z = (x, z) => (z - 85) * cy - (x - 313) * sy, Y = (y, zz) => H * 0.5 + ((y - 150) * ct - zz * st) * s;
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  for (const k in glow) glow[k] *= Math.exp(-dt / (k === 'sugar' || k === 'shock' ? 900 : 1300));
  const asleep = F.life.asleep ? 0.45 : 1, px = Math.max(1, d * 0.9);
  for (const r of regions) {
    const c = HUE[r.sys], a = glow[r.sys], p = r.p, base = (r.sys === 'other' ? 0.3 : 0.42) * asleep, sz = px * (1 + a * 0.7);
    g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${clamp(base + a * 0.5)})`;
    for (let i = 0; i < p.length; i += 3) { const zz = Z(p[i], p[i + 2]); g.fillRect(X(p[i], p[i + 2]), Y(p[i + 1], zz), sz, sz); }
  }
  for (const n of neurons) {
    const c = HUE[n.sys], a = glow[n.sys]; g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${clamp(0.2 * asleep + a * 0.8)})`; g.lineWidth = d * (0.6 + a * 0.9); g.beginPath();
    for (const l of n.lines) for (let i = 0; i < l.length; i += 3) { const x = X(l[i], l[i + 2]), y = Y(l[i + 1], Z(l[i], l[i + 2])); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  }
  const fade = Math.exp(-dt / 2600);
  for (let k = 0; k < F.KC; k++) if (kcGlow[k] > 0.04) {
    const a = kcGlow[k] *= fade, j = k * 3, zz = Z(kcAt[j], kcAt[j + 2]), r = d * (0.8 + a * 1.2);
    g.fillStyle = `rgba(235,205,255,${a * 0.9})`; g.fillRect(X(kcAt[j], kcAt[j + 2]) - r / 2, Y(kcAt[j + 1], zz) - r / 2, r, r);
  }
}
cortex.addEventListener('pointerdown', (e) => { grab = [e.clientX, e.clientY, yaw, tilt]; cortex.setPointerCapture(e.pointerId); });
cortex.addEventListener('pointermove', (e) => { if (!grab) return; yaw = grab[2] + (e.clientX - grab[0]) / 110; tilt = clamp(grab[3] + (e.clientY - grab[1]) / 160, -1.2, 1.2); spin = 0; });
for (const ev of ['pointerup', 'pointercancel']) cortex.addEventListener(ev, () => { grab = null; });

// ---------------------------------------------------------------- the fly in its terrarium
const fly = { x: 0.3, y: 0.62, a: 0, tx: 0.6, ty: 0.6, act: 'walk', until: 0, t0: 0, zap: 0, gulp: 0, z: 0 };
const drops = [];
let sayUntil = 0;
function say(text, ms = 4200) { const s = q('.fly-say'); s.textContent = text; s.classList.add('on'); sayUntil = performance.now() + ms; }
const roam = () => { fly.tx = 0.12 + Math.random() * 0.76; fly.ty = 0.42 + Math.random() * 0.42; };
function begin(act, t, secs = 6) {
  fly.act = act; fly.t0 = t; fly.until = t + secs * 1000;
  if (act === 'glass') { fly.tx = fly.x < 0.5 ? 0.03 : 0.97; fly.ty = fly.y; } else if (act === 'eat' && drops[0]) { fly.tx = drops[0].x; fly.ty = drops[0].y; } else if (act === 'walk' || act === 'fly') roam();
}
function live(dt, t) {
  if (t > sayUntil) q('.fly-say').classList.remove('on');
  if (t > fly.until && !grab) { if (F.life.asleep) begin('nap', t, 5); else { const a = F.nextAct(); begin(a.id, t, a.secs); if (mode === 'act' || a.id === 'eat' || Math.random() < 0.3) say(a.say); if (mode === 'act') { showThought(a); refresh(); } } }
  const dx = fly.tx - fly.x, dy = fly.ty - fly.y, dist = Math.hypot(dx, dy * 0.5), going = ['walk', 'fly', 'glass', 'eat'].includes(fly.act);
  if (going && dist > 0.012) {
    const v = (fly.act === 'fly' ? 0.42 : fly.act === 'glass' ? 0.2 : 0.085) * dt / 1000, want = Math.atan2(dy * 0.5, dx); let turn = ((want - fly.a + Math.PI * 3) % TAU) - Math.PI;
    fly.a += turn * Math.min(1, dt / 160); fly.x += dx / dist * Math.min(v, dist); fly.y += dy / dist * Math.min(v, dist); fly.moving = true;
  } else {
    fly.moving = false;
    if (fly.act === 'fly' || (fly.act === 'walk' && Math.random() < dt / 1500)) roam();
    if (fly.act === 'glass') { if (Math.random() < dt / 420) { fly.x += fly.tx < 0.5 ? 0.05 : -0.05; } }
    if (fly.act === 'eat' && drops.length) { drops[0].r -= dt / 2600; fly.gulp = 1; if (drops[0].r <= 0) drops.shift(); }
    if (fly.act === 'dance') fly.a += Math.sin((t - fly.t0) / 130) * dt / 170;
    if (fly.act === 'stare') { const turn = ((Math.PI / 2 - fly.a + Math.PI * 3) % TAU) - Math.PI; fly.a += turn * Math.min(1, dt / 200); }
  }
  fly.z += ((fly.act === 'fly' ? 1 : 0) - fly.z) * Math.min(1, dt / 260); fly.zap = Math.max(0, fly.zap - dt / 700); fly.gulp *= Math.exp(-dt / 300);
}
function drawFly(g, s, t) {
  const L = (x1, y1, x2, y2, x3, y3) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.stroke(); };
  const step = fly.moving && fly.z < 0.5 ? t / 45 : 0, buzz = fly.z > 0.3 || fly.act === 'dance', sleep = F.life.asleep;
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#2b211a'; g.lineWidth = 1.5;
  for (const side of [-1, 1]) [[5, 11, 13], [0, 0, 14], [-4, -11, 14]].forEach(([x, sx, sy], i) => {
    let k = Math.sin(step + (i % 2 ? 0 : Math.PI) + (side > 0 ? Math.PI : 0)) * (step ? 3 : 0), y = sy;
    if (fly.act === 'groom' && i === 0) { k = 5 + Math.sin(t / 60) * 2; y = 3; } // rubbing its front legs
    L(x, side * 3, x + sx * 0.5 + k * 0.5, side * (y * 0.65), x + sx + k, side * y);
  });
  g.fillStyle = '#a8793f'; g.beginPath(); g.ellipse(-9, 0, 9, 5.6, 0, 0, TAU); g.fill(); // abdomen, striped
  g.strokeStyle = '#4a3018'; g.lineWidth = 1.7; for (const x of [-6, -10, -14]) { const h = 5.1 * Math.sqrt(Math.max(0, 1 - ((x + 9) / 9) ** 2)); g.beginPath(); g.moveTo(x, -h); g.quadraticCurveTo(x - 2, 0, x, h); g.stroke(); }
  g.fillStyle = '#8d6233'; g.beginPath(); g.ellipse(2, 0, 6.2, 5.2, 0, 0, TAU); g.fill();
  if (fly.gulp > 0.1) { g.strokeStyle = '#6b4a28'; g.lineWidth = 2; g.beginPath(); g.moveTo(11, 0); g.lineTo(11 + 5 * fly.gulp, 0); g.stroke(); }
  g.fillStyle = '#9b6c39'; g.beginPath(); g.ellipse(9, 0, 3.6, 4.4, 0, 0, TAU); g.fill();
  for (const side of [-1, 1]) { // eyes, antennae, wings
    g.fillStyle = sleep ? '#7c2a22' : '#d8392b'; g.beginPath(); g.ellipse(9.6, side * 3.6, 2.7, 2.5, 0, 0, TAU); g.fill();
    if (!sleep) { g.fillStyle = '#ffb3a6'; g.beginPath(); g.arc(10.3, side * 4, 0.7, 0, TAU); g.fill(); }
    g.strokeStyle = '#2b211a'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(12, side * 1.2); g.lineTo(15, side * 2.4); g.stroke();
    const flap = buzz ? (fly.z > 0.3 ? 0.9 + Math.sin(t / 11) * 0.5 : 0.55 + 0.45 * Math.sin(t / 60 + side)) : 0.16;
    g.save(); g.translate(1, side * 3); g.rotate(side * -flap); g.fillStyle = `rgba(215,230,245,${buzz ? 0.34 : 0.46})`; g.strokeStyle = 'rgba(120,140,160,.75)'; g.lineWidth = 0.6;
    g.beginPath(); g.ellipse(-10, side * 1.5, 11, 4.3, 0, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(-19, side * 2.4); g.moveTo(-3, side); g.lineTo(-17, side * -0.6); g.stroke(); g.restore();
  }
}
function drawWorld(t) {
  const [g, W, H, d] = fit(world); if (!W || !H) return;
  const night = F.life.asleep, u = H / 120;
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, night ? '#151a2c' : '#28402b'); sky.addColorStop(0.38, night ? '#1c2235' : '#3c5a34'); sky.addColorStop(0.39, night ? '#2a2a33' : '#6b5638'); sky.addColorStop(1, night ? '#222028' : '#8a7049');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const leaf = (x, y, r, a, c) => { g.save(); g.translate(x * W, y * H); g.rotate(a + (calm ? 0 : Math.sin(t / 1700 + x * 9) * 0.03)); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * u * 0.5, -r * u * 0.45, r * u, 0); g.quadraticCurveTo(r * u * 0.5, r * u * 0.45, 0, 0); g.fill(); g.strokeStyle = '#0003'; g.lineWidth = u; g.beginPath(); g.moveTo(0, 0); g.lineTo(r * u * 0.9, 0); g.stroke(); g.restore(); };
  const G1 = night ? '#25382c' : '#4f8a3f', G2 = night ? '#1f2f2a' : '#3d7038';
  for (const [x, y, r, a, c] of [[0.04, 0.42, 52, -1.2, G1], [0.06, 0.44, 46, -0.6, G2], [0.02, 0.4, 40, -1.7, G2], [0.95, 0.42, 56, -1.9, G1], [0.97, 0.44, 48, -2.6, G2], [0.9, 0.4, 34, -1.4, G2], [0.55, 0.39, 22, -1.2, G2], [0.56, 0.39, 24, -1.9, G1]]) leaf(x, y, r, a, c);
  g.fillStyle = night ? '#ffffff0a' : '#00000018'; for (let i = 0; i < 26; i++) { const x = (i * 0.377) % 1, y = 0.45 + ((i * 0.618) % 1) * 0.52; g.beginPath(); g.ellipse(x * W, y * H, (1.5 + i % 3) * u, (0.8 + i % 2) * u, 0, 0, TAU); g.fill(); }
  for (const p of drops) { const r = 6 * u * Math.sqrt(Math.max(0, p.r)); g.fillStyle = '#ffd85c'; g.beginPath(); g.ellipse(p.x * W, p.y * H + p.fall * -H, r, r * 0.8, 0, 0, TAU); g.fill(); g.fillStyle = '#fff9'; g.beginPath(); g.arc(p.x * W - r * 0.3, p.y * H + p.fall * -H - r * 0.3, r * 0.25, 0, TAU); g.fill(); p.fall = Math.max(0, p.fall - 0.03); }
  const x = fly.x * W, y = fly.y * H, scale = u * 1.35 * (0.8 + fly.y * 0.35), lift = fly.z * 34 * u;
  g.fillStyle = '#0004'; g.beginPath(); g.ellipse(x, y + 3 * u, 15 * scale * (1 - fly.z * 0.4), 7 * scale * (1 - fly.z * 0.4), 0, 0, TAU); g.fill();
  g.save(); g.translate(x + (fly.zap ? (Math.random() - 0.5) * 6 * u * fly.zap : 0), y - lift + (F.life.asleep ? Math.sin(t / 900) * u * 0.6 : 0)); g.rotate(fly.a); g.scale(scale, scale); drawFly(g, scale, t); g.restore();
  if (fly.zap > 0.05) { g.strokeStyle = `rgba(150,200,255,${fly.zap})`; g.lineWidth = 2 * u; for (let k = 0; k < 4; k++) { const a = k * 1.6 + t / 90; g.beginPath(); g.moveTo(x + Math.cos(a) * 14 * u, y - lift + Math.sin(a) * 12 * u); g.lineTo(x + Math.cos(a + 0.25) * 20 * u, y - lift + Math.sin(a + 0.25) * 18 * u); g.lineTo(x + Math.cos(a - 0.05) * 25 * u, y - lift + Math.sin(a - 0.05) * 22 * u); g.stroke(); } }
  if (night) { g.fillStyle = '#dfe6ff'; g.font = `700 ${11 * u}px system-ui`; for (let k = 0; k < 3; k++) { const p = ((t / 2600 + k / 3) % 1); g.globalAlpha = 1 - p; g.fillText('z', x + 14 * u + p * 16 * u, y - 10 * u - p * 30 * u); } g.globalAlpha = 1; }
}

// ---------------------------------------------------------------- words and buttons
const FEEL = { calm: 'Calm', happy: 'Happy', sad: 'Sulking', hungry: 'Hungry', sleepy: 'Sleepy', scared: 'Scared', asleep: 'Asleep' };
const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v * 100));
function thoughtFor(x) {
  const f = x.value * (x.force || 1), tag = x.tags[0] && x.tags.find((k) => !['center', 'edge', 'again'].includes(k)) || x.tags[0];
  if (F.lessons() < 3 && Math.abs(f) < 0.06) return pick(['I moved a thing! Was that good?', 'What is this place? I pushed something.', 'Square. Other square. Is this right?']);
  if (Math.abs(f) < 0.06) return pick([`No idea about ${x.what}. Tell me?`, `${x.what}… I'm just guessing.`]);
  const s = tag ? F.SEES[tag] : 'that'; return f > 0 ? pick([`${x.what}! I like ${s}.`, `Ooh, ${s}. Smells like sugar.`]) : pick([`Ugh, ${s}. I have a bad feeling.`, `${x.what}… please don't zap me.`]);
}
function refresh() {
  const L = F.life, x = mode === 'act' ? F.lastAct : F.lastMove, next = F.nextStage();
  q('.fly-name').textContent = L.name; q('.fly-stage').textContent = F.stage(); q('.fly-feel').textContent = FEEL[F.feeling()];
  el.querySelectorAll('[data-fly="good"],[data-fly="bad"]').forEach((b) => { b.disabled = !x || !!x.taught || (mode === 'act' && L.asleep); });
  q('.fly-btn.good').classList.toggle('on', !!x && x.taught > 0); q('.fly-btn.bad').classList.toggle('on', !!x && x.taught < 0);
  q('.fly-lesson').textContent = !x ? (mode === 'act' ? 'Watch what it does, then say if that was good or bad.' : 'After each of its moves, tell it if that was good or bad.')
    : x.taught ? x.lesson || '' : mode === 'act' ? `It ${x.what}. Good or bad?` : `It played ${x.what}. Good or bad?`;
  q('.fly-options').innerHTML = mode === 'move' && x && x.options ? `<div class="fly-sub">It looked at ${x.looked} moves and was torn between</div>${x.options.map((o, i) => `<div class="fly-opt ${i ? '' : 'on'}"><b>${esc(o.text)}</b><span>${esc(o.tags.length ? F.SEES[o.tags[o.tags.length > 1 && ['center', 'edge', 'again'].includes(o.tags[0]) ? 1 : 0]] : 'nothing special')}</span><i>${signed(o.value)}</i></div>`).join('')}` : '';
  const more = q('.fly-more');
  if (mode !== 'act') { more.innerHTML = ''; return; }
  const need = (n, v) => `<div class="fly-need"><span>${n}</span><div><i style="width:${Math.round(v * 100)}%"></i></div></div>`, r = L.recent, ok = r.filter((v) => v > 0).length, g = L.games;
  more.innerHTML = `<div class="fly-needs">${need('Full', 1 - L.hunger)}${need('Rested', L.energy)}${need('Brave', 1 - L.fear)}</div>
    <div class="fly-row"><button class="btn small" data-fly="feed">Feed sugar</button><button class="btn small" data-fly="nap">${L.asleep ? 'Wake up' : 'Put to sleep'}</button><button class="btn small" data-fly="rename">Rename</button></div>
    <h4>What it has learnt</h4>
    ${F.beliefs().map((b) => `<div class="fly-belief"><span>${b.name}</span><div class="fly-bar"><i class="${b.value < 0 ? 'no' : 'go'}" style="left:${b.value < 0 ? 50 + b.value * 50 : 50}%;width:${Math.abs(b.value) * 50}%"></i></div></div>`).join('')}
    <p class="fly-facts">${L.good} reward${L.good === 1 ? '' : 's'} and ${L.bad} zap${L.bad === 1 ? '' : 's'} so far${next ? `, ${next[0] - F.lessons()} more to become ${next[1]}` : ''}. ${r.length >= 5 ? `You liked ${ok} of its last ${r.length} taught moves. ` : ''}Games: ${g.win} won, ${g.loss} lost, ${g.draw} drawn.</p>
    <details class="fly-about"><summary>About this brain</summary><p>The shape is the real averaged fruit fly brain (JRC2018U) from <a href="https://virtualflybrain.org" target="_blank" rel="noopener">Virtual Fly Brain</a>, with ${neurons.length} tracings of real neurons. Its eyes are the optic lobes. The learning part copies the mushroom body: ${F.KC.toLocaleString('en-US')} memory cells, ${F.MBON.length} output cells, and measured connection strengths between them. The chess senses (like “this piece is in danger”) are our own addition, but it has no opinion about any of them until you teach it.</p>
    <p>Brain regions: JRC 2018 templates (Bogovic et al. 2020), <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>, reduced to points. Neurons: Male CNS connectome (Berg et al. 2025), <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, simplified.</p></details>
    <div class="fly-row"><button class="btn ghost small" data-fly="reset">Start over with a new brain</button></div>`;
}
el.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fly]'); if (!b || b.disabled) return;
  const a = b.dataset.fly;
  if (a === 'good' || a === 'bad') teach(a === 'good' ? 1 : -1);
  if (a === 'feed') { F.feed(); if (drops.length < 3) drops.push({ x: 0.2 + Math.random() * 0.6, y: 0.5 + Math.random() * 0.35, r: 1, fall: 0.5 }); fly.until = 0; }
  if (a === 'nap') { if (F.life.asleep) F.wake(); else F.life.asleep = true; fly.until = 0; refresh(); }
  if (a === 'rename') { const n = prompt('Name your fly', F.life.name); if (n) F.rename(n); }
  if (a === 'reset' && confirm(`Erase everything ${F.life.name} has learnt? This can't be undone.`)) F.reset();
});
function teach(sign) {
  const r = F.teach(mode, sign); if (!r) return;
  const x = mode === 'act' ? F.lastAct : F.lastMove, big = Math.abs(r.after - r.before) * 100;
  const main = r.tags.find((k) => !['center', 'edge', 'again'].includes(k)) || r.tags[0], about = mode === 'act' ? `“${r.what}”` : main ? `“${F.SEES[main]}”` : 'moves like this one';
  x.lesson = big < 3 ? `It already knew that about ${about}.` : `${sign > 0 ? (r.after > 0.02 ? 'Likes' : 'Less afraid of') : r.after < -0.02 ? 'Wary of' : 'Less keen on'} ${about}: ${signed(clamp(r.before * r.force, -1, 1))} → ${signed(clamp(r.after * r.force, -1, 1))}.`;
  const t = performance.now();
  if (sign > 0) { drops.unshift({ x: clamp(fly.x + 0.06, 0.1, 0.9), y: clamp(fly.y, 0.45, 0.9), r: 0.7, fall: 0.4 }); begin('eat', t, 3); say(pick(['Sugar! Do that again!', 'Mmm! I was good!', 'Sweet!'])); } else { fly.zap = 1; begin('walk', t, 3); say(pick(['Ow! Never again.', 'Bzzt! Bad idea, got it.', 'Ouch. Noted.'])); }
  refresh(); if (onReply) onReply(sign);
}
F.on((what, x) => {
  if (what === 'think') { showThought(x); say(thoughtFor(x), 5200); refresh(); }
  if (what === 'taught') showLesson(x);
  if (what === 'dream') { fire(x.kcs, 0.9); glow.memory = 0.5; glow[x.sign > 0 ? 'sugar' : 'shock'] = 0.6; setPhase('Dreaming: going over a lesson'); }
  if (what === 'result') say(x === 'win' ? 'I won?! I WON!' : x === 'loss' ? 'I lost. Teach me more?' : 'Nobody won. Bzz.', 6000);
  if (['reset', 'name', 'wake', 'sleep', 'result'].includes(what)) refresh();
});

// ---------------------------------------------------------------- one loop, running only while the fly is on screen
let last = 0, beat = 0, frame = 0;
function loop(t) {
  frame = 0; if (!el.isConnected) return;
  frame = requestAnimationFrame(loop);
  if (document.hidden || t - last < 30) return;
  const dt = Math.min(120, t - last); last = t;
  queue = queue.filter(([at, fn]) => { if (t < at) return true; fn(); return false; });
  live(dt, t); drawWorld(t); drawBrain(dt, t);
  if (t > beat) { beat = t + 2500; F.tick(); if (F.life.asleep) F.rehearse(1); q('.fly-feel').textContent = FEEL[F.feeling()]; el.querySelectorAll('.fly-need i').forEach((i, k) => { i.style.width = `${Math.round([1 - F.life.hunger, F.life.energy, 1 - F.life.fear][k] * 100)}%`; }); if (F.life.awayNote) { say(F.life.awayNote, 6000); delete F.life.awayNote; } }
}
/** Show the fly inside `slot`: 'move' beside a game (teach its moves), 'act' at home (teach its behaviour). */
function mount(slot, as, reply) {
  if (!slot) return;
  if (mode !== as) { mode = as; q('.fly-phase').textContent = ''; showVote(0); }
  onReply = reply || null; el.dataset.mode = as;
  if (el.parentNode !== slot) slot.appendChild(el);
  refresh(); if (!frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
}
globalThis.TGFlyUI = { mount, refresh, el };
})();
