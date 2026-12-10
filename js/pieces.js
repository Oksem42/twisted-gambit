(function () {
// Original SVG piece set for Gerasimos Gambit (chunky, flat, outlined).
// viewBox 0 0 100 100. Each piece is a list of shapes; `detail` shapes use the accent stroke.

const BASE = '<rect x="22" y="76" width="56" height="12" rx="5"/>';

const SHAPES = {
  P: `
    <path d="M35 77 C37 64 43 57 44 51 H56 C57 57 63 64 65 77 Z"/>
    <rect x="35" y="45" width="30" height="8" rx="4"/>
    <circle cx="50" cy="31" r="13"/>
    <rect x="25" y="74" width="50" height="13" rx="5"/>`,
  R: `
    <path d="M27 18 H38 V26 H45 V18 H55 V26 H62 V18 H73 V36 L66 43 H34 L27 36 Z"/>
    <path d="M35 43 H65 L68 74 H32 Z"/>
    ${BASE}
    <path class="d" d="M34 43 H66 M33 68 H67"/>`,
  // Bishop: egg-shaped mitre
  B: `
    <circle cx="50" cy="12" r="5.5"/>
    <ellipse cx="50" cy="36" rx="15" ry="19"/>
    <rect x="36" y="53" width="28" height="8" rx="4"/>
    <path d="M40 61 H60 L66 77 H34 Z"/>
    ${BASE}
    <path class="d" d="M56 28 L44 42"/>`,
  // Knight: flowing mane down the back of the neck
  N: `
    <path d="M31 80 C30 68 38 61 47 55 C41 58 35 60 29 61 C22 62 17 57 18 51
             C19 45 25 40 31 33 C37 26 42 21 48 19 L52 9 L59 18
             C66 17 71 21 71 26 C77 27 80 33 77 38 C83 41 84 49 80 53
             C85 59 83 69 77 71 L75 80 Z"/>
    ${BASE}
    <circle class="f" cx="41" cy="33" r="3.2"/>
    <circle class="f" cx="24" cy="52" r="2"/>
    <path class="d" d="M60 22 C68 30 71 44 70 62"/>`,
  Q: `
    <path d="M21 33 L33 66 H67 L79 33 L63 50 L65 23 L54 45 L50 18 L46 45 L35 23 L37 50 Z"/>
    <circle cx="21" cy="31" r="5.5"/><circle cx="35" cy="21" r="5.5"/><circle cx="50" cy="16" r="5.5"/>
    <circle cx="65" cy="21" r="5.5"/><circle cx="79" cy="31" r="5.5"/>
    <rect x="31" y="64" width="38" height="9" rx="4"/>
    ${BASE}`,
  // Snake (Power Chess prize): three coils and a raised head with a forked tongue
  S: `
    ${BASE}
    <ellipse cx="50" cy="69" rx="25" ry="8.5"/>
    <ellipse cx="50" cy="57" rx="20" ry="7.5"/>
    <ellipse cx="49" cy="46" rx="14" ry="6.5"/>
    <path d="M41 45 C38 34 42 24 50 19 C56 15 66 16 69 22 C72 28 67 34 60 33 C55 32 53 36 54 44 Z"/>
    <circle class="f" cx="62" cy="23.5" r="2.6"/>
    <path class="d" d="M70 26 L76 27.5 M76 27.5 L79.5 24.5 M76 27.5 L79 31"/>`,
  // King: spiked crown with a jewel, topped by a small cross
  K: `
    <path d="M47.5 4 H52.5 V9 H57 V13 H52.5 V20 H47.5 V13 H43 V9 H47.5 Z"/>
    <path d="M30 46 L28 22 L39 33 L50 18 L61 33 L72 22 L70 46 Z"/>
    <rect x="30" y="45" width="40" height="8" rx="3"/>
    <path d="M36 53 H64 L67 74 H33 Z"/>
    ${BASE}
    <circle class="f" cx="50" cy="37" r="3"/>`,
};

const STYLE = {
  w: { fill: '#ffffff', stroke: '#302e2c', accent: '#302e2c' },
  b: { fill: '#565351', stroke: '#1b1a19', accent: '#b0adaa' },
};

// Historical Chess units: army-coloured gear drawn over the normal piece (crests, horns, helmets, guns, bows…).
// "c" = the army colour; "s" = the outline colour.
const GEAR = {
  legionary: '<path fill="c" d="M36 24 C37 9 63 9 64 24 L59 25 C57 15 43 15 41 25 Z"/><rect fill="c" x="58" y="50" width="13" height="20" rx="3"/>',
  khan: '<path fill="c" d="M35 27 Q50 9 65 27 L63 31 Q50 21 37 31 Z"/><circle fill="c" cx="50" cy="12" r="3.5"/>',
  phalanx: '<path fill="none" stroke-width="3.6" d="M28 84 V14"/><path fill="c" d="M28 6 L33 16 H23 Z"/><circle fill="c" cx="62" cy="58" r="11"/><circle fill="none" cx="62" cy="58" r="5"/>',
  crossbow: '<path fill="none" stroke-width="4" d="M28 52 Q50 38 72 52"/><path fill="c" d="M47 40 H53 V64 H47 Z"/><path fill="none" stroke-width="2" d="M28 52 H72"/>',
  janissary: '<path fill="c" d="M39 24 L44 2 H56 L61 24 Z"/><path fill="none" stroke-width="2.4" d="M44 10 H56"/>',
  guard: '<circle fill="none" stroke-width="3.4" cx="50" cy="56" r="4.5"/><path fill="none" stroke-width="3.4" d="M50 61 V72 M44 64 H56"/><path fill="c" d="M36 22 Q50 8 64 22 L64 30 Q50 22 36 30 Z"/>',
  ballista: '<path fill="none" stroke-width="5" d="M18 34 Q50 12 82 34"/><path fill="c" d="M47 6 L53 6 L53 30 L47 30 Z"/><path fill="c" d="M50 0 L56 9 H44 Z"/>',
  berserker: '<path fill="c" d="M30 22 C16 18 12 6 18 -2 C20 10 28 14 36 16 Z"/><path fill="c" d="M70 22 C84 18 88 6 82 -2 C80 10 72 14 64 16 Z"/>',
  bombard: '<path fill="none" stroke-width="2.6" d="M50 18 V9"/><path fill="c" d="M50 -4.5 A9 9 0 1 0 50 12.5 A7 7 0 0 1 50 -4.5 Z"/><path fill="c" stroke-width="1.4" d="M57 -1 L58.8 2.8 L62.9 3.1 L59.7 5.7 L60.8 9.7 L57 7.5 L53.2 9.7 L54.3 5.7 L51.1 3.1 L55.2 2.8 Z"/><g transform="rotate(-18 52 58)"><rect fill="c" x="28" y="52" width="46" height="12" rx="5"/><rect fill="c" x="70" y="49.5" width="8" height="17" rx="2.5"/><path fill="none" stroke-width="2" d="M42 52 V64 M56 52 V64"/><circle fill="#1b1a19" stroke="none" cx="77" cy="58" r="3.4"/></g><circle fill="c" cx="38" cy="70" r="8.5"/><circle fill="none" stroke-width="2.4" cx="38" cy="70" r="2.6"/>',
  horsearcher: '<path fill="none" stroke="c" stroke-width="4.5" d="M84 30 Q98 52 84 76"/><path fill="none" stroke-width="1.6" d="M84 30 V76"/><path fill="c" d="M30 22 L38 10 L44 22 Z"/>',
  ninja: '<path fill="#1b1a19" d="M33 27 L70 21 L72 33 L35 39 Z"/><circle fill="c" stroke="none" cx="43" cy="32" r="2.8"/><path fill="c" d="M72 25 L88 17 L84 29 Z"/>',
  chariot: '<circle fill="c" cx="74" cy="72" r="13"/><circle fill="none" cx="74" cy="72" r="4"/><path fill="none" stroke-width="2.4" d="M74 59 V85 M61 72 H87 M65 63 L83 81 M83 63 L65 81"/>',
  jaguar: '<path fill="c" d="M46 20 L50 6 L57 18 Z"/><path fill="c" d="M58 19 L66 8 L68 22 Z"/><circle fill="#1b1a19" stroke="none" cx="62" cy="44" r="3"/><circle fill="#1b1a19" stroke="none" cx="70" cy="56" r="3"/><circle fill="#1b1a19" stroke="none" cx="56" cy="60" r="2.6"/>',
  templar: '<rect fill="#fff" x="49" y="44" width="22" height="24" rx="3"/><path fill="none" stroke="c" stroke-width="5" d="M60 47 V65 M52 54 H68"/>',
  cataphract: '<path fill="c" d="M46 18 C52 2 66 4 70 12 C62 10 56 14 52 22 Z"/><path fill="none" stroke="c" stroke-width="2.6" d="M54 46 Q60 50 66 46 M52 54 Q60 58 68 54 M52 62 Q60 66 68 62"/>',
  raider: '<path fill="none" stroke="c" stroke-width="4" d="M2 36 H18 M-2 48 H16 M2 60 H18"/><path fill="c" d="M40 18 L46 6 L52 18 Z"/>',
  samurai: '<path fill="c" d="M32 14 L50 30 L68 14 L64 11 L50 22 L36 11 Z"/><circle fill="c" cx="50" cy="26" r="4"/>',
  eagle: '<path fill="c" d="M33 42 C15 36 7 22 9 10 C17 22 25 28 36 33 Z"/><path fill="c" d="M67 42 C85 36 93 22 91 10 C83 22 75 28 64 33 Z"/>',
  longbow: '<path fill="none" stroke="c" stroke-width="4.5" d="M80 14 Q98 40 80 66"/><path fill="none" stroke-width="1.6" d="M80 14 V66"/><path fill="none" stroke-width="2.2" d="M64 40 H92"/><path fill="c" d="M94 40 L86 35 V45 Z"/>',
  cannon: '<rect fill="c" x="20" y="44" width="60" height="12" rx="5"/><circle fill="#1b1a19" stroke="none" cx="78" cy="50" r="3"/>',
  greekfire: '<path fill="#ff8a1e" d="M50 -2 C62 8 60 14 56 18 C64 14 66 6 64 2 C74 12 70 26 60 30 H40 C30 26 28 14 36 6 C36 14 40 16 44 18 C40 10 44 4 50 -2 Z"/><path fill="#ffd34d" stroke="none" d="M50 10 C56 16 56 22 52 26 H48 C44 22 45 16 50 10 Z"/>',
  strategos: '<path fill="c" d="M30 22 C34 4 66 4 70 22 C62 14 38 14 30 22 Z"/><path fill="none" stroke="c" stroke-width="3" d="M50 6 V-2"/>',
  attila: '<path fill="c" d="M28 30 C18 24 16 12 22 4 C24 14 30 20 36 24 Z"/><path fill="c" d="M72 30 C82 24 84 12 78 4 C76 14 70 20 64 24 Z"/>',
  galleon: '<path fill="none" stroke-width="2.6" d="M50 18 V-6"/><path fill="#f5ecd7" d="M51 -4 Q74 6 51 17 Z"/><path fill="#1b1a19" d="M49 -8 L38 -5 L49 -2 Z"/><circle fill="#fff" stroke="none" cx="44.5" cy="-5" r="1.3"/><rect fill="c" x="32" y="52" width="36" height="11" rx="3"/><g fill="#1b1a19" stroke="none"><circle cx="40" cy="57.5" r="2.8"/><circle cx="50" cy="57.5" r="2.8"/><circle cx="60" cy="57.5" r="2.8"/></g>',
  musketeer: '<path fill="c" d="M28 25 Q50 13 72 25 Q60 29 50 28 Q40 29 28 25 Z"/><path fill="c" d="M40 23 Q50 9 60 23 Z"/><path fill="#fff" d="M57 19 C64 7 78 3 86 7 C78 9 68 14 60 23 Z"/><path fill="none" stroke="c" stroke-width="3.2" d="M50 58 V74 M43 64 H57"/>',
  musket: '<path fill="c" d="M28 26 Q50 14 72 26 Q50 32 28 26 Z"/><path fill="#fff" d="M60 22 C66 12 78 8 86 11 C78 13 70 17 63 25 Z"/><path fill="none" stroke="#1b1a19" stroke-width="7.4" d="M16 86 L70 44"/><path fill="none" stroke="#8d6e63" stroke-width="4.6" d="M16 86 L70 44"/><path fill="none" stroke="#1b1a19" stroke-width="4.4" d="M66 47 L90 28"/><path fill="none" stroke="#b0bec5" stroke-width="2.2" d="M66 47 L90 28"/>',
  kungfu: '<path fill="c" d="M36 25 L68 18 L70 25 L38 32 Z"/><path fill="c" d="M69 20 L88 12 L84 21 Z"/><path fill="c" d="M70 24 L86 30 L79 32 Z"/><path fill="none" stroke="c" stroke-width="2.8" d="M6 42 L16 45 M4 52 H15 M6 62 L16 58"/>',
  monk: '<path fill="c" d="M35 50 L58 48 L66 77 L52 77 Z"/><g fill="#6d4c41" stroke-width="1.2"><circle cx="38" cy="42" r="2.6"/><circle cx="43" cy="45" r="2.6"/><circle cx="50" cy="46" r="2.6"/><circle cx="57" cy="45" r="2.6"/><circle cx="62" cy="42" r="2.6"/></g><circle fill="c" stroke-width="1.4" cx="50" cy="51" r="3.4"/>',
  daveyjones: '<ellipse fill="#8fbcaa" cx="50" cy="39" rx="15" ry="10"/><path fill="none" stroke-width="2.4" d="M40 33 L47 35 M60 33 L53 35"/><circle fill="#1b1a19" stroke="none" cx="44" cy="38" r="2.4"/><circle fill="#1b1a19" stroke="none" cx="56" cy="38" r="2.4"/><circle fill="#7fffd4" stroke="none" cx="44.6" cy="37.4" r=".9"/><circle fill="#7fffd4" stroke="none" cx="56.6" cy="37.4" r=".9"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M40 44 C35 54 43 60 36 70 C33 75 36 80 41 78"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M45 46 C43 58 49 64 44 75"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M50 47 C53 58 47 66 52 78 C53 82 49 83 47 80"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M55 46 C57 57 52 64 57 74"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M60 44 C66 54 57 60 64 70 C67 75 64 80 59 78"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M35 42 C25 47 30 57 23 62 C20 64 20 68 24 68"/><path fill="none" stroke="#1b1a19" stroke-width="7.6" d="M65 42 C75 47 70 57 77 62 C80 64 80 68 76 68"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M40 44 C35 54 43 60 36 70 C33 75 36 80 41 78"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M45 46 C43 58 49 64 44 75"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M50 47 C53 58 47 66 52 78 C53 82 49 83 47 80"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M55 46 C57 57 52 64 57 74"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M60 44 C66 54 57 60 64 70 C67 75 64 80 59 78"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M35 42 C25 47 30 57 23 62 C20 64 20 68 24 68"/><path fill="none" stroke="#3fa58f" stroke-width="4.4" d="M65 42 C75 47 70 57 77 62 C80 64 80 68 76 68"/><g fill="#c8efe3" stroke="none"><circle cx="38" cy="66" r="1.2"/><circle cx="44" cy="60" r="1.2"/><circle cx="50" cy="70" r="1.2"/><circle cx="56" cy="62" r="1.2"/><circle cx="62" cy="66" r="1.2"/><circle cx="26" cy="58" r="1.2"/><circle cx="74" cy="58" r="1.2"/></g><path fill="#2b2622" d="M20 30 Q50 2 80 30 Q66 25 50 28 Q34 25 20 30 Z"/><path fill="none" stroke="c" stroke-width="2.6" d="M26 28 Q50 16 74 28"/><circle fill="#fff" stroke="none" cx="50" cy="16" r="3.2"/><path fill="none" stroke="#fff" stroke-width="1.6" d="M45 21 L55 25 M55 21 L45 25"/>',
  murmillo: '<rect fill="c" x="18" y="46" width="13" height="28" rx="3"/><path fill="none" stroke="#f7c631" stroke-width="1.8" d="M24.5 50 V70 M20 60 H29"/><path fill="#b0bec5" d="M35 35 C34 15 66 15 65 35 Z"/><ellipse fill="#b0bec5" cx="50" cy="35" rx="20" ry="3.8"/><rect fill="#37474f" x="40" y="24" width="20" height="10" rx="3"/><path fill="none" stroke="#b0bec5" stroke-width="1.6" d="M44 24 V34 M48 24 V34 M52 24 V34 M56 24 V34"/><path fill="c" d="M38 19 C42 2 60 -1 70 8 C63 10 58 14 56 20 Z"/><path fill="#e0e0e0" d="M73 70 L73 44 L75.5 38 L78 44 L78 70 Z"/><rect fill="c" x="68" y="70" width="15" height="4" rx="1.5"/><rect fill="#6d4c41" x="73.5" y="74" width="4" height="9" rx="1"/>',
  retiarius: '<path fill="none" stroke-width="2.8" d="M86 88 V22"/><path fill="none" stroke="c" stroke-width="3.4" d="M78 10 V22 H94 V10 M86 6 V22"/><path fill="none" stroke="c" stroke-width="2.2" d="M40 60 L60 80 M48 56 L70 78 M58 54 L76 72 M66 54 L76 64 M64 56 L44 78 M56 56 L38 74 M72 62 L54 80"/><path fill="#b0bec5" d="M66 40 C76 34 84 40 82 52 L72 50 Z"/>',
};
const ARMY_COLOR = {};
for (const a of Object.values((globalThis.TGEngine && globalThis.TGEngine.ARMIES) || {})) for (const k of Object.values(a.kinds)) ARMY_COLOR[k] = a.color;

const cache = {};
function pieceSVG(type, color, kind) {
  const key = type + color + (kind || '');
  if (cache[key]) return cache[key];
  const s = STYLE[color];
  const gear = kind && GEAR[kind] ? `<g class="gear" stroke="${s.stroke}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${GEAR[kind]
    .replace(/fill="c"/g, `fill="${ARMY_COLOR[kind] || '#c8962d'}"`).replace(/stroke="c"/g, `stroke="${ARMY_COLOR[kind] || '#c8962d'}"`)}
    <rect x="27" y="79" width="46" height="5" rx="2" fill="${ARMY_COLOR[kind] || '#c8962d'}" stroke="none"/></g>` : '';
  cache[key] = `<svg class="piece-svg" viewBox="0 0 100 100" aria-hidden="true"${gear ? ' style="overflow:visible"' : ''}>
    <g fill="${s.fill}" stroke="${s.stroke}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round">${SHAPES[type]
      .replace(/class="d"/g, `fill="none" stroke="${s.accent}" stroke-width="3"`)
      .replace(/class="f"/g, `fill="${s.stroke === '#302e2c' ? '#302e2c' : s.accent}" stroke="none"`)}</g>${gear}</svg>`;
  return cache[key];
}

function tokenSVG(color) {
  const s = STYLE[color];
  return `<svg class="piece-svg" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="54" r="30" fill="${s.fill}" stroke="${s.stroke}" stroke-width="3.6"/>
    <circle cx="50" cy="54" r="21" fill="none" stroke="${s.accent}" stroke-width="2.5" stroke-dasharray="5 5" opacity=".6"/>
    <text x="50" y="66" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="34" fill="${s.accent}">?</text></svg>`;
}

globalThis.TGPieces = { pieceSVG, tokenSVG };
})();
