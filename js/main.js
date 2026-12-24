/* =============================================================
   MagicTater: interactions (plain JS, no dependencies)
   Content: js/data.js (window.SITE) + data/feed.js (window.FEED,
   written by tools/update-feed.py). Map art: js/maps.js.
   ============================================================= */
(() => {
  'use strict';

  const S = window.SITE;
  if (!S) { console.error('window.SITE is missing. Is js/data.js loaded before main.js?'); return; }
  const FEED = window.FEED || { streams: [], videos: [] };

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ext = 'target="_blank" rel="noopener noreferrer"';
  const isFile = location.protocol === 'file:';
  const YT = S.platforms.youtube;
  const KK = S.platforms.kick;
  const PLAT = { youtube: { ...YT, icon: 'yt' }, kick: { ...KK, icon: 'kick' } };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };

  /* ---------- Toast ---------- */
  const toastEl = $('#toast');
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  /* ---------- Clipboard (with fallbacks for file:// and sandboxed frames) ---------- */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        // Some browsers/frames leave the promise pending on a permission prompt: don't wait forever
        await Promise.race([
          navigator.clipboard.writeText(text),
          new Promise((_, reject) => setTimeout(() => reject(new Error('clipboard timeout')), 900)),
        ]);
        return true;
      }
    } catch (e) { /* fall through */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  /* ---------- Formatting ---------- */
  const fmtDur = s => {
    s = Math.round(Number(s) || 0);
    if (!s) return '';
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(sec).padStart(2, '0')}`;
  };
  const fmtViews = n => {
    if (n === null || n === undefined || n === '') return '';
    n = Number(n);
    const v = n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K` : String(n);
    return `${v} ${n === 1 ? 'view' : 'views'}`;
  };
  const fmtDate = iso => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  const relDay = iso => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const days = Math.floor((Date.now() - d) / 864e5);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 30 ? `${days} days ago` : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  /* =============================================================
     Icy name: snow caps, icicles and a Santa hat, fitted to the
     letter shapes (measured from a canvas render of the font)
     ============================================================= */
  function buildIceTitle() {
    const host = $('#ice-title');
    const text = S.name || 'MagicTater';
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
    const padX = 30, padTop = Math.round(FS * 0.74), padBot = 40;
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
            <stop offset="0" stop-color="#ffffff"/><stop offset=".2" stop-color="#e3f8ff"/><stop offset=".5" stop-color="#8fdcff"/><stop offset=".8" stop-color="#3fa6ef"/><stop offset="1" stop-color="#2a74d4"/>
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
        <g class="icicles" fill="url(#icicle)">${icicles}</g>
        <g class="depth" fill="#0d3966" stroke="#0d3966" stroke-width="6" stroke-linejoin="round" transform="translate(0 7)">${txt}</g>
        <g fill="none" stroke="#04182e" stroke-width="7" stroke-linejoin="round">${txt}</g>
        <g clip-path="url(#iceClip)">
          <rect width="${W}" height="${H}" fill="url(#iceFill)"/>
          <rect width="${W}" height="${H}" fill="#fff" filter="url(#frost)" opacity=".3"/>
          <rect class="shine" width="${W}" height="${H}" fill="url(#iceShine)"/>
        </g>
        <g fill="none" stroke="#e8fbff" stroke-width="1.4" stroke-opacity=".55">${txt}</g>
        <g class="caps" fill="#fbfeff" filter="url(#snowShade)">${snow}</g>
        ${hat}
        <g class="sparks" fill="#fff">${spark}</g>
      </svg>`;
    host.classList.add('built');
  }
  const fontReady = document.fonts && document.fonts.load
    ? Promise.race([document.fonts.load('400 120px "Russo One"'), new Promise(r => setTimeout(r, 2500))])
    : Promise.resolve();
  fontReady.catch(() => {}).then(() => { try { buildIceTitle(); } catch (e) { console.warn('ice title', e); } });

  /* =============================================================
     Socials (YouTube + Kick)
     ============================================================= */
  const platList = ['youtube', 'kick'].map(id => PLAT[id]);
  const socIcons = platList.map(p => `<li><a class="soc" href="${esc(p.url)}" ${ext} aria-label="${esc(p.label)}" style="--c:${esc(p.color)}">${icon(p.icon)}</a></li>`).join('');
  ['#hero-socials', '#mm-socials'].forEach(id => { $(id).innerHTML = socIcons; });
  $('#foot-follow').innerHTML = ['kick', 'youtube'].map(id => PLAT[id]).map(p =>
    `<li><a class="follow" href="${esc(p.url)}" ${ext} style="--c:${esc(p.color)}">${icon(p.icon)}<span>${esc(p.label)}</span><small>${esc(p.handle)}</small></a></li>`).join('');

  /* Hero stats */
  const newestStream = (FEED.streams || []).slice().sort((a, b) => String(b.published || '').localeCompare(String(a.published || '')))[0];
  const mainGame = S.games[0];
  $('#stats').innerHTML = [
    { ic: 'cross', v: 'CS2', l: `${mainGame ? mainGame.share : 70}% of streams` },
    newestStream ? { ic: 'clock', v: relDay(newestStream.published), l: 'Last stream', id: 'stat-last' } : null,
    { ic: 'cal', v: String(S.onYouTubeSince || 2021), l: 'On YouTube since' },
  ].filter(Boolean).map(s => `
    <li class="hstat"${s.id ? ` id="${s.id}"` : ''}><span class="hstat-ic">${icon(s.ic)}</span><span><b>${esc(s.v)}</b><small>${esc(s.l)}</small></span></li>`).join('');

  function renderLastStream() {
    const el = $('#stat-last b');
    if (el && lists.streams[0]) el.textContent = relDay(lists.streams[0].published);
  }

  /* Games (About) */
  $('#games').innerHTML = S.games.map(g => `
    <li class="game">
      <div class="game-top"><b>${esc(g.name)}</b><span>${Number(g.share)}%</span></div>
      <small>${esc(g.note)}</small>
      <span class="bar"><i style="--w:${Number(g.share)}%"></i></span>
    </li>`).join('');

  /* =============================================================
     Latest streams / videos cards + lightbox
     ============================================================= */
  // Sources: data/feed.js (with views + durations), refreshed live in the browser below
  const feedSrc = {
    yt: (FEED.streams || []).filter(x => x.platform !== 'kick'),
    kick: (FEED.streams || []).filter(x => x.platform === 'kick'),
    videos: (FEED.videos || []).slice(),
  };
  const byDate = (a, b) => String(b.published || '').localeCompare(String(a.published || ''));
  const lists = { streams: [], videos: [], clips: [] };
  function rebuildLists() {
    lists.streams = feedSrc.yt.concat(feedSrc.kick).sort(byDate).slice(0, 6);
    lists.videos = feedSrc.videos.slice(0, 6);
  }
  rebuildLists();

  const isLiveItem = it => it.platform === 'youtube' && live.youtube.live && live.youtube.id === it.id;
  const thumbOf = it => it.thumb || (it.platform === 'youtube' && it.id ? `https://i.ytimg.com/vi/${encodeURIComponent(it.id)}/hqdefault.jpg` : '');
  function card(it, i, list) {
    const p = PLAT[it.platform] || PLAT.youtube;
    const fresh = it.published && Date.now() - new Date(it.published) < 36 * 3600e3;
    const th = thumbOf(it);
    const meta = [fmtViews(it.views), fmtDate(it.published)].filter(Boolean).map(esc).join(' · ');
    return `<li class="vcard-item reveal" style="--d:${(i % 3) * 0.06}s">
      <button class="vcard" type="button" data-list="${list}" data-i="${i}" aria-label="Play: ${esc(it.title)}">
        <span class="thumb">
          ${th ? `<img src="${esc(th)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
          <span class="thumb-fallback">${icon(p.icon)}</span>
          <span class="thumb-shade"></span>
          ${isLiveItem(it) ? '<span class="chip chip-live"><span class="dot"></span> Live</span>' : fresh ? '<span class="chip chip-new">New</span>' : ''}
          ${it.duration ? `<span class="dur">${esc(typeof it.duration === 'number' ? fmtDur(it.duration) : it.duration)}</span>` : ''}
          <span class="play-sm">${icon('play')}</span>
        </span>
        <span class="vcard-body">
          <b>${esc(it.title)}</b>
          <small><span class="pf" style="--c:${esc(p.color)}">${icon(p.icon)}</span>${meta}</small>
        </span>
      </button>
    </li>`;
  }
  function emptyFeed(kind) {
    const url = kind === 'videos' ? `${YT.url}/videos` : `${YT.url}/streams`;
    return `<li class="feed-empty glass">
      <p><b>No ${kind} listed yet.</b> The list fills in when <code>tools/update-feed.py</code> runs (start-local.bat does it for you).</p>
      <a class="btn btn-ghost" href="${esc(url)}" ${ext}>${icon('yt')} Open on YouTube</a>
    </li>`;
  }
  function renderGrid(kind) {
    const el = $(kind === 'streams' ? '#stream-grid' : '#video-grid');
    const list = lists[kind];
    el.innerHTML = list.length ? list.map((it, i) => card(it, i, kind)).join('') : emptyFeed(kind);
    observeReveals(el);
  }

  // Kick past broadcasts: read straight from Kick's public API (it allows browser requests)
  async function loadKickVods() {
    if (!KK.slug) return;
    try {
      const r = await fetchWithTimeout(`https://kick.com/api/v2/channels/${encodeURIComponent(KK.slug)}/videos`);
      if (!r.ok) return;
      const data = await r.json();
      if (!Array.isArray(data) || !data.length) return;
      const have = new Set(feedSrc.kick.map(s => s.id));
      const vods = data.slice(0, 6).map(v => {
        const video = v.video || {};
        const uuid = video.uuid || v.uuid;
        let thumb = v.thumbnail;
        if (thumb && typeof thumb === 'object') thumb = thumb.src || thumb.url;
        return {
          platform: 'kick', id: uuid,
          title: String(v.session_title || 'Kick stream'),
          published: v.start_time || v.created_at,
          views: video.views ?? v.viewer_count ?? null,
          duration: Math.round((Number(v.duration) || 0) / 1000) || null,
          url: uuid ? `${KK.url}/videos/${uuid}` : KK.url,
          thumb: typeof thumb === 'string' ? thumb : '',
        };
      }).filter(v => v.id && !have.has(v.id));
      if (!vods.length) return;
      feedSrc.kick = feedSrc.kick.concat(vods);
      rebuildLists();
      renderGrid('streams');
    } catch (e) { /* Kick unreachable: YouTube list stays */ }
  }

  // Newest streams/videos straight from YouTube, so new ones show up without rebuilding feed.js.
  // YouTube's feed can't be read by browsers directly (no CORS), so it goes through rss2json.com.
  // Views and durations still come from feed.js; brand-new items show without them until the next update.
  const FEED_PROXY = 'https://api.rss2json.com/v1/api.json?rss_url=';
  const ytFeedUrl = prefix => `https://www.youtube.com/feeds/videos.xml?playlist_id=${prefix}${YT.channelId.slice(2)}`;
  async function fetchYtList(prefix) {
    const key = `mt-feed-${prefix}`;
    try {
      const c = JSON.parse(store.get(key) || 'null');
      if (c && Date.now() - c.t < 10 * 60e3 && Array.isArray(c.items)) return c.items;
    } catch (e) { /* bad cache */ }
    const r = await fetchWithTimeout(FEED_PROXY + encodeURIComponent(ytFeedUrl(prefix)));
    if (!r.ok) throw new Error(`feed ${r.status}`);
    const j = await r.json();
    if (j.status !== 'ok' || !Array.isArray(j.items)) throw new Error('feed not ok');
    const items = j.items.map(it => {
      const id = String(it.guid || '').replace('yt:video:', '') || ((String(it.link || '').match(/v=([\w-]{11})/) || [])[1]);
      return id && {
        platform: 'youtube', id, title: String(it.title || ''),
        published: it.pubDate ? `${String(it.pubDate).replace(' ', 'T')}Z` : '',
        url: `https://www.youtube.com/watch?v=${id}`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
    }).filter(Boolean).slice(0, 6);
    store.set(key, JSON.stringify({ t: Date.now(), items }));
    return items;
  }
  function mergeKnown(fresh, known) {
    const map = new Map(known.map(x => [x.id, x]));
    return fresh.map(f => ({ ...(map.get(f.id) || { views: null, duration: null }), ...f }));
  }
  async function refreshFeed() {
    const sig = () => JSON.stringify([lists.streams, lists.videos].map(l => l.map(x => x.id + x.title)));
    const before = sig();
    const [st, vi] = await Promise.allSettled([fetchYtList('UULV'), fetchYtList('UULF')]);
    if (st.status === 'fulfilled' && st.value.length) feedSrc.yt = mergeKnown(st.value, feedSrc.yt);
    if (vi.status === 'fulfilled' && vi.value.length) feedSrc.videos = mergeKnown(vi.value, feedSrc.videos);
    rebuildLists();
    if (sig() !== before) {
      renderGrid('streams');
      renderGrid('videos');
      renderLastStream();
    }
  }

  const lb = $('#lightbox');
  let lbList = 'streams', lbIndex = -1;

  function renderMedia() {
    const it = lists[lbList][lbIndex];
    if (!it) return;
    const p = PLAT[it.platform] || PLAT.youtube;
    const total = lists[lbList].length;
    $('#lb-title').textContent = it.title;
    $('#lb-meta').textContent = [p.label, it.duration ? (typeof it.duration === 'number' ? fmtDur(it.duration) : it.duration) : '', fmtViews(it.views), fmtDate(it.published)].filter(Boolean).join(' · ');
    $('#lb-count').textContent = `${lbIndex + 1} / ${total}`;
    const url = it.url || (it.platform === 'youtube' ? `https://www.youtube.com/watch?v=${it.id}` : KK.url);
    $('#lb-open').href = url;
    $('#lb-open').innerHTML = `${icon(p.icon)} Open on ${esc(p.label)}`;
    const canEmbed = it.platform === 'youtube' && it.id && !isFile;
    const th = thumbOf(it);
    $('#lb-stage').innerHTML = canEmbed
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(it.id)}?autoplay=1&rel=0" title="${esc(it.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>`
      : `<div class="lb-ph">
          ${th ? `<img src="${esc(th)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
          <div class="lb-ph-msg">
            <span class="big-play">${icon('play')}</span>
            <p>${isFile && it.platform === 'youtube' ? 'Videos play here once the site runs from start-local.bat or a web host.' : `This one plays on ${esc(p.label)}.`}</p>
            <a class="btn btn-primary" href="${esc(url)}" ${ext}>Watch on ${esc(p.label)} ${icon('out')}</a>
          </div>
        </div>`;
    $('#lb-prev').hidden = $('#lb-next').hidden = total < 2;
  }
  function openMedia(list, i) {
    lbList = list; lbIndex = i;
    renderMedia();
    if (!lb.open) {
      if (typeof lb.showModal === 'function') lb.showModal(); else lb.setAttribute('open', '');
      document.body.classList.add('lock');
    }
  }
  function closeMedia() {
    if (typeof lb.close === 'function') lb.close(); else { lb.removeAttribute('open'); lb.dispatchEvent(new Event('close')); }
  }
  function stepMedia(d) {
    const n = lists[lbList].length;
    if (n < 2) return;
    lbIndex = (lbIndex + d + n) % n;
    renderMedia();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.vcard');
    if (b) openMedia(b.dataset.list, Number(b.dataset.i));
  });
  $('#lb-close').addEventListener('click', closeMedia);
  $('#lb-prev').addEventListener('click', () => stepMedia(-1));
  $('#lb-next').addEventListener('click', () => stepMedia(1));
  lb.addEventListener('click', e => { if (e.target === lb) closeMedia(); });
  lb.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); stepMedia(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepMedia(-1); }
  });
  lb.addEventListener('close', () => {
    $('#lb-stage').innerHTML = '';
    document.body.classList.remove('lock');
  });

  /* =============================================================
     Live status (Kick API + YouTube oEmbed), live player
     ============================================================= */
  const demoLive = location.hash === '#live';
  const live = { youtube: { live: false }, kick: { live: false }, checked: false, src: null };

  async function fetchWithTimeout(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try { return await fetch(url, { signal: ctl.signal, credentials: 'omit' }); }
    finally { clearTimeout(timer); }
  }
  async function checkKick() {
    const r = await fetchWithTimeout(`https://kick.com/api/v2/channels/${encodeURIComponent(KK.slug)}`);
    if (!r.ok) throw new Error(`Kick ${r.status}`);
    const j = await r.json();
    const ls = j && j.livestream;
    if (!ls) return { live: false };
    const cat = ls.categories && ls.categories[0] ? String(ls.categories[0].name || '') : '';
    return { live: true, title: String(ls.session_title || 'Live on Kick'), viewers: Number(ls.viewer_count) || 0, game: cat };
  }
  async function checkYouTube() {
    // oEmbed resolves /channel/<id>/live only while a stream is on; it answers 404 otherwise
    const liveUrl = `https://www.youtube.com/channel/${YT.channelId}/live`;
    const r = await fetchWithTimeout(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(liveUrl)}`);
    if ([400, 401, 403, 404].includes(r.status)) return { live: false };
    if (!r.ok) throw new Error(`YouTube ${r.status}`);
    const j = await r.json();
    const m = String(j.html || '').match(/embed\/([\w-]{11})/);
    return m ? { live: true, id: m[1], title: String(j.title || 'Live on YouTube') } : { live: false };
  }
  const liveOn = () => (live.youtube.live ? 'youtube' : live.kick.live ? 'kick' : null);

  function renderStatus() {
    const on = liveOn();
    const p = on ? PLAT[on] : null;
    const info = on ? live[on] : null;

    const status = $('#status');
    status.classList.toggle('is-live', !!on);
    $('.status-t', status).textContent = on ? 'Live now' : 'Offline';
    $('.status-s', status).textContent = on
      ? `On ${p.label}: ${info.title}`
      : live.checked ? 'Catch the replays below · mostly live on YouTube' : 'Checking live status…';

    const watchUrl = on === 'kick' ? KK.url : on === 'youtube' ? `${YT.url}/live` : `${YT.url}/streams`;
    $$('.live-cta').forEach(b => {
      b.href = on ? '#live-now' : watchUrl;
      if (on) b.removeAttribute('target'); else b.setAttribute('target', '_blank');
      b.classList.toggle('is-live', !!on);
      $('.live-label', b).innerHTML = on ? `LIVE ${icon(p.icon)}` : 'Watch now';
    });
    $('#cta-kick').classList.toggle('is-live', !!live.kick.live);
    $('#cta-yt').classList.toggle('is-live', !!live.youtube.live);
  }

  function renderLive() {
    const on = liveOn();
    const sec = $('#live-now');
    sec.hidden = !on;
    if (!on) { $('#live-player').innerHTML = ''; $('#live-player').dataset.url = ''; return; }
    const both = live.youtube.live && live.kick.live;
    if (!live.src || !live[live.src].live) live.src = on;
    const src = live.src;
    const info = live[src];
    $('#src-switch').hidden = !both;
    $$('#src-switch button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.src === src)));
    $('#live-title').textContent = info.title || 'MagicTater is live';
    $('#live-sub').textContent = src === 'kick'
      ? ['Live on Kick', info.viewers ? `${info.viewers.toLocaleString()} watching` : '', info.game].filter(Boolean).join(' · ')
      : 'Live on YouTube right now';
    const stage = $('#live-player');
    let url;
    if (src === 'youtube') {
      url = info.id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(info.id)}?autoplay=1&mute=1&rel=0` : '';
    } else {
      url = `https://player.kick.com/${encodeURIComponent(KK.slug)}?muted=true&autoplay=true`;
    }
    if ((isFile && src === 'youtube') || !url) {
      if (stage.dataset.url !== 'msg') {
        stage.dataset.url = 'msg';
        stage.innerHTML = `<div class="player-msg">
            <p><b>${isFile ? 'YouTube players don\'t load on a page opened straight from a file.' : 'The live player is getting ready.'}</b><br>${isFile ? 'Double-click <code>start-local.bat</code> (or host the site) and the stream plays here.' : ''}</p>
            <a class="btn btn-primary" href="${esc(src === 'kick' ? KK.url : `${YT.url}/live`)}" ${ext}>${icon(PLAT[src].icon)} Watch on ${esc(PLAT[src].label)}</a>
          </div>`;
      }
    } else if (stage.dataset.url !== url) {
      stage.dataset.url = url;
      stage.innerHTML = `<iframe src="${esc(url)}" title="MagicTater live on ${esc(PLAT[src].label)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    }
  }

  async function refreshLive() {
    const [yt, kk] = await Promise.allSettled([checkYouTube(), checkKick()]);
    live.youtube = yt.status === 'fulfilled' ? yt.value : { live: false, failed: true };
    live.kick = kk.status === 'fulfilled' ? kk.value : { live: false, failed: true };
    if (demoLive) live.youtube = { live: true, id: (lists.streams[0] || {}).id || null, title: 'Preview of the live look (#live)' };
    live.checked = true;
    const liveKey = live.youtube.live ? live.youtube.id : '';
    if (liveKey !== (live.lastKey || '')) renderGrid('streams');
    live.lastKey = liveKey;
    renderStatus();
    renderLive();
  }
  $('#src-switch').addEventListener('click', e => {
    const b = e.target.closest('button[data-src]');
    if (!b) return;
    live.src = b.dataset.src;
    renderLive();
  });

  /* =============================================================
     CS2 config: everything is read from the cfg text in data.js
     ============================================================= */
  const C2 = S.cs2;
  const SENSITIVE = /^\s*(password|sv_password|rcon_password|name|con_enable|cl_clanid|sound_device_override|bugreporter_username|connect|cl_steamid)\b/i;
  const cfgText = C2.cfg.split(/\r?\n/).filter(l => !SENSITIVE.test(l)).join('\n').trim() + '\n';

  function parseCfg(text) {
    const cvars = {}, binds = [], aliases = {};
    text.split('\n').forEach(raw => {
      const line = raw.replace(/\/\/.*$/, '').trim();
      if (!line) return;
      const tok = [];
      line.replace(/"([^"]*)"|(\S+)/g, (_, q, w) => { tok.push(q !== undefined ? q : w); return ''; });
      const cmd = tok[0].toLowerCase();
      if (cmd === 'bind' && tok.length >= 3) binds.push({ key: tok[1], cmd: tok[2] });
      else if (cmd === 'alias' && tok.length >= 3) aliases[tok[1]] = tok[2];
      else if (tok.length >= 2) cvars[cmd] = tok[1];
    });
    return { cvars, binds, aliases };
  }
  const CFG = parseCfg(cfgText);
  const cv = CFG.cvars;
  const num = (k, d) => (k in cv && cv[k] !== '' && !isNaN(Number(cv[k])) ? Number(cv[k]) : d);
  const onOff = v => (Number(v) ? 'On' : 'Off');

  // Crosshair settings
  const PRESET_COLORS = [[250, 50, 50], [50, 250, 50], [250, 250, 50], [50, 50, 250], [50, 250, 250]];
  const colorIdx = num('cl_crosshaircolor', 1);
  const rgbArr = colorIdx === 5
    ? [num('cl_crosshaircolor_r', 50), num('cl_crosshaircolor_g', 250), num('cl_crosshaircolor_b', 50)]
    : PRESET_COLORS[colorIdx] || PRESET_COLORS[1];
  const X = {
    style: num('cl_crosshairstyle', 4),
    size: num('cl_crosshairsize', 5),
    gap: num('cl_crosshairgap', 1),
    thickness: num('cl_crosshairthickness', 0.5),
    dot: num('cl_crosshairdot', 0) === 1,
    tStyle: num('cl_crosshair_t', 0) === 1,
    outline: num('cl_crosshair_drawoutline', 1) === 1,
    outlineThickness: num('cl_crosshair_outlinethickness', 1),
    alpha: num('cl_crosshairusealpha', 1) ? num('cl_crosshairalpha', 255) / 255 : 1,
    rgb: `rgb(${rgbArr.join(',')})`,
    hex: '#' + rgbArr.map(n => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('').toUpperCase(),
  };

  // Rectangles for a crosshair centred on 0,0. `u` = pixels per crosshair unit.
  // CS2 sizes are defined on a 480-line screen, so at a given vertical resolution u = height / 480.
  function crosshairRects(x, u) {
    const len = Math.max(1, Math.round(x.size * u));
    const th = Math.max(1, Math.round(x.thickness * u));
    const gap = Math.round(Math.max(0, (x.gap + 4) * u / 2)); // approximation of the static-style gap
    const h = th / 2;
    const arms = [
      x.tStyle ? null : [-h, -gap - len, th, len],
      [-h, gap, th, len],
      [-gap - len, -h, len, th],
      [gap, -h, len, th],
    ].filter(Boolean);
    if (x.dot) arms.push([-h, -h, th, th]);
    return arms;
  }
  function crosshairMarkup(x, u, cx = 0, cy = 0) {
    const arms = crosshairRects(x, u);
    const o = x.outline ? Math.max(1, Math.round(x.outlineThickness * u / 2)) : 0;
    const R = ([ax, ay, w, h], pad, fill, op) => `<rect x="${cx + ax - pad}" y="${cy + ay - pad}" width="${w + pad * 2}" height="${h + pad * 2}" fill="${fill}" opacity="${op}"/>`;
    return `<g shape-rendering="crispEdges">${o ? arms.map(a => R(a, o, '#000', x.alpha)).join('') : ''}${arms.map(a => R(a, 0, x.rgb, x.alpha)).join('')}</g>`;
  }

  // Console one-liner, cfg block, params
  const chKeys = Object.keys(cv).filter(k => k === 'crosshair' || k.startsWith('cl_crosshair'));
  const chCommands = chKeys.map(k => `${k} ${cv[k]}`).join('; ');
  const chBlock = chKeys.map(k => `${k} "${cv[k]}"`).join('\n');
  $('#ch-cmds').textContent = chCommands;
  $('#ch-cfg').textContent = chBlock;
  if (C2.crosshairCode) {
    $('#ch-code').textContent = C2.crosshairCode;
    $('#ch-code-wrap').hidden = false;
    $('#ch-code-hint').textContent = 'Share code: CS2 › Settings › Crosshair › Import. Or paste the commands into the console (~).';
  }
  $('#ch-params').innerHTML = [
    ['Style', X.style], ['Size', X.size], ['Gap', X.gap], ['Thickness', X.thickness],
    ['Dot', X.dot ? 'On' : 'Off'], ['Outline', X.outline ? X.outlineThickness : 'Off'], ['T-style', X.tStyle ? 'On' : 'Off'],
  ].map(([k, v]) => `<li><small>${esc(k)}</small><b>${esc(v)}</b></li>`).join('')
    + `<li><small>Color</small><b><i class="sw" style="background:${X.rgb};color:${X.rgb}"></i>${esc(X.hex)}</b></li>`;

  // Crosshair tabs (code / config)
  const xhTabs = $$('#xh-tabs [role="tab"]');
  function selectXh(tab, focus) {
    xhTabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
  }
  xhTabs.forEach((t, i) => {
    t.addEventListener('click', () => selectXh(t));
    t.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); selectXh(xhTabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + xhTabs.length) % xhTabs.length], true); }
    });
  });

  /* ---------- Crosshair map preview ---------- */
  const SCREEN_H = Number(C2.screenHeight) || 1080;
  const SCREEN_W = Math.round(SCREEN_H * 16 / 9);
  const stage = $('#ch-stage'), inner = $('#ch-inner'), bg = $('#ch-bg'), real = $('#ch-real');
  inner.style.width = `${SCREEN_W}px`;
  inner.style.height = `${SCREEN_H}px`;
  real.setAttribute('viewBox', `0 0 ${SCREEN_W} ${SCREEN_H}`);
  real.innerHTML = crosshairMarkup(X, SCREEN_H / 480, Math.round(SCREEN_W / 2), Math.round(SCREEN_H / 2));

  const shots = {}; // map id -> 'ok' | 'none' (real screenshot available?)
  let currentMap = C2.maps[0].id, userShot = null, zoom = 'fit';

  function applyZoom() {
    if (!stage.clientWidth) return;
    const fit = Math.min(stage.clientWidth / SCREEN_W, stage.clientHeight / SCREEN_H);
    // Fit shows the whole screenshot; 1× = map at real pixels; never zoom out past "fit".
    // The crosshair never shrinks below its real pixel size, only grows with 2× / 4×.
    const z = zoom === 'fit' ? fit : Math.max(fit, Number(zoom));
    inner.style.transform = `translate(-50%, -50%) scale(${z})`;
    real.style.transform = z < 1 ? `scale(${1 / z})` : '';
  }
  function showMap(id) {
    currentMap = id;
    const m = C2.maps.find(x => x.id === id);
    let label;
    if (id === 'upload' && userShot) {
      bg.innerHTML = `<img src="${userShot}" alt="">`;
      label = 'Your screenshot';
    } else if (m && shots[m.id] === 'ok') {
      bg.innerHTML = `<img src="${esc(m.image)}" alt="">`;
      label = m.name;
    } else if (m) {
      bg.innerHTML = window.mapScene ? window.mapScene(m.id) : '';
      label = `${m.name} · drawn preview`;
    }
    $('#ch-map-label').textContent = label || '';
    $$('#map-picker [data-map]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.map === id)));
  }

  $('#map-picker').innerHTML = C2.maps.map(m => `<button type="button" data-map="${esc(m.id)}" aria-pressed="false">${esc(m.name)}</button>`).join('')
    + `<label class="upload-btn" data-map="upload" aria-pressed="false" title="Try it on your own screenshot">${icon('upload')}<span>Yours</span><input type="file" id="shot-input" accept="image/*" aria-label="Use your own screenshot"></label>`;

  $('#map-picker').addEventListener('click', e => {
    const b = e.target.closest('button[data-map]');
    if (b) showMap(b.dataset.map);
  });
  $('#shot-input').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (userShot) URL.revokeObjectURL(userShot);
    userShot = URL.createObjectURL(f);
    showMap('upload');
    toast('Screenshot loaded. This is how the crosshair sits on it');
  });
  $('#ch-zoom').addEventListener('click', e => {
    const b = e.target.closest('button[data-zoom]');
    if (!b) return;
    zoom = b.dataset.zoom;
    $$('#ch-zoom button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    applyZoom();
  });

  // Use real screenshots from assets/maps/ when they exist
  C2.maps.forEach(m => {
    if (!m.image) { shots[m.id] = 'none'; return; }
    const img = new Image();
    img.onload = () => { shots[m.id] = 'ok'; if (currentMap === m.id) showMap(m.id); };
    img.onerror = () => { shots[m.id] = 'none'; };
    img.src = m.image;
  });
  showMap(currentMap);
  if ('ResizeObserver' in window) new ResizeObserver(applyZoom).observe(stage);
  else window.addEventListener('resize', applyZoom);
  applyZoom();
  $('#ch-note').textContent = `The crosshair is drawn at its real size for ${C2.resolutionLabel || SCREEN_H + 'p'}. Use 2× / 4× to look closer. The gap is approximated.`;

  /* ---------- Mouse / viewmodel / HUD ---------- */
  const kv = rows => rows.filter(r => r && r[1] !== undefined && r[1] !== '').map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  const sens = num('sensitivity', null);
  const zoomSens = num('zoom_sensitivity_ratio', null);
  const dpi = Number(C2.dpi) || null;
  $('#sens-nums').innerHTML = [
    dpi ? `<div><b>${dpi}</b><small>DPI</small></div>` : '',
    sens !== null ? `<div><b>${esc(sens)}</b><small>Sensitivity</small></div>` : '',
    dpi && sens ? `<div class="hl"><b>${Math.round(dpi * sens)}</b><small>eDPI</small></div>` : '',
  ].join('');
  const findBind = cmd => CFG.binds.find(b => b.cmd.toLowerCase() === cmd);
  const keyName = k => ({ uparrow: '↑', downarrow: '↓', leftarrow: '←', rightarrow: '→', mouse1: 'Mouse 1', mouse2: 'Mouse 2', mouse3: 'Mouse 3', mouse4: 'Mouse 4', mouse5: 'Mouse 5', mwheelup: 'Wheel ↑', mwheeldown: 'Wheel ↓', alt: 'Alt', space: 'Space', ctrl: 'Ctrl', shift: 'Shift' }[k.toLowerCase()] || k.toUpperCase());
  const jump = CFG.binds.filter(b => b.cmd === '+jump').map(b => keyName(b.key)).join(' / ');
  $('#mouse-kv').innerHTML = kv([
    zoomSens !== null ? ['Zoom sensitivity', cv.zoom_sensitivity_ratio] : null,
    jump ? ['Jump', jump] : null,
    'cl_sniper_delay_unscope' in cv ? ['Unscope delay', onOff(cv.cl_sniper_delay_unscope)] : null,
  ]);

  const sw = findBind('switchhands');
  $('#vm-kv').innerHTML = kv([
    ['Viewmodel FOV', cv.viewmodel_fov],
    ['Offset X', cv.viewmodel_offset_x],
    ['Offset Y', cv.viewmodel_offset_y],
    ['Offset Z', cv.viewmodel_offset_z],
    ['Preset position', cv.viewmodel_presetpos],
    sw ? ['Switch hands', keyName(sw.key)] : null,
  ]);

  const radarBind = CFG.binds.find(b => /incrementvar\s+cl_radar_scale/i.test(b.cmd));
  $('#hud-kv').innerHTML = kv([
    ['Resolution', C2.resolutionLabel],
    ['HUD scale', cv.hud_scaling],
    ['HUD color', cv.cl_hud_color],
    radarBind ? ['Radar zoom', `Cycles with ${keyName(radarBind.key)}`] : ['Radar scale', cv.cl_radar_scale],
    'cl_showloadout' in cv ? ['Always show loadout', onOff(cv.cl_showloadout)] : null,
    'cl_show_team_equipment' in cv ? ['Team equipment', onOff(cv.cl_show_team_equipment)] : null,
    ['FPS cap', cv.fps_max],
    ['Rate', cv.rate],
  ]);

  /* ---------- Binds ---------- */
  const hide = (C2.hideBinds || []).map(k => k.toLowerCase());
  const labels = C2.bindLabels || {};
  $('#binds').innerHTML = CFG.binds
    .filter(b => !hide.includes(b.key.toLowerCase()))
    .map(b => {
      const label = labels[b.key.toLowerCase()] || b.cmd;
      const practice = /practice/i.test(label);
      return `<li class="${practice ? 'practice' : ''}"><kbd>${esc(keyName(b.key))}</kbd><span>${esc(label)}</span><code title="${esc(b.cmd)}">${esc(b.cmd)}</code></li>`;
    }).join('');

  /* ---------- cfg file ---------- */
  $('#cfg-name').textContent = C2.cfgName;
  const execCmd = `exec ${C2.cfgName.replace(/\.cfg$/i, '')}`;
  $('#exec-cmd').textContent = execCmd;
  $('#cfg-pre').innerHTML = cfgText.split('\n').map(line => {
    if (/^\s*\/\//.test(line)) return `<span class="c">${esc(line)}</span>`;
    const m = line.match(/^(\S+)(\s+)(.*)$/);
    if (!m) return `<span class="k">${esc(line)}</span>`;
    const rest = esc(m[3]).replace(/(&quot;.*?&quot;)/g, '<span class="v">$1</span>');
    return `<span class="k">${esc(m[1])}</span>${m[2]}${rest}`;
  }).join('\n');

  $('#cfg-download').addEventListener('click', () => {
    try {
      const url = URL.createObjectURL(new Blob([cfgText], { type: 'text/plain' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = C2.cfgName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(`${C2.cfgName} downloaded`);
    } catch (e) {
      toast('Download blocked here: use Copy instead');
    }
  });

  /* ---------- Copy buttons ---------- */
  const copySources = {
    crosshair: { text: () => chCommands, label: 'Crosshair commands', target: '#ch-cmds' },
    chcfg: { text: () => chBlock + '\n', label: 'Crosshair config', target: '#ch-cfg' },
    code: { text: () => C2.crosshairCode, label: 'Share code', target: '#ch-code' },
    cfg: { text: () => cfgText, label: C2.cfgName, target: '#cfg-pre' },
    exec: { text: () => execCmd, label: 'Exec command', target: '#exec-cmd' },
  };
  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-copy]');
    if (!btn) return;
    const src = copySources[btn.dataset.copy];
    if (!src) return;
    const lbl = $('.lbl', btn);
    const orig = btn.dataset.orig || (btn.dataset.orig = lbl.textContent);
    const ok = await copyText(src.text());
    if (ok) {
      btn.classList.add('ok');
      $('use', btn).setAttribute('href', '#i-check');
      lbl.textContent = 'Copied!';
      toast(`${src.label} copied to clipboard`);
      clearTimeout(btn._t);
      btn._t = setTimeout(() => {
        btn.classList.remove('ok');
        $('use', btn).setAttribute('href', '#i-copy');
        lbl.textContent = orig;
      }, 1800);
    } else {
      const range = document.createRange();
      range.selectNodeContents($(src.target));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      toast('Copy was blocked. Text is selected: press Ctrl+C');
    }
  });

  /* =============================================================
     Gear + Highlights (soft "coming soon" while empty)
     ============================================================= */
  const soon = (title, text) => `<div class="soon glass">
      <span class="soon-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64"><circle class="ring" cx="32" cy="32" r="29"/><circle cx="32" cy="32" r="21"/><path d="M24.5 24.5l15 15M39.5 24.5l-15 15"/></svg>
      </span>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      <span class="soon-chip">Coming soon</span>
    </div>`;

  const gear = S.gear || [];
  $('#gear').innerHTML = gear.length ? gear.map(g => `
    <div class="gear-group">
      <h3>${esc(g.group)}</h3>
      <ul class="gear-grid">
        ${g.items.map(it => `
          <li class="gear glass glow">
            <span class="gear-ic">${icon(it.icon)}</span>
            <div><small>${esc(it.label)}</small><b>${esc(it.name)}</b>${it.spec ? `<span class="spec">${esc(it.spec)}</span>` : ''}</div>
          </li>`).join('')}
      </ul>
    </div>`).join('') : soon('Gear & PC specs', 'The full setup list (PC, mouse, keyboard, monitor and stream gear) is on the way.');

  lists.clips = (S.clips || []).map(c => ({
    platform: 'youtube', id: c.youtubeId, title: c.title, duration: c.duration, published: c.date,
    url: c.youtubeId ? `https://www.youtube.com/watch?v=${c.youtubeId}` : YT.url,
  }));
  $('#clips').innerHTML = lists.clips.length
    ? `<ul class="vgrid">${lists.clips.map((c, i) => card(c, i, 'clips')).join('')}</ul>`
    : soon('Highlights', 'Best clutches, aces and funny moments from the streams will land here.');

  /* =============================================================
     Setup tabs (ARIA tabs, arrow keys, remembered choice)
     ============================================================= */
  const tabs = $$('#setup-tabs [role="tab"]');
  const tabInd = $('#setup-tabs .tab-ind');
  let activeTab = tabs[0];

  function moveIndicator(tab) {
    tabInd.style.width = `${tab.offsetWidth}px`;
    tabInd.style.transform = `translateX(${tab.offsetLeft}px)`;
  }
  function selectTab(tab, { focus = false, save = true } = {}) {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    activeTab = tab;
    moveIndicator(tab);
    if (tab.id === 'tab-cs2') requestAnimationFrame(applyZoom);
    if (focus) tab.focus();
    if (save) store.set('mt-tab', tab.id);
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', e => {
      const map = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 };
      if (e.key in map) { e.preventDefault(); selectTab(tabs[map[e.key]], { focus: true }); }
    });
  });
  const savedTab = document.getElementById(store.get('mt-tab') || '');
  selectTab(savedTab && tabs.includes(savedTab) ? savedTab : tabs[0], { save: false });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => moveIndicator(activeTab));

  /* =============================================================
     About
     ============================================================= */
  const A = S.about;
  $('#about-handle').textContent = A.handle;
  $('#about-bio').innerHTML = A.bio.map(p => `<p>${esc(p)}</p>`).join('');
  $('#about-facts').innerHTML = A.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

  /* =============================================================
     Falling snow (canvas) + toggle
     ============================================================= */
  const snowCv = $('#snow');
  const snowBtn = $('#snow-toggle');
  const sctx = snowCv.getContext('2d');
  let flakes = [], snowRaf = 0, snowOn = false, sw0 = 0, sh0 = 0, lastT = 0;

  function newFlake(anyY) {
    const r = 0.7 + Math.pow(Math.random(), 2.2) * 2.6;
    return {
      x: Math.random() * sw0, y: anyY ? Math.random() * sh0 : -12 - Math.random() * 40,
      r, vy: 22 + r * 16 + Math.random() * 10, sway: 8 + Math.random() * 22, ph: Math.random() * 6.28,
      sp: 0.5 + Math.random() * 1.1, a: 0.35 + Math.random() * 0.55, glyph: Math.random() < 0.07,
    };
  }
  function sizeSnow() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    sw0 = window.innerWidth; sh0 = window.innerHeight;
    snowCv.width = Math.round(sw0 * dpr); snowCv.height = Math.round(sh0 * dpr);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const target = Math.round(Math.min(150, Math.max(40, (sw0 * sh0) / 11000)));
    while (flakes.length < target) flakes.push(newFlake(true));
    flakes.length = target;
  }
  function drawSnow(t) {
    const dt = Math.min(0.05, (t - (lastT || t)) / 1000);
    lastT = t;
    sctx.clearRect(0, 0, sw0, sh0);
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.ph += f.sp * dt;
      const x = f.x + Math.sin(f.ph) * f.sway;
      if (f.y > sh0 + 14) Object.assign(f, newFlake(false));
      sctx.globalAlpha = f.a;
      if (f.glyph) {
        sctx.fillStyle = '#d8f3ff';
        sctx.font = `${Math.round(f.r * 5 + 6)}px system-ui, sans-serif`;
        sctx.fillText('❄', x, f.y);
      } else {
        sctx.fillStyle = '#ffffff';
        sctx.beginPath();
        sctx.arc(x, f.y, f.r, 0, 6.2832);
        sctx.fill();
      }
    }
    sctx.globalAlpha = 1;
    snowRaf = requestAnimationFrame(drawSnow);
  }
  function setSnow(on, save) {
    snowOn = on;
    snowBtn.setAttribute('aria-pressed', String(on));
    snowCv.classList.toggle('on', on);
    cancelAnimationFrame(snowRaf);
    if (on) { sizeSnow(); lastT = 0; snowRaf = requestAnimationFrame(drawSnow); }
    else sctx.clearRect(0, 0, sw0, sh0);
    if (save) store.set('mt-snow', on ? '1' : '0');
  }
  snowBtn.addEventListener('click', () => {
    setSnow(!snowOn, true);
    toast(snowOn ? 'Let it snow ❄' : 'Snow off');
  });
  window.addEventListener('resize', () => { if (snowOn) sizeSnow(); });
  const savedSnow = store.get('mt-snow');
  setSnow(savedSnow ? savedSnow === '1' : !reduceMotion, false);

  /* =============================================================
     Navbar: scrolled state, scroll-spy, mobile menu
     ============================================================= */
  const nav = $('#nav');
  const navLinks = $$('[data-link]');
  const spyEls = $$('[data-spy]');
  let ticking = false;

  function onScroll() {
    ticking = false;
    nav.classList.toggle('scrolled', window.scrollY > 8);
    const line = window.innerHeight * 0.35;
    let active = null;
    for (const el of spyEls) {
      if (el.getBoundingClientRect().top <= line) active = el.dataset.spy;
    }
    navLinks.forEach(a => a.classList.toggle('active', a.dataset.link === active));
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  const burger = $('#burger');
  const menu = $('#mobile-menu');
  function setMenu(open) {
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.classList.toggle('open', open);
    document.body.classList.toggle('lock', open);
    if (open) nav.classList.add('scrolled'); else onScroll();
  }
  burger.addEventListener('click', () => setMenu(burger.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); burger.focus(); }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1060 && menu.classList.contains('open')) setMenu(false);
    moveIndicator(activeTab);
  });

  /* =============================================================
     Motion: scroll reveal, cursor glow
     ============================================================= */
  const revealObs = 'IntersectionObserver' in window && !reduceMotion
    ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        el.classList.add('in');
        revealObs.unobserve(el);
        setTimeout(() => el.classList.remove('reveal'), 1100);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    : null;
  function observeReveals(root = document) {
    $$('.reveal', root).forEach(el => { if (revealObs) revealObs.observe(el); else el.classList.add('in'); });
  }

  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest('.glow');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });

  /* ---------- Start ---------- */
  renderGrid('streams');
  renderGrid('videos');
  observeReveals(document);
  loadKickVods();
  refreshFeed();
  setInterval(() => { if (!document.hidden) refreshFeed(); }, 15 * 60e3);
  renderStatus();
  refreshLive();
  let lastCheck = Date.now();
  setInterval(() => { if (!document.hidden) { lastCheck = Date.now(); refreshLive(); } }, 120000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastCheck > 60000) { lastCheck = Date.now(); refreshLive(); }
  });

  $('#year').textContent = String(new Date().getFullYear());
})();
