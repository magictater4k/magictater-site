/* =============================================================
   MagicTater: winter mode (loaded only when the snow button is on)
   Icy name: snow caps, icicles and a Santa hat, fitted to the
   letter shapes (measured from a canvas render of the font).
   ============================================================= */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadFont() {
    if (!document.getElementById('font-russo')) {
      const l = document.createElement('link');
      l.id = 'font-russo';
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Russo+One&display=swap';
      document.head.appendChild(l);
    }
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.race([document.fonts.load('400 120px "Russo One"'), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  }

    function buildIceTitle(host, text) {
    const FS = 120, LS = 3;
    const fontFamily = '"Russo One", "Rajdhani", "Arial Black", system-ui, sans-serif';
    const font = `400 ${FS}px ${fontFamily}`;
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.font = font;
    const chars = [...text];
    const xs = [];
    let adv = 0;
    chars.forEach(ch => { xs.push(adv); adv += ctx.measureText(ch).width + LS; });
    const textW = adv - LS;
    const mets = chars.map(ch => ctx.measureText(ch));
    const asc = Math.ceil(Math.max(...mets.map(m => m.actualBoundingBoxAscent || FS * 0.72)));
    const desc = Math.ceil(Math.max(0, ...mets.map(m => m.actualBoundingBoxDescent || 0)));
    const padX = 14, padTop = Math.round(FS * 0.74), padBot = 40;
    const W = Math.ceil(textW + padX * 2), H = Math.ceil(padTop + asc + desc + padBot);
    const y0 = padTop + asc; // baseline

    cv.width = W; cv.height = H;
    ctx.font = font;
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    chars.forEach((ch, i) => ctx.fillText(ch, padX + xs[i], y0));
    const px = ctx.getImageData(0, 0, W, H).data;
    const ink = (x, y) => px[(y * W + x) * 4 + 3] > 120;
    const top = new Int16Array(W).fill(-1), bot = new Int16Array(W).fill(-1);
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) if (ink(x, y)) { top[x] = y; break; }
      for (let y = H - 1; y >= 0; y--) if (ink(x, y)) { bot[x] = y; break; }
    }

    // deterministic pseudo-random so the title looks the same on every visit
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const wobble = x => 0.5 + 0.3 * Math.sin(x * 0.23) + 0.2 * Math.sin(x * 0.61 + 1.3);
    const f1 = n => n.toFixed(1);

    // runs of columns whose top / bottom edge is smooth
    function runs(arr, maxStep, keep) {
      const out = [];
      let cur = null;
      for (let x = 0; x < W; x++) {
        const v = arr[x];
        const ok = v >= 0 && keep(x, v);
        if (ok && cur && Math.abs(v - arr[x - 1]) <= maxStep) cur.push(x);
        else { if (cur && cur.length) out.push(cur); cur = ok ? [x] : null; }
      }
      if (cur && cur.length) out.push(cur);
      return out;
    }

    // Snow caps on every upward-facing edge
    const depth = FS * 0.085;
    let snow = '';
    runs(top, 3, () => true).filter(r => r.length >= 7).forEach(r => {
      const n = r.length, up = [], dn = [];
      for (let k = 0; k < n; k += 2) {
        const x = r[k], t = k / (n - 1 || 1);
        const taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.55);
        up.push(`${x},${f1(top[x] - taper * (2.5 + 5 * wobble(x)) + 0.5)}`);
        dn.unshift(`${x},${f1(top[x] + Math.max(1.5, taper * depth * (0.7 + 0.35 * wobble(x + 40))))}`);
      }
      const xe = r[n - 1];
      up.push(`${xe},${top[xe] + 1}`);
      snow += `<path d="M${up.join(' L')} L${dn.join(' L')}Z"/>`;
    });

    // Icicles under the flat bottoms that sit on the baseline (or the descender of g)
    let icicles = '';
    runs(bot, 1, (x, v) => v >= y0 - 4).filter(r => r.length >= 9).forEach(r => {
      let x = r[0] + 3 + rnd() * 6;
      while (x < r[r.length - 1] - 3) {
        const xi = Math.round(x), yb = bot[xi] + 1;
        const len = 9 + Math.pow(rnd(), 1.4) * 26, w = 4.5 + rnd() * 4.5, sk = (rnd() - 0.5) * 2.5;
        icicles += `<path d="M${f1(xi - w / 2)},${yb - 2} Q${f1(xi - w * 0.28)},${f1(yb + len * 0.45)} ${f1(xi + sk)},${f1(yb + len)} Q${f1(xi + w * 0.28)},${f1(yb + len * 0.45)} ${f1(xi + w / 2)},${yb - 2}Z"/>`;
        x += 11 + rnd() * 13;
      }
    });

    // Santa hat on the first letter
    const m0 = mets[0];
    const inkL = padX + xs[0] - (m0.actualBoundingBoxLeft || 0);
    const inkR = padX + xs[0] + (m0.actualBoundingBoxRight || m0.width);
    const inkT = y0 - (m0.actualBoundingBoxAscent || asc);
    const hs = ((inkR - inkL) / 100) * 0.96;
    const hat = `<g class="hat" transform="translate(${f1((inkL + inkR) / 2 - 6)} ${f1(inkT + 5 * hs)}) rotate(-14) scale(${hs.toFixed(3)})">
        <path d="M-46-6C-38-48-4-80 38-76C60-74 74-56 72-34C64-50 50-58 36-52C22-45 28-24 44-6Z" fill="url(#hatRed)"/>
        <path d="M38-76C60-74 74-56 72-34C66-46 56-54 44-54C52-60 52-70 38-76Z" fill="#8f0f22" opacity=".55"/>
        <path d="M-30-14C-20-44 4-66 30-70" fill="none" stroke="#ff8a8a" stroke-width="4" stroke-linecap="round" opacity=".35"/>
        <rect x="-54" y="-16" width="108" height="24" rx="12" fill="url(#fur)"/>
        <g fill="#fff">${[-44, -30, -16, -2, 12, 26, 40].map((cx, i) => `<circle cx="${cx}" cy="${i % 2 ? -14 : -15}" r="${i % 2 ? 6 : 7}"/>`).join('')}</g>
        <circle cx="72" cy="-32" r="13" fill="url(#pom)"/>
      </g>`;

    // Sparkles on the ice
    let spark = '';
    for (let i = 0; i < 6; i++) {
      let x = 0, tries = 0;
      do { x = Math.round(padX + rnd() * textW); tries++; } while (top[x] < 0 && tries < 40);
      if (top[x] < 0) continue;
      const y = top[x] + 10 + rnd() * (bot[x] - top[x] - 20);
      const s = 0.55 + rnd() * 0.7;
      spark += `<g transform="translate(${x} ${f1(y)}) scale(${s.toFixed(2)})"><path class="spk" style="--d:${(i * 0.7).toFixed(1)}s" d="M0-9L1.8-1.8 9 0 1.8 1.8 0 9-1.8 1.8-9 0-1.8-1.8Z"/></g>`;
    }

    const tx = `x="${chars.map((_, i) => f1(padX + xs[i])).join(' ')}" y="${y0}"`;
    const txt = `<text ${tx} font-family='${fontFamily}' font-size="${FS}">${esc(text)}</text>`;
    const capY = y0 - asc;
    host.innerHTML = `<span class="sr-only">${esc(text)}</span>
      <svg class="ice-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="iceFill" gradientUnits="userSpaceOnUse" x1="0" y1="${capY}" x2="0" y2="${y0 + desc}">
            <stop offset="0" stop-color="#ffffff"/><stop offset=".18" stop-color="#eefbff"/><stop offset=".46" stop-color="#9fe2ff"/><stop offset=".74" stop-color="#3d9ff0"/><stop offset="1" stop-color="#1f5cc2"/>
          </linearGradient>
          <linearGradient id="iceShine" x1="0" y1="0" x2="1" y2="1">
            <stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset=".47" stop-color="#fff" stop-opacity=".55"/><stop offset=".53" stop-color="#fff" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="icicle" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#f2fcff"/><stop offset=".55" stop-color="#b9e9ff" stop-opacity=".9"/><stop offset="1" stop-color="#7fd0ff" stop-opacity=".2"/>
          </linearGradient>
          <linearGradient id="hatRed" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ff3049"/><stop offset="1" stop-color="#c3112b"/></linearGradient>
          <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d4ecf7"/></linearGradient>
          <radialGradient id="pom" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe6f2"/></radialGradient>
          <filter id="frost" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4"/>
            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  3.2 0 0 0 -1.55"/>
          </filter>
          <filter id="snowShade" x="-5%" y="-30%" width="110%" height="180%">
            <feDropShadow dx="0" dy="2" stdDeviation="1.4" flood-color="#2b6fae" flood-opacity=".55"/>
          </filter>
          <clipPath id="iceClip">${txt}</clipPath>
        </defs>
        <g class="rim" fill="none" stroke="#8fd8ff" stroke-opacity=".28" stroke-width="12" stroke-linejoin="round">${txt}</g>
        <g class="icicles" fill="url(#icicle)">${icicles}</g>
        <g class="depth" fill="#0d3966" stroke="#0d3966" stroke-width="6" stroke-linejoin="round" transform="translate(0 7)">${txt}</g>
        <g fill="none" stroke="#04182e" stroke-width="7" stroke-linejoin="round">${txt}</g>
        <g clip-path="url(#iceClip)">
          <rect width="${W}" height="${H}" fill="url(#iceFill)"/>
          <rect width="${W}" height="${H}" fill="#fff" filter="url(#frost)" opacity=".3"/>
          <rect class="shine" width="${W}" height="${H}" fill="url(#iceShine)"/>
        </g>
        <g fill="none" stroke="#f2fdff" stroke-width="1.6" stroke-opacity=".7">${txt}</g>
        <g class="caps" fill="#fbfeff" filter="url(#snowShade)">${snow}</g>
        ${hat}
        <g class="sparks" fill="#fff">${spark}</g>
      </svg>`;
    host.classList.add('built');
  }

  window.MT_WINTER = {
    async build(host, text) {
      await loadFont();
      buildIceTitle(host, text);
    },
  };
})();
