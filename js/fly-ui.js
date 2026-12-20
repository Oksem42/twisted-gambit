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
  <div class="fly-dev"></div>
  <div class="fly-more"></div>
  <div class="fly-wardrobe"></div>`;
const q = (s) => el.querySelector(s), world = q('.fly-world'), cortex = q('.fly-cortex');
let mode = 'move', onReply = null, resultNote = '';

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
  const px = Math.max(1, d * 0.9);
  for (const r of regions) {
    const c = HUE[r.sys], a = glow[r.sys], p = r.p, base = r.sys === 'other' ? 0.3 : 0.42, sz = px * (1 + a * 0.7);
    g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${clamp(base + a * 0.5)})`;
    for (let i = 0; i < p.length; i += 3) { const zz = Z(p[i], p[i + 2]); g.fillRect(X(p[i], p[i + 2]), Y(p[i + 1], zz), sz, sz); }
  }
  for (const n of neurons) {
    const c = HUE[n.sys], a = glow[n.sys]; g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${clamp(0.2 + a * 0.8)})`; g.lineWidth = d * (0.6 + a * 0.9); g.beginPath();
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
  if (t > fly.until && !grab) { const a = F.nextAct(); begin(a.id, t, a.secs); if (mode === 'act' || Math.random() < 0.3) say(a.say); if (mode === 'act') { showThought(a); refresh(); } }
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
// ---------------------------------------------------------------- its wardrobe
const LOOKS = [
  { key: 'shoes', name: 'High-top sneakers', opts: { none: 'None', red: 'Red, white & black', royal: 'Royal blue', bred: 'Black & red', white: 'All white', mint: 'Mint & white', gold: 'Gold' } },
  { key: 'glasses', name: 'Sunglasses', opts: { none: 'None', black: 'Black shades', aviator: 'Gold aviators', heart: 'Pink hearts', mirror: 'Blue mirrors' } },
  { key: 'cap', name: 'Baseball cap', opts: { none: 'None', red: 'Red', blue: 'Blue', black: 'Black', green: 'Green', white: 'White', pink: 'Pink' } },
  { key: 'chain', name: 'Chain', opts: { none: 'None', gold: 'Gold', silver: 'Silver' } },
  { key: 'bow', name: 'Bow tie', opts: { none: 'None', red: 'Red', black: 'Black', purple: 'Purple' } },
];
const SHOE = { red: ['#c8102e', '#fff', '#111'], royal: ['#1f4fb4', '#fff', '#111'], bred: ['#111', '#c8102e', '#c8102e'], white: ['#f4f4f4', '#fff', '#ddd'], mint: ['#7fd6b8', '#fff', '#2f6f5a'], gold: ['#d9a92b', '#fff3c4', '#7a5a10'] };
const CAP = { red: '#c8102e', blue: '#1f4fb4', black: '#1b1b1b', green: '#2e7d32', white: '#f2f2f2', pink: '#f06292' };
const BOW = { red: '#d32f2f', black: '#151515', purple: '#7b3fb8' };
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.max(0, Math.min(255, v * k)))); return `rgb(${c})`; };
const rr = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
function shoe(g, x, y, a, c) { // a little high-top, toe pointing along the leg
  const [up, sole, accent] = SHOE[c] || SHOE.red;
  g.save(); g.translate(x, y); g.rotate(a); g.lineWidth = 0.35; g.strokeStyle = '#0008';
  g.fillStyle = sole; rr(g, -1.6, -1.9, 7.2, 3.8, 1.8); g.fill(); g.stroke();
  g.fillStyle = up; rr(g, -1.3, -1.6, 5.4, 3.2, 1.5); g.fill();
  g.fillStyle = sole; rr(g, 3.1, -1.3, 2, 2.6, 1.2); g.fill();
  g.strokeStyle = accent; g.lineWidth = 0.7; g.beginPath(); g.moveTo(0.4, -1.4); g.quadraticCurveTo(2.2, 0.2, 3.2, 1.3); g.stroke(); // the side stripe
  g.fillStyle = '#111'; g.beginPath(); g.arc(-0.3, 0, 1, 0, TAU); g.fill(); // ankle opening
  g.strokeStyle = '#fff'; g.lineWidth = 0.3; for (const lx of [1, 1.8, 2.6]) { g.beginPath(); g.moveTo(lx, -0.6); g.lineTo(lx, 0.6); g.stroke(); } // laces
  g.restore();
}
function wear(g, look, t) {
  if (look.chain && look.chain !== 'none') { // a chain over the front of the thorax
    const gold = look.chain === 'gold'; g.lineWidth = 0.45;
    for (let i = 0; i <= 10; i++) { const a = -1 + i / 5, x = 4.8 - 1.8 * a * a, y = a * 4.8; g.fillStyle = gold ? (i % 2 ? '#f6d365' : '#c9952b') : (i % 2 ? '#f2f2f2' : '#a9a9a9'); g.beginPath(); g.arc(x, y, 0.75, 0, TAU); g.fill(); }
    g.fillStyle = gold ? '#e8b931' : '#cfcfcf'; g.beginPath(); g.arc(3.3, 0, 1.4, 0, TAU); g.fill(); g.strokeStyle = gold ? '#9a6b12' : '#777'; g.stroke();
  }
  if (look.bow && look.bow !== 'none') {
    const c = BOW[look.bow] || BOW.red; g.fillStyle = c; g.strokeStyle = shade(c, 0.55); g.lineWidth = 0.4;
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(4.6, 0); g.lineTo(3, sd * 3.8); g.lineTo(6.2, sd * 3.8); g.closePath(); g.fill(); g.stroke(); }
    g.beginPath(); g.arc(4.6, 0, 1, 0, TAU); g.fill(); g.stroke();
  }
  if (look.cap && look.cap !== 'none') { // seen from above: the crown, then the brim (forwards, or backwards)
    const c = CAP[look.cap] || CAP.red, back = !!look.capBack;
    g.fillStyle = shade(c, 0.78); g.strokeStyle = shade(c, 0.5); g.lineWidth = 0.4;
    g.beginPath(); if (back) g.ellipse(4.9, 0, 3.1, 3.2, 0, Math.PI / 2, Math.PI * 1.5); else g.ellipse(11.4, 0, 3.6, 3.4, 0, -Math.PI / 2, Math.PI / 2); g.fill(); g.stroke();
    g.fillStyle = c; g.beginPath(); g.ellipse(8.3, 0, 3.6, 3.3, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = shade(c, 0.6); g.lineWidth = 0.3; for (const a of [0.9, 2.2, 4.1, 5.4]) { g.beginPath(); g.moveTo(8.3, 0); g.lineTo(8.3 + Math.cos(a) * 3.4, Math.sin(a) * 3.1); g.stroke(); }
    if (back) { g.fillStyle = shade(c, 0.6); g.fillRect(5, -1.1, 0.9, 2.2); }
    g.fillStyle = shade(c, 0.6); g.beginPath(); g.arc(8.3, 0, 0.6, 0, TAU); g.fill();
  }
  if (look.glasses && look.glasses !== 'none') {
    const k = look.glasses;
    for (const sd of [-1, 1]) {
      const x = 10.4, y = sd * 3.9;
      if (k === 'heart') { g.fillStyle = '#ff5fa2'; g.strokeStyle = '#b0125b'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(x + 2.4, y); g.bezierCurveTo(x + 1.2, y - 3, x - 2.4, y - 1.8, x - 1.4, y); g.bezierCurveTo(x - 2.4, y + 1.8, x + 1.2, y + 3, x + 2.4, y); g.fill(); g.stroke(); continue; }
      const lens = g.createLinearGradient(x - 2, y - 2, x + 2, y + 2);
      if (k === 'mirror') { lens.addColorStop(0, '#9fe3ff'); lens.addColorStop(1, '#1e5bd8'); } else if (k === 'aviator') { lens.addColorStop(0, '#7a5230'); lens.addColorStop(1, '#2a1a0c'); } else { lens.addColorStop(0, '#3a3a3a'); lens.addColorStop(1, '#050505'); }
      g.fillStyle = lens; g.strokeStyle = k === 'aviator' ? '#e0b84a' : '#111'; g.lineWidth = k === 'aviator' ? 0.55 : 0.7;
      g.beginPath(); g.ellipse(x, y, k === 'aviator' ? 2.4 : 2.6, k === 'aviator' ? 2.9 : 2.4, 0, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#ffffffaa'; g.beginPath(); g.ellipse(x + 0.8, y - sd * 0.9, 0.7, 0.4, 0.6, 0, TAU); g.fill();
    }
    g.strokeStyle = look.glasses === 'aviator' ? '#e0b84a' : look.glasses === 'heart' ? '#b0125b' : '#111'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(11.6, -1.6); g.quadraticCurveTo(12.6, 0, 11.6, 1.6); g.stroke(); // the bridge
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(8.4, sd * 5.4); g.lineTo(5.6, sd * 4.6); g.stroke(); } // the arms
  }
}
function drawFly(g, s, t, look = (F.life && F.life.look) || {}) {
  const L = (x1, y1, x2, y2, x3, y3) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.stroke(); };
  const step = fly.moving && fly.z < 0.5 ? t / 45 : 0, buzz = fly.z > 0.3 || fly.act === 'dance', feet = [];
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#2b211a'; g.lineWidth = 1.5;
  for (const side of [-1, 1]) [[5, 11, 13], [0, 0, 14], [-4, -11, 14]].forEach(([x, sx, sy], i) => {
    let k = Math.sin(step + (i % 2 ? 0 : Math.PI) + (side > 0 ? Math.PI : 0)) * (step ? 3 : 0), y = sy;
    if (fly.act === 'groom' && i === 0) { k = 5 + Math.sin(t / 60) * 2; y = 3; } // rubbing its front legs
    const kx = x + sx * 0.5 + k * 0.5, ky = side * (y * 0.65), fx = x + sx + k, fy = side * y;
    L(x, side * 3, kx, ky, fx, fy); feet.push([fx, fy, Math.atan2(fy - ky, fx - kx)]);
  });
  if (look.shoes && look.shoes !== 'none') for (const [x, y, a] of feet) shoe(g, x, y, a, look.shoes);
  g.fillStyle = '#a8793f'; g.beginPath(); g.ellipse(-9, 0, 9, 5.6, 0, 0, TAU); g.fill(); // abdomen, striped
  g.strokeStyle = '#4a3018'; g.lineWidth = 1.7; for (const x of [-6, -10, -14]) { const h = 5.1 * Math.sqrt(Math.max(0, 1 - ((x + 9) / 9) ** 2)); g.beginPath(); g.moveTo(x, -h); g.quadraticCurveTo(x - 2, 0, x, h); g.stroke(); }
  g.fillStyle = '#8d6233'; g.beginPath(); g.ellipse(2, 0, 6.2, 5.2, 0, 0, TAU); g.fill();
  if (fly.gulp > 0.1) { g.strokeStyle = '#6b4a28'; g.lineWidth = 2; g.beginPath(); g.moveTo(11, 0); g.lineTo(11 + 5 * fly.gulp, 0); g.stroke(); }
  g.fillStyle = '#9b6c39'; g.beginPath(); g.ellipse(9, 0, 3.6, 4.4, 0, 0, TAU); g.fill();
  for (const side of [-1, 1]) { // eyes, antennae, wings
    g.fillStyle = '#d8392b'; g.beginPath(); g.ellipse(9.6, side * 3.6, 2.7, 2.5, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffb3a6'; g.beginPath(); g.arc(10.3, side * 4, 0.7, 0, TAU); g.fill();
    g.strokeStyle = '#2b211a'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(12, side * 1.2); g.lineTo(15, side * 2.4); g.stroke();
    const flap = buzz ? (fly.z > 0.3 ? 0.9 + Math.sin(t / 11) * 0.5 : 0.55 + 0.45 * Math.sin(t / 60 + side)) : 0.16;
    g.save(); g.translate(1, side * 3); g.rotate(side * -flap); g.fillStyle = `rgba(215,230,245,${buzz ? 0.34 : 0.46})`; g.strokeStyle = 'rgba(120,140,160,.75)'; g.lineWidth = 0.6;
    g.beginPath(); g.ellipse(-10, side * 1.5, 11, 4.3, 0, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(-19, side * 2.4); g.moveTo(-3, side); g.lineTo(-17, side * -0.6); g.stroke(); g.restore();
  }
  wear(g, look, t);
}
/** A still picture of a fly in its outfit, for the leaderboard and the wardrobe. */
const portraits = new Map();
function portrait(look = {}, w = 88, h = 64) {
  const key = JSON.stringify(look) + w + 'x' + h;
  if (portraits.has(key)) return portraits.get(key);
  const c = document.createElement('canvas'), d = 2; c.width = w * d; c.height = h * d;
  const g = c.getContext('2d'), keep = { ...fly }; Object.assign(fly, { moving: false, z: 0, act: 'walk' });
  const sc = Math.min(w / 40, h / 46) * d; g.translate(w * d / 2, h * d / 2 - sc); g.rotate(-Math.PI / 2); g.scale(sc, sc); drawFly(g, sc, 0, look);
  Object.assign(fly, keep);
  const url = c.toDataURL(); if (portraits.size > 60) portraits.clear(); portraits.set(key, url); return url;
}
function drawWorld(t) {
  const [g, W, H, d] = fit(world); if (!W || !H) return;
  const u = H / 120;
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#28402b'); sky.addColorStop(0.38, '#3c5a34'); sky.addColorStop(0.39, '#6b5638'); sky.addColorStop(1, '#8a7049');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const leaf = (x, y, r, a, c) => { g.save(); g.translate(x * W, y * H); g.rotate(a + (calm ? 0 : Math.sin(t / 1700 + x * 9) * 0.03)); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * u * 0.5, -r * u * 0.45, r * u, 0); g.quadraticCurveTo(r * u * 0.5, r * u * 0.45, 0, 0); g.fill(); g.strokeStyle = '#0003'; g.lineWidth = u; g.beginPath(); g.moveTo(0, 0); g.lineTo(r * u * 0.9, 0); g.stroke(); g.restore(); };
  const G1 = '#4f8a3f', G2 = '#3d7038';
  for (const [x, y, r, a, c] of [[0.04, 0.42, 52, -1.2, G1], [0.06, 0.44, 46, -0.6, G2], [0.02, 0.4, 40, -1.7, G2], [0.95, 0.42, 56, -1.9, G1], [0.97, 0.44, 48, -2.6, G2], [0.9, 0.4, 34, -1.4, G2], [0.55, 0.39, 22, -1.2, G2], [0.56, 0.39, 24, -1.9, G1]]) leaf(x, y, r, a, c);
  g.fillStyle = '#00000018'; for (let i = 0; i < 26; i++) { const x = (i * 0.377) % 1, y = 0.45 + ((i * 0.618) % 1) * 0.52; g.beginPath(); g.ellipse(x * W, y * H, (1.5 + i % 3) * u, (0.8 + i % 2) * u, 0, 0, TAU); g.fill(); }
  for (const p of drops) { const r = 6 * u * Math.sqrt(Math.max(0, p.r)); g.fillStyle = '#ffd85c'; g.beginPath(); g.ellipse(p.x * W, p.y * H + p.fall * -H, r, r * 0.8, 0, 0, TAU); g.fill(); g.fillStyle = '#fff9'; g.beginPath(); g.arc(p.x * W - r * 0.3, p.y * H + p.fall * -H - r * 0.3, r * 0.25, 0, TAU); g.fill(); p.fall = Math.max(0, p.fall - 0.03); }
  const x = fly.x * W, y = fly.y * H, scale = u * 1.35 * (0.8 + fly.y * 0.35), lift = fly.z * 34 * u;
  g.fillStyle = '#0004'; g.beginPath(); g.ellipse(x, y + 3 * u, 15 * scale * (1 - fly.z * 0.4), 7 * scale * (1 - fly.z * 0.4), 0, 0, TAU); g.fill();
  g.save(); g.translate(x + (fly.zap ? (Math.random() - 0.5) * 6 * u * fly.zap : 0), y - lift); g.rotate(fly.a); g.scale(scale, scale); drawFly(g, scale, t); g.restore();
  if (fly.zap > 0.05) { g.strokeStyle = `rgba(150,200,255,${fly.zap})`; g.lineWidth = 2 * u; for (let k = 0; k < 4; k++) { const a = k * 1.6 + t / 90; g.beginPath(); g.moveTo(x + Math.cos(a) * 14 * u, y - lift + Math.sin(a) * 12 * u); g.lineTo(x + Math.cos(a + 0.25) * 20 * u, y - lift + Math.sin(a + 0.25) * 18 * u); g.lineTo(x + Math.cos(a - 0.05) * 25 * u, y - lift + Math.sin(a - 0.05) * 22 * u); g.stroke(); } }
}

// ---------------------------------------------------------------- words and buttons
const FEEL = { calm: 'Calm', happy: 'Happy', sad: 'Sulking', scared: 'Scared' };
const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v * 100));
function thoughtFor(x) {
  if (x.order) return x.order.followed ? `${pick(['Yes, coach!', 'On it, coach!', 'You got it!'])} ${x.order.say || ''} ${x.what}!` : x.order.ok ? `Hmm, I'd rather play ${x.what}.` : `I can't do “${x.order.name}” right now, coach. ${x.what} instead.`;
  const f = x.value * (x.force || 1), tag = (f < 0 && x.trap && F.life.trapZaps && 'trap') || (x.tags[0] && x.tags.find((k) => !['center', 'edge', 'again'].includes(k))) || x.tags[0];
  if (F.lessons() < 3 && Math.abs(f) < 0.06) return pick(['I moved a thing! Was that good?', 'What is this place? I pushed something.', 'Square. Other square. Is this right?']);
  if (Math.abs(f) < 0.06) return pick([`No idea about ${x.what}. Tell me?`, `${x.what}… I'm just guessing.`]);
  const s = tag ? F.SEES[tag] : 'that'; return f > 0 ? pick([`${x.what}! I like ${s}.`, `Ooh, ${s}. Smells like sugar.`]) : pick([`Ugh, ${s}. I have a bad feeling.`, `${x.what}… please don't zap me.`]);
}
const trapNote = () => (F.life.trapZaps ? 'It saw it coming and went anyway. Zap it again?' : 'It can see traps but doesn’t mind them yet: zap it to teach it.');
function refresh() {
  const L = F.life, x = mode === 'act' ? F.lastAct : F.lastMove, next = F.nextStage();
  q('.fly-name').textContent = L.name; q('.fly-stage').textContent = F.stage(); q('.fly-feel').textContent = FEEL[F.feeling()];
  el.querySelectorAll('[data-fly="good"],[data-fly="bad"]').forEach((b) => { b.disabled = !x || !!x.taught; });
  q('.fly-btn.good').classList.toggle('on', !!x && x.taught > 0); q('.fly-btn.bad').classList.toggle('on', !!x && x.taught < 0);
  q('.fly-lesson').textContent = mode === 'move' && resultNote ? resultNote : !x ? (mode === 'act' ? 'Watch what it does, then say if that was good or bad.' : 'After each of its moves, tell it if that was good or bad.')
    : x.taught ? x.lesson || '' : x.blunder && x.blunder.zapped ? `${x.blunder.note}, so it got zapped: ${signed(clamp(x.blunder.before * (x.force || 1), -1, 1))} → ${signed(clamp(x.blunder.after * (x.force || 1), -1, 1))}.` : x.noDraw && !x.trap ? `It saw that ${x.noDraw.what} would ${/repeat/.test(x.noDraw.why) ? 'repeat a position (the third time is a draw)' : `end the game in a draw (${x.noDraw.why})`}, so it played ${x.what} instead. No draws unless it's losing.` : x.trap ? `That walks into a trap: two moves from now they can ${x.trap.kind === 'mate' ? 'checkmate it' : `win its ${x.trap.piece}`}. ${trapNote()}` : mode === 'act' ? `It ${x.what}. Good or bad?` : `It played ${x.what}. Good or bad?`;
  q('.fly-options').innerHTML = mode === 'move' && x && x.options ? `<div class="fly-sub">It looked at ${x.looked} moves and was torn between</div>${x.options.map((o, i) => `<div class="fly-opt ${i ? '' : 'on'}"><b>${esc(o.text)}</b><span>${esc(o.tags.length ? F.SEES[o.tags[o.tags.length > 1 && ['center', 'edge', 'again'].includes(o.tags[0]) ? 1 : 0]] : 'nothing special')}</span><i>${signed(o.value)}</i></div>`).join('')}` : '';
  const more = q('.fly-more');
  if (mode !== 'act') { more.innerHTML = ''; return; }
  const r = L.recent, ok = r.filter((v) => v > 0).length, g = L.games;
  let group = '';
  more.innerHTML = `<h4>What it has learnt</h4>
    ${F.beliefs().map((b) => `${b.group !== group ? `<div class="fly-group">${esc(group = b.group)}</div>` : ''}<div class="fly-belief"><span>${b.name}</span><div class="fly-bar"><i class="${b.value < 0 ? 'no' : 'go'}" style="left:${b.value < 0 ? 50 + b.value * 50 : 50}%;width:${Math.abs(b.value) * 50}%"></i></div></div>`).join('')}
    <p class="fly-facts">${L.good} reward${L.good === 1 ? '' : 's'} and ${L.bad} zap${L.bad === 1 ? '' : 's'} so far${next ? `, ${next[0] - F.lessons()} more to become ${next[1]}` : ''}. ${r.length >= 5 ? `You liked ${ok} of its last ${r.length} taught moves. ` : ''}Games: ${g.win} won, ${g.loss} lost, ${g.draw} drawn. Each win or loss also teaches it a little.</p>
    <details class="fly-about"><summary>About this brain</summary><p>The shape is the real averaged fruit fly brain (JRC2018U) from <a href="https://virtualflybrain.org" target="_blank" rel="noopener">Virtual Fly Brain</a>, with ${neurons.length} tracings of real neurons. Its eyes are the optic lobes. The learning part copies the mushroom body: ${F.KC.toLocaleString('en-US')} memory cells, ${F.MBON.length} output cells, and measured connection strengths between them. The chess senses (like “this piece is in danger”) are our own addition, but it has no opinion about any of them until you teach it.</p>
    <p>Brain regions: JRC 2018 templates (Bogovic et al. 2020), <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>, reduced to points. Neurons: Male CNS connectome (Berg et al. 2025), <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, simplified.</p></details>
    <div class="fly-row"><button class="btn small" data-fly="rename">Rename</button><button class="btn ghost small" data-fly="reset">Start over with a new brain</button></div>`;
}
function wardrobe() {
  const w = q('.fly-wardrobe'), look = F.life.look || {};
  if (mode !== 'act') { w.innerHTML = ''; return; }
  w.innerHTML = `<h4>Wardrobe</h4><div class="fly-closet"><img class="fly-portrait" alt="${esc(F.life.name)} in its outfit" src="${portrait(look, 150, 110)}">
    <div class="fly-looks">${LOOKS.map((it) => `<label><span>${it.name}</span><select data-look="${it.key}">${Object.entries(it.opts).map(([k, v]) => `<option value="${k}" ${(look[it.key] || 'none') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`).join('')}
    <label class="toggle-line"><input type="checkbox" data-look="capBack" ${look.capBack ? 'checked' : ''} ${look.cap && look.cap !== 'none' ? '' : 'disabled'}> Wear the cap backwards</label></div></div>`;
}
el.addEventListener('change', (e) => {
  const s = e.target.closest('[data-look]'); if (!s) return;
  F.setLook({ ...(F.life.look || {}), [s.dataset.look]: s.type === 'checkbox' ? s.checked : s.value }); wardrobe();
});
el.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fly]'); if (!b || b.disabled) return;
  const a = b.dataset.fly;
  if (a === 'good' || a === 'bad') teach(a === 'good' ? 1 : -1);
  if (a === 'rename') { const n = prompt('Name your fly', F.life.name); if (n) F.rename(n); }
  if (a === 'reset' && confirm(`Erase everything ${F.life.name} has learnt? This can't be undone.`)) F.reset();
});
function teach(sign) {
  const r = F.teach(mode, sign); if (!r) return;
  const x = mode === 'act' ? F.lastAct : F.lastMove, big = Math.abs(r.after - r.before) * 100;
  const main = (sign < 0 && ['allowmate', 'trap'].find((k) => r.tags.includes(k))) || r.tags.find((k) => !['center', 'edge', 'again'].includes(k)) || r.tags[0], about = mode === 'act' ? `“${r.what}”` : main ? `“${F.SEES[main]}”` : 'moves like this one';
  resultNote = '';
  x.lesson = big < 3 ? `It already knew that about ${about}.` : `${sign > 0 ? (r.after > 0.02 ? 'Likes' : 'Less afraid of') : r.after < -0.02 ? 'Wary of' : 'Less keen on'} ${about}: ${signed(clamp(r.before * r.force, -1, 1))} → ${signed(clamp(r.after * r.force, -1, 1))}.`;
  const t = performance.now();
  if (sign > 0) { drops.unshift({ x: clamp(fly.x + 0.06, 0.1, 0.9), y: clamp(fly.y, 0.45, 0.9), r: 0.7, fall: 0.4 }); begin('eat', t, 3); say(pick(['Sugar! Do that again!', 'Mmm! I was good!', 'Sweet!'])); } else { fly.zap = 1; begin('walk', t, 3); say(pick(['Ow! Never again.', 'Bzzt! Bad idea, got it.', 'Ouch. Noted.'])); }
  refresh(); if (onReply) onReply(sign);
}
F.on((what, x) => {
  if (what === 'think') { resultNote = ''; showThought(x); say(thoughtFor(x), 5200); refresh(); }
  if (what === 'taught') showLesson(x);
  if (what === 'blunder') later(1500, () => { // after it has shown what it was thinking
    fire(x.kcs); glow.memory = 0.7; glow.shock = 1.8; fly.zap = 1; begin('walk', performance.now(), 3);
    setPhase(x.kind === 'mate' ? 'Shock dopamine: that let them checkmate' : 'Shock dopamine: that left a piece to be taken');
    say(x.kind === 'mate' ? pick(['Bzzt! I left my king open!', 'Ow! That lets them mate me.']) : pick(['Bzzt! I left something hanging.', 'Ouch! That piece can just be taken.']), 4800);
    later(700, () => showVote(clamp(x.after * x.force, -1, 1))); refresh();
  });
  if (what === 'result') {
    const L = x.lesson; resultNote = L ? `It ${L.sign > 0 ? 'won' : 'lost'}, so ${L.n === 1 ? 'the move that led there' : `the ${L.n} moves that led there`} now feel${L.n === 1 ? 's' : ''} a bit ${L.sign > 0 ? 'better' : 'worse'}.` : '';
    say(x.outcome === 'win' ? 'I won?! I WON!' : x.outcome === 'loss' ? 'I lost. I should do that differently.' : 'Nobody won. Bzz.', 6000);
    if (L) { queue = []; fire(L.kcs); glow.memory = 0.8; glow[L.sign > 0 ? 'sugar' : 'shock'] = 1.6; setPhase(L.sign > 0 ? 'Won: sugar dopamine for the moves that led here' : 'Lost: shock dopamine for the moves that led here'); if (L.sign < 0) fly.zap = 0.5; }
  }
  if (['reset', 'name', 'result'].includes(what)) refresh();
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
  if (t > beat) { beat = t + 2500; F.tick(); q('.fly-feel').textContent = FEEL[F.feeling()]; }
}
/** Show the fly inside `slot`: 'move' beside a game (teach its moves), 'act' at home (teach its behaviour). */
function mount(slot, as, reply) {
  if (!slot) return;
  if (mode !== as) { mode = as; q('.fly-phase').textContent = ''; showVote(0); }
  onReply = reply || null; el.dataset.mode = as;
  if (el.parentNode !== slot) slot.appendChild(el);
  refresh(); wardrobe(); devRender(); if (!frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
}
// ---------------------------------------------------------------- dev panel (secret code): train it fast, set its stats by hand
const DEV_FOES = { v1: 'Bot v1', v2: 'Bot v2', jules: 'Jules' };
let devOn = false, devOff = null, devMsg = '', devVs = 'v1', devGames = 20;
function devRender() {
  const box = q('.fly-dev');
  if (!devOn || mode !== 'act') { box.innerHTML = ''; return; }
  const L = F.life, g = L.games, busy = F.dev.training, num = (k, v, label) => `<label><span>${label}</span><input type="number" min="0" step="1" data-dev-stat="${k}" value="${v}"></label>`;
  let group = '';
  box.innerHTML = `<div class="dev-panel"><b>DEV PANEL</b><span>Train ${esc(L.name)} and set its stats by hand. Changes are saved to its brain.</span><button class="btn ghost small" data-dev="close">Close</button></div>
    <h4>Train</h4>
    <div class="dev-row"><label><span>Opponent</span><select data-dev-vs>${Object.entries(DEV_FOES).map(([id, n]) => `<option value="${id}" ${devVs === id ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><span>Games</span><select data-dev-games>${[5, 20, 50, 100].map((n) => `<option ${n === devGames ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="toggle-line"><input type="checkbox" data-dev-teacher checked> A teacher rewards and zaps its moves</label></div>
    <div class="dev-row">${busy ? '<button class="btn" data-dev="stop">Stop training</button>' : '<button class="btn primary" data-dev="train">Train</button>'}</div>
    <p class="dev-msg">${esc(devMsg)}</p>
    <h4>Stats</h4>
    <div class="dev-grid">${num('good', L.good, 'Rewards')}${num('bad', L.bad, 'Zaps')}${num('win', g.win, 'Wins')}${num('loss', g.loss, 'Losses')}${num('draw', g.draw, 'Draws')}</div>
    <div class="dev-grid">
      <label><span>Mood <i>${signed(L.mood)}</i></span><input type="range" min="-1" max="1" step="0.05" data-dev-stat="mood" value="${L.mood}"></label>
      <label><span>Fear <i>${Math.round(L.fear * 100)}</i></span><input type="range" min="0" max="1" step="0.05" data-dev-stat="fear" value="${L.fear}"></label>
    </div>
    <label class="toggle-line"><input type="checkbox" data-dev-zap ${F.dev.CARE.zap ? 'checked' : ''}> Zaps itself for blunders (until the page reloads)</label>
    <h4>Likes and fears</h4><p class="muted">Drag a slider to set how much it likes (+) or fears (−) each idea. Ideas that look alike move a little too.</p>
    <div class="dev-beliefs">${F.beliefs().map((b) => `${b.group !== group ? `<div class="fly-group">${esc(group = b.group)}</div>` : ''}<label><span>${esc(b.name)} <i>${signed(b.value)}</i></span><input type="range" min="-1" max="1" step="0.05" data-dev-belief="${esc(b.name)}" value="${b.value.toFixed(2)}"></label>`).join('')}</div>
    <div class="btn-row"><button class="btn small" data-dev="undo" ${F.dev.hasBackup && !busy ? '' : 'disabled'}>Undo all dev changes</button></div>`;
}
el.addEventListener('click', (e) => {
  const b = e.target.closest('[data-dev]'); if (!b || b.disabled) return;
  const a = b.dataset.dev;
  if (a === 'close') { setDev(false); if (devOff) devOff(); return; }
  if (a === 'stop') { F.dev.stop(); devMsg = 'Stopping after this move…'; return devRender(); }
  if (a === 'undo') { if (confirm(`Put ${F.life.name} back the way it was before you used the dev panel?`) && F.dev.restore()) devMsg = 'Back to how it was.'; refresh(); return devRender(); }
  if (a === 'train') {
    const games = devGames = +q('[data-dev-games]').value, teacher = q('[data-dev-teacher]').checked, vs = devVs = q('[data-dev-vs]').value, who = DEV_FOES[vs];
    devMsg = `Training against ${who}: game 0 of ${games}…`; say(vs === 'jules' ? 'Jules?! Gulp.' : 'Training montage!', 3000);
    const p = F.dev.train({ games, teacher, vs }, (n, of, t) => { devMsg = `Training against ${who}: game ${n} of ${of}. Won ${t.win}, lost ${t.loss}, drawn ${t.draw}.`; const m = q('.dev-msg'); if (m) m.textContent = devMsg; });
    devRender();
    p.then((t) => {
      if (!t) return;
      devMsg = `Done: ${t.win + t.loss + t.draw} games against ${who}, won ${t.win}, lost ${t.loss}, drawn ${t.draw}${t.decided ? ` (${t.decided} long ones decided on material)` : ''}. ${teacher ? `The teacher gave ${t.rewards} rewards and ${t.zaps} zaps; ` : ''}it zapped itself ${t.blunders} times.`;
      say(t.win > t.loss ? 'I feel stronger already!' : 'That was hard work.', 4000); refresh(); devRender();
    });
  }
});
el.addEventListener('input', (e) => { const t = e.target; if (t.matches('input[type=range]')) { const i = t.closest('label').querySelector('i'); if (i) i.textContent = t.dataset.devStat === 'fear' ? Math.round(t.value * 100) : signed(+t.value); } });
el.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.devBelief) { const v = F.dev.setBelief(t.dataset.devBelief, +t.value); devMsg = `${t.dataset.devBelief}: now ${signed(v)}.`; refresh(); return devRender(); }
  if (t.dataset.devStat) { F.dev.setStats({ [t.dataset.devStat]: t.value }); refresh(); return devRender(); }
  if (t.matches('[data-dev-zap]')) F.dev.CARE.zap = t.checked;
});
function setDev(on, off) { devOn = !!on; if (off) devOff = off; devRender(); }
F.on((what) => { if (what === 'dev' || what === 'reset') devRender(); });
globalThis.TGFlyUI = { mount, refresh, el, portrait, LOOKS, setDev };
})();
