/* =============================================================
   Drawn map scenes for the crosshair preview (fallback when no
   real screenshot exists in assets/maps/). One 1600×900 SVG each:
   a first-person corridor with map-flavoured colours and a landmark.
   ============================================================= */
window.mapScene = (() => {
  const VPX = 800;
  const W = 1600, H = 900;

  const PAL = {
    dust2:   { sky: ['#78add8', '#eedcb7'], wallL: ['#d2ad76', '#a98250'], wallR: ['#c9a36d', '#9c7647'], floor: ['#c59d68', '#8a6942'], back: '#cfa874', far: '#d9c09a', seam: 'rgba(95,62,30,.22)', feature: 'doors',   prop: 'crate' },
    mirage:  { sky: ['#82bde8', '#f4e7cc'], wallL: ['#e0caa4', '#b99f78'], wallR: ['#d8c19a', '#ae9570'], floor: ['#d3ba92', '#9a8261'], back: '#dcc59e', far: '#ece0c6', seam: 'rgba(110,85,50,.2)',  feature: 'arch',    prop: 'crate' },
    inferno: { sky: ['#93c3e6', '#f3e6cf'], wallL: ['#cf8a62', '#9f5d3d'], wallR: ['#dcb994', '#ad8a64'], floor: ['#958a7b', '#5c554b'], back: '#e6cba5', far: '#c98663', seam: 'rgba(80,40,20,.22)',  feature: 'shutters', prop: 'barrel' },
    nuke:    { sky: ['#8197ad', '#d9e0e6'], wallL: ['#9aa2a6', '#6c7378'], wallR: ['#8d959a', '#5f666b'], floor: ['#73787b', '#44484b'], back: '#8a9296', far: '#b5bec4', seam: 'rgba(30,35,40,.25)',  feature: 'hangar',  prop: 'container' },
    ancient: { sky: ['#9fc4bb', '#e8ead6'], wallL: ['#8a9372', '#5c6549'], wallR: ['#7f886a', '#555e44'], floor: ['#7f7a63', '#4d493a'], back: '#959978', far: '#6f8a5c', seam: 'rgba(30,40,20,.28)',  feature: 'temple',  prop: 'plants' },
  };

  // Corridor geometry
  const L = { top: [[0, 70], [520, 300]], bot: [[0, 900], [520, 640]] };
  const R = { top: [[1600, 40], [1080, 290]], bot: [[1600, 900], [1080, 645]] };
  const BACK_TOP = 372, BACK_BOT = 642;
  const lerp = (a, b, t) => a + (b - a) * t;
  const pts = arr => arr.map(p => p.join(',')).join(' ');

  function wallLines(side, seam) {
    let out = '';
    const [t0, t1] = side.top, [b0, b1] = side.bot;
    for (let k = 1; k < 9; k++) {
      const f = k / 9;
      out += `<line x1="${t0[0]}" y1="${lerp(t0[1], b0[1], f)}" x2="${t1[0]}" y2="${lerp(t1[1], b1[1], f)}"/>`;
    }
    [0.1, 0.22, 0.33, 0.43, 0.52, 0.6, 0.68, 0.75, 0.82, 0.88, 0.94].forEach((t, i) => {
      const x = lerp(t0[0], t1[0], t);
      const yt = lerp(t0[1], t1[1], t), yb = lerp(b0[1], b1[1], t);
      const a = i % 2 ? 0.15 : 0.45, b = i % 2 ? 0.6 : 0.85; // staggered blocks
      out += `<line x1="${x}" y1="${lerp(yt, yb, a)}" x2="${x}" y2="${lerp(yt, yb, b)}"/>`;
    });
    return `<g stroke="${seam}" stroke-width="3">${out}</g>`;
  }

  function floorLines() {
    let out = '';
    for (let x = -1200; x <= 2800; x += 200) out += `<line x1="${VPX}" y1="470" x2="${x}" y2="${H}"/>`;
    [662, 690, 730, 790, 870].forEach(y => {
      const xl = 520 * (900 - y) / 260, xr = 1600 - 520 * (900 - y) / 255;
      out += `<line x1="${xl}" y1="${y}" x2="${xr}" y2="${y}"/>`;
    });
    return out;
  }

  const features = {
    doors: p => `
      <path d="M612 642V458q0-70 188-70t188 70v184Z" fill="#b88f5c"/>
      <rect x="640" y="452" width="320" height="190" fill="#3b2817"/>
      <rect x="648" y="460" width="150" height="182" fill="#7b5331"/>
      <rect x="822" y="460" width="130" height="182" fill="#6c4829"/>
      <rect x="798" y="460" width="24" height="182" fill="#140d07"/>
      <g stroke="#4f3219" stroke-width="4">
        ${[0, 1, 2, 3, 4].map(i => `<line x1="${660 + i * 30}" y1="462" x2="${660 + i * 30}" y2="640"/>`).join('')}
        ${[0, 1, 2, 3].map(i => `<line x1="${836 + i * 30}" y1="462" x2="${836 + i * 30}" y2="640"/>`).join('')}
        <line x1="648" y1="520" x2="798" y2="520"/><line x1="822" y1="520" x2="952" y2="520"/>
        <line x1="648" y1="590" x2="798" y2="590"/><line x1="822" y1="590" x2="952" y2="590"/>
      </g>
      <rect x="540" y="372" width="520" height="14" fill="rgba(0,0,0,.12)"/>`,
    arch: p => `
      <path d="M690 642V492a110 110 0 0 1 220 0v150Z" fill="url(#g-court)"/>
      <path d="M730 642V560h60v-40h80v122Z" fill="#e8d6b2" opacity=".9"/>
      <path d="M690 642V492a110 110 0 0 1 220 0v150" fill="none" stroke="#b39770" stroke-width="16"/>
      <g fill="#3f7fa3" opacity=".75">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<rect x="${548 + i * 64}" y="392" width="40" height="18" rx="3"/>`).join('')}</g>
      <rect x="560" y="470" width="90" height="120" rx="45" fill="#2b2117" opacity=".7"/>
      <rect x="950" y="470" width="90" height="120" rx="45" fill="#2b2117" opacity=".7"/>`,
    shutters: p => `
      <rect x="520" y="358" width="560" height="22" fill="#9a3d25"/>
      ${[[580, 410], [760, 410], [940, 410], [580, 520], [940, 520]].map(([x, y]) => `
        <rect x="${x}" y="${y}" width="80" height="80" fill="#2d2620"/>
        <rect x="${x - 26}" y="${y}" width="26" height="80" fill="#4d7a48"/>
        <rect x="${x + 80}" y="${y}" width="26" height="80" fill="#4d7a48"/>
        <rect x="${x - 6}" y="${y + 80}" width="92" height="14" fill="#7a4a2c"/>
        <g fill="#d8343a">${[0, 1, 2, 3, 4].map(i => `<circle cx="${x + 6 + i * 17}" cy="${y + 78}" r="7"/>`).join('')}</g>`).join('')}
      <path d="M752 642v-80a48 48 0 0 1 96 0v80Z" fill="#1c1611"/>`,
    hangar: p => `
      <defs><pattern id="g-haz" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="20" height="40" fill="#f2c230"/><rect x="20" width="20" height="40" fill="#1b1b1b"/></pattern></defs>
      <rect x="610" y="418" width="380" height="224" fill="#5c6468"/>
      <g stroke="#4a5155" stroke-width="5">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<line x1="612" y1="${440 + i * 26}" x2="988" y2="${440 + i * 26}"/>`).join('')}</g>
      <rect x="610" y="612" width="380" height="30" fill="url(#g-haz)"/>
      <rect x="600" y="408" width="400" height="14" fill="#3b4245"/>
      <text x="800" y="400" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="22" fill="#2f3538" letter-spacing="4">SECTOR B</text>`,
    temple: p => `
      <rect x="600" y="520" width="400" height="122" fill="#7c8264"/>
      <rect x="640" y="460" width="320" height="64" fill="#868c6d"/>
      <rect x="690" y="404" width="220" height="60" fill="#90967a"/>
      <path d="M752 642v-92h96v92Z" fill="#191b13"/>
      <g fill="#4b6a37">${[[600, 520, 40], [995, 520, 34], [650, 460, 26], [940, 462, 30], [700, 404, 22], [905, 404, 24]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
      <g stroke="rgba(30,35,20,.35)" stroke-width="3">${[540, 560, 580].map(y => `<line x1="600" y1="${y}" x2="1000" y2="${y}"/>`).join('')}</g>`,
  };

  const props = {
    crate: () => `
      <polygon points="230,640 420,640 452,616 262,616" fill="#a5743f"/>
      <rect x="230" y="640" width="190" height="190" fill="#8a5b2e"/>
      <polygon points="420,640 452,616 452,800 420,830" fill="#6b4521"/>
      <g stroke="#5e3d1c" stroke-width="10"><rect x="240" y="650" width="170" height="170" fill="none"/><line x1="240" y1="650" x2="410" y2="820"/></g>`,
    barrel: () => `
      <rect x="1190" y="660" width="120" height="170" rx="14" fill="#6f4a2e"/>
      <ellipse cx="1250" cy="662" rx="60" ry="16" fill="#8a6040"/>
      <g stroke="#3e2a1a" stroke-width="8"><line x1="1190" y1="700" x2="1310" y2="700"/><line x1="1190" y1="790" x2="1310" y2="790"/></g>`,
    container: () => `
      <polygon points="1140,560 1420,560 1450,540 1170,540" fill="#3f6f9a"/>
      <rect x="1140" y="560" width="280" height="260" fill="#2f5b82"/>
      <g stroke="#244a6b" stroke-width="8">${[0, 1, 2, 3, 4, 5, 6].map(i => `<line x1="${1160 + i * 40}" y1="566" x2="${1160 + i * 40}" y2="815"/>`).join('')}</g>`,
    plants: () => `
      <g fill="#3f5d2e">${[[60, 860, 120], [200, 900, 90], [1500, 870, 130], [1380, 905, 80]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
      <g fill="#527a3a">${[[110, 820, 60], [1450, 820, 70]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`,
  };

  return function scene(id) {
    const p = PAL[id] || PAL.dust2;
    const u = `${id}-${Math.random().toString(36).slice(2, 7)}`;
    const fl = `fl-${u}`, sk = `sk-${u}`, wl = `wl-${u}`, wr = `wr-${u}`, ff = `ff-${u}`, hz = `hz-${u}`;
    const feat = features[p.feature](p).replace(/g-court/g, `court-${u}`).replace(/g-haz/g, `haz-${u}`);
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="${sk}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></linearGradient>
        <linearGradient id="${wl}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.wallL[1]}"/><stop offset="1" stop-color="${p.wallL[0]}"/></linearGradient>
        <linearGradient id="${wr}" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="${p.wallR[1]}"/><stop offset="1" stop-color="${p.wallR[0]}"/></linearGradient>
        <linearGradient id="${ff}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${p.floor[1]}"/><stop offset="1" stop-color="${p.floor[0]}"/></linearGradient>
        <linearGradient id="court-${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6de"/><stop offset="1" stop-color="#e7cf9f"/></linearGradient>
        <radialGradient id="${hz}" cx=".5" cy=".52" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
        <clipPath id="${fl}"><polygon points="${pts([L.bot[0], L.bot[1], R.bot[1], R.bot[0]])}"/></clipPath>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#${sk})"/>
      <path d="M480 372V300h70v-40h60v40h120v-70h50v70h160v-30h70v-60h40v90h90v72Z" fill="${p.far}" opacity=".85"/>
      <rect x="520" y="${BACK_TOP}" width="560" height="${BACK_BOT - BACK_TOP}" fill="${p.back}"/>
      ${feat}
      <polygon points="${pts([L.bot[0], L.bot[1], R.bot[1], R.bot[0]])}" fill="url(#${ff})"/>
      <g clip-path="url(#${fl})" stroke="rgba(0,0,0,.12)" stroke-width="3">${floorLines()}</g>
      <polygon points="${pts([L.top[0], L.top[1], L.bot[1], L.bot[0]])}" fill="url(#${wl})"/>
      ${wallLines(L, p.seam)}
      <polygon points="${pts([R.top[0], R.top[1], R.bot[1], R.bot[0]])}" fill="url(#${wr})"/>
      ${wallLines(R, p.seam)}
      <polygon points="${pts([R.top[0], R.top[1], R.bot[1], R.bot[0]])}" fill="rgba(0,0,0,.16)"/>
      <polyline points="${pts(L.top)}" stroke="rgba(0,0,0,.25)" stroke-width="10" fill="none"/>
      <polyline points="${pts(R.top)}" stroke="rgba(0,0,0,.3)" stroke-width="10" fill="none"/>
      ${props[p.prop]()}
      <rect width="${W}" height="${H}" fill="url(#${hz})"/>
    </svg>`;
  };
})();
