/* =============================================================
   MagicTater: interactions (plain JS, no dependencies)
   Content:  js/data.js (window.SITE)
   Data:     data/feed.js (window.FEED, written by tools/update-feed.py),
             refreshed live through js/api.js (window.MT_API)
   Map art:  js/maps.js · Winter mode: js/winter.js (loaded on demand)
   ============================================================= */
(() => {
  'use strict';

  const S = window.SITE;
  if (!S) { console.error('window.SITE is missing. Is js/data.js loaded before main.js?'); return; }
  const FEED = window.FEED || { streams: [], videos: [], clips: [] };
  const API = window.MT_API;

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
  const store = API ? API.store : { get: () => null, set: () => {} };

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
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
  };
  const durOf = it => (typeof it.duration === 'number' ? fmtDur(it.duration) : (it.duration || ''));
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
  const fmtAgo = iso => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const mins = Math.max(0, Math.round((Date.now() - d) / 60e3));
    if (mins < 60) return mins <= 1 ? 'Just now' : `${mins} minutes ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs === 1 ? '1 hour ago' : `${hrs} hours ago`;
    const days = Math.round(hrs / 24);
    if (days < 30) return days === 1 ? 'Yesterday' : `${days} days ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  };
  const fmtDay = iso => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  };
  // Compact age for the corner chip: "45m ago", "9h ago", "3d ago", then the date
  const fmtAgoShort = iso => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const mins = Math.max(0, Math.round((Date.now() - d) / 60e3));
    if (mins < 60) return mins <= 1 ? 'Just now' : `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.round(hrs / 24);
    return days < 7 ? `${days}d ago` : fmtDay(iso);
  };

  /* =============================================================
     Thumbnails: best available size, skeleton until it has loaded
     ============================================================= */
  // YouTube serves a 120×90 grey placeholder when a size doesn't exist, so step down
  // maxres (1280) → sd (640) → hq (480). object-fit: cover crops any letterbox bars.
  const hiRes = (window.devicePixelRatio || 1) > 1.4 || window.innerWidth > 1500;
  function thumbHTML(it, { extra = '', eager = false, fill = false } = {}) {
    const p = PLAT[it.platform] || PLAT.youtube;
    let src = it.thumb || '', next = '';
    if (it.platform === 'youtube' && it.id && !/_live\.jpg/.test(src)) {
      const sizes = hiRes ? ['maxresdefault', 'sddefault', 'hqdefault'] : ['sddefault', 'hqdefault'];
      src = `https://i.ytimg.com/vi/${encodeURIComponent(it.id)}/${sizes[0]}.jpg`;
      next = sizes.slice(1).join(',');
    }
    return `<span class="thumb is-loading">
        ${src && fill ? `<img class="fill" src="${esc(src)}" data-next="${next}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">` : ''}
        ${src ? `<img src="${esc(src)}" data-next="${next}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">` : ''}
        <span class="thumb-fallback">${icon(p.icon)}</span>
        ${extra}
      </span>`;
  }
  function stepThumb(img) {
    const [n, ...rest] = (img.dataset.next || '').split(',').filter(Boolean);
    if (!n) return false;
    img.dataset.next = rest.join(',');
    img.src = img.src.replace(/[a-z]+default\.jpg/, `${n}.jpg`);
    return true;
  }
  const thumbDone = (img, ok) => {
    const t = img.closest('.thumb');
    if (!t) return;
    if (img.classList.contains('fill')) { if (!ok) img.remove(); return; }
    t.classList.remove('is-loading');
    t.classList.add(ok ? 'is-loaded' : 'is-failed');
    if (!ok) img.remove();
  };
  document.addEventListener('load', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('.thumb')) return;
    if (img.naturalWidth <= 120 && stepThumb(img)) return;
    thumbDone(img, true);
  }, true);
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('.thumb')) return;
    if (!stepThumb(img)) thumbDone(img, false);
  }, true);

  /* =============================================================
     Socials, platform buttons, games
     ============================================================= */
  const platList = ['youtube', 'kick'].map(id => PLAT[id]);
  $('#mm-socials').innerHTML = platList.map(p => `<li><a class="soc" href="${esc(p.url)}" ${ext} aria-label="${esc(p.label)}" style="--c:${esc(p.color)}">${icon(p.icon)}</a></li>`).join('');
  $('#foot-follow').innerHTML = ['kick', 'youtube'].map(id => PLAT[id]).map(p =>
    `<li><a class="follow" href="${esc(p.url)}" ${ext} style="--c:${esc(p.color)}">${icon(p.icon)}<span>${esc(p.label)}</span><small>${esc(p.handle)}</small></a></li>`).join('');

  function renderPlats() {
    $('#hero-plats').innerHTML = platList.map(p => {
      const on = live[p.id] && live[p.id].live;
      return `<li><a class="plat${on ? ' is-live' : ''}" id="cta-${p.id === 'youtube' ? 'yt' : 'kick'}" href="${esc(on && p.id === 'youtube' ? `${YT.url}/live` : p.url)}" ${ext} style="--c:${esc(p.color)}">
        ${icon(p.icon)}<span><b>${esc(p.label)}</b><small>${esc(p.handle)}</small></span>${on ? '<em class="plat-live">Live</em>' : ''}
      </a></li>`;
    }).join('');
  }
  PLAT.youtube.id = 'youtube'; PLAT.kick.id = 'kick';

  $('#games').innerHTML = S.games.map(g => `
    <li class="game">
      <div class="game-top"><b>${esc(g.name)}</b><span>${Number(g.share)}%</span></div>
      <small>${esc(g.note)}</small>
      <span class="bar"><i style="--w:${Number(g.share)}%"></i></span>
    </li>`).join('');

  /* =============================================================
     Streams, videos and clips: data + cards + lightbox
     ============================================================= */
  const byDate = (a, b) => String(b.published || '').localeCompare(String(a.published || ''));
  const manualClips = (S.clips || []).map(c => ({
    platform: 'youtube', id: c.youtubeId, title: c.title, duration: c.duration, published: c.date,
    url: c.youtubeId ? `https://www.youtube.com/watch?v=${c.youtubeId}` : YT.url, tags: c.tags, game: c.game,
  }));
  const feedSrc = {
    yt: (FEED.streams || []).filter(x => x.platform !== 'kick'),
    kick: (FEED.streams || []).filter(x => x.platform === 'kick'),
    videos: (FEED.videos || []).slice(),
    clips: (FEED.clips || []).slice(),
  };
  const lists = { streams: [], videos: [], clips: [], clipsView: [] };
  const pending = { streams: true, videos: true, clips: true };
  function rebuildLists() {
    lists.streams = feedSrc.yt.concat(feedSrc.kick).sort(byDate).slice(0, 6);
    lists.videos = feedSrc.videos.slice(0, 6);
    const seen = new Set();
    lists.clips = manualClips.concat(feedSrc.clips).filter(c => c.id && !seen.has(c.id) && seen.add(c.id)).map(clipInfo);
  }

  const isLiveItem = it => it.platform === 'youtube' && live.youtube.live && live.youtube.id === it.id;
  const metaHTML = (it, p, absolute = false) => `<span class="meta">
      <span class="pf" style="--c:${esc(p.color)}" title="${esc(p.label)}">${icon(p.icon)}${absolute ? `<span class="pf-label">${esc(p.label)} replay</span>` : ''}</span>
      ${it.views !== null && it.views !== undefined ? `<span>${esc(fmtViews(it.views))}</span>` : ''}
      ${it.published ? `<time datetime="${esc(it.published)}" title="${esc(fmtDate(it.published))}">${esc(absolute ? fmtDay(it.published) : fmtAgo(it.published))}</time>` : ''}
    </span>`;

  function card(it, i, list) {
    const p = PLAT[it.platform] || PLAT.youtube;
    const liveNow = isLiveItem(it);
    const fresh = !liveNow && it.published && Date.now() - new Date(it.published) < 36 * 3600e3;
    const dur = liveNow ? '' : durOf(it);
    // Replays get a date chip top-right (over the LIVE sticker some stream thumbnails have
    // drawn in); the red Live badge only ever appears for the stream that is on right now.
    const replay = list === 'streams' && !liveNow;
    const badges = `${liveNow ? '<span class="badge badge-live"><span class="dot"></span>Live</span>' : fresh ? '<span class="badge badge-new">New</span>' : ''}
      ${replay && it.published ? `<span class="badge badge-corner" title="${esc(fmtDate(it.published))}">${esc(fmtAgoShort(it.published))}</span>` : ''}
      ${dur ? `<span class="badge badge-dur">${esc(dur)}</span>` : ''}
      <span class="play-cue">${icon('play')}<span>Play</span></span>`;
    return `<li>
      <button class="vcard" type="button" data-list="${list}" data-i="${i}" aria-label="Play ${esc(it.title)}">
        ${thumbHTML(it, { extra: badges })}
        <span class="vcard-body"><b>${esc(it.title)}</b>${metaHTML(it, p, replay)}</span>
      </button>
    </li>`;
  }
  const skeletons = (n, cls) => Array.from({ length: n }, () => `<li aria-hidden="true"><span class="${cls} skel">
      <span class="thumb is-loading"></span>
      <span class="vcard-body"><span class="skel-line"></span><span class="skel-line short"></span></span>
    </span></li>`).join('');
  function emptyFeed(kind) {
    const url = kind === 'videos' ? `${YT.url}/videos` : `${YT.url}/streams`;
    return `<li class="feed-empty">
      <p><b>No ${kind === 'videos' ? 'videos' : 'replays'} to show yet.</b> They appear here as soon as YouTube lists them.</p>
      <a class="btn btn-ghost" href="${esc(url)}" ${ext}>${icon('yt')} Open YouTube</a>
    </li>`;
  }
  function renderGrid(kind) {
    const el = $(kind === 'streams' ? '#stream-grid' : '#video-grid');
    const list = lists[kind];
    el.innerHTML = list.length ? list.map((it, i) => card(it, i, kind)).join('') : pending[kind] ? skeletons(3, 'vcard') : emptyFeed(kind);
    el.setAttribute('aria-busy', String(!list.length && pending[kind]));
  }

  async function loadKickVods() {
    if (!API || !KK.slug) return;
    try {
      const vods = await API.kickVods(KK.slug, 6);
      const have = new Set(feedSrc.kick.map(s => s.id));
      const add = vods.filter(v => !have.has(v.id));
      if (!add.length) return;
      feedSrc.kick = feedSrc.kick.concat(add);
      rebuildLists();
      renderGrid('streams');
      renderBanner();
    } catch (e) { /* Kick unreachable: YouTube list stays */ }
  }

  // Newest items straight from YouTube, so new ones show up without rebuilding feed.js.
  // Views and durations come from feed.js; brand-new items show without them until the next update.
  function mergeKnown(fresh, known) {
    const map = new Map(known.map(x => [x.id, x]));
    return fresh.map(f => {
      const k = map.get(f.id) || {};
      return { ...k, ...f, views: f.views ?? k.views ?? null, duration: f.duration ?? k.duration ?? null };
    });
  }
  async function refreshFeed() {
    const sig = () => JSON.stringify([lists.streams, lists.videos, lists.clips].map(l => l.map(x => x.id + x.title)));
    const before = sig();
    if (API) {
      const [st, vi, cl] = await Promise.allSettled([
        API.youtubeList(YT.channelId, 'UULV', 6), API.youtubeList(YT.channelId, 'UULF', 6), API.youtubeList(YT.channelId, 'UUSH', 12),
      ]);
      if (st.status === 'fulfilled' && st.value.length) feedSrc.yt = mergeKnown(st.value, feedSrc.yt);
      if (vi.status === 'fulfilled' && vi.value.length) feedSrc.videos = mergeKnown(vi.value, feedSrc.videos);
      if (cl.status === 'fulfilled' && cl.value.length) feedSrc.clips = mergeKnown(cl.value, feedSrc.clips);
    }
    const wasPending = pending.streams;
    pending.streams = pending.videos = pending.clips = false;
    rebuildLists();
    if (sig() !== before || wasPending) {
      renderGrid('streams');
      renderGrid('videos');
      renderClips();
      renderBanner();
    }
  }

  /* ---------- Lightbox ---------- */
  const lb = $('#lightbox');
  let lbList = 'streams', lbIndex = -1;
  const lbItems = () => (lbList === 'clips' ? lists.clipsView : lists[lbList]);

  function renderMedia() {
    const items = lbItems();
    const it = items[lbIndex];
    if (!it) return;
    const p = PLAT[it.platform] || PLAT.youtube;
    const total = items.length;
    lb.classList.toggle('vertical', lbList === 'clips');
    $('#lb-title').textContent = it.title;
    $('#lb-meta').textContent = [p.label, durOf(it), fmtViews(it.views), fmtDate(it.published)].filter(Boolean).join('  ·  ');
    $('#lb-count').textContent = `${lbIndex + 1} / ${total}`;
    const url = it.url || (it.platform === 'youtube' ? `https://www.youtube.com/watch?v=${it.id}` : KK.url);
    $('#lb-open').href = url;
    $('#lb-open').innerHTML = `${icon(p.icon)} Open on ${esc(p.label)}`;
    const canEmbed = it.platform === 'youtube' && it.id && !isFile;
    $('#lb-stage').innerHTML = canEmbed
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(it.id)}?autoplay=1&rel=0" title="${esc(it.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>`
      : `<div class="lb-ph">
          ${thumbHTML(it, { eager: true })}
          <div class="lb-ph-msg">
            <span class="big-play">${icon('play')}</span>
            <p>${isFile && it.platform === 'youtube' ? 'Videos play here once the site runs from start-local.bat or a web host.' : `This one plays on ${esc(p.label)}.`}</p>
            <a class="btn btn-primary" href="${esc(url)}" ${ext}>Watch on ${esc(p.label)}</a>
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
    const n = lbItems().length;
    if (n < 2) return;
    lbIndex = (lbIndex + d + n) % n;
    renderMedia();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.vcard[data-list], .ccard[data-list]');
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
     Highlights: filterable clip gallery (YouTube Shorts + data.js clips)
     ============================================================= */
  const CLIP_TYPES = [
    { id: 'clutch', label: 'Clutches', one: 'Clutch', test: /\b1v[1-5]\b|clutch/i },
    { id: 'multikill', label: 'Multi-kills', one: 'Multi-kill', test: /\b[2-5]k\b|\bace\b|\bmulti/i },
    { id: 'funny', label: 'Funny', one: 'Funny', test: /funny|\blol\b|\bxd\b|\bfail|troll|😂|🤣|инээд|хөгжилтэй|шог/i },
    { id: 'moments', label: 'Moments', one: 'Moment', test: null },
  ];
  function clipInfo(c) {
    const raw = String(c.title || '');
    let title = raw.replace(/#[^\s#]+/g, '').replace(/\s{2,}/g, ' ').trim();
    if (!title || /visit my (youtube )?channel|full video/i.test(title)) title = 'CS2 clip';
    title = title.charAt(0).toUpperCase() + title.slice(1);
    const game = c.game || (/apex/i.test(raw) ? 'Apex' : /minecraft/i.test(raw) ? 'Minecraft' : 'CS2');
    let tags = Array.isArray(c.tags) && c.tags.length ? c.tags : CLIP_TYPES.filter(t => t.test && t.test.test(raw)).map(t => t.id);
    if (!tags.length) tags = ['moments'];
    return { ...c, title, game, tags };
  }
  let clipFilter = 'all', clipQuery = '', clipSort = 'new';
  const fold = v => String(v || '').toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const clipUrl = c => c.url || (c.id ? `https://www.youtube.com/shorts/${c.id}` : `${YT.url}/shorts`);
  function clipCard(c, i) {
    const type = CLIP_TYPES.find(t => t.id === c.tags[0]);
    const dur = durOf(c);
    const badges = `${type ? `<span class="badge badge-tag">${esc(type.one)}</span>` : ''}
      ${dur ? `<span class="badge badge-dur">${esc(dur)}</span>` : ''}
      <span class="play-cue">${icon('play')}<span>Play</span></span>`;
    return `<li style="--i:${i}">
      <button class="ccard" type="button" data-list="clips" data-i="${i}" aria-label="Play clip: ${esc(c.title)}">
        ${thumbHTML(c, { extra: badges, fill: true })}
        <span class="ccard-body"><b>${esc(c.title)}</b><small>${esc(c.game)}${c.published ? ` <time datetime="${esc(c.published)}">${esc(fmtAgo(c.published))}</time>` : ''}</small></span>
      </button>
      <button class="ccard-share" type="button" data-share="${esc(clipUrl(c))}" aria-label="Copy link to clip: ${esc(c.title)}" title="Copy link">${icon('link')}</button>
    </li>`;
  }
  const SORTS = {
    new: (a, b) => String(b.published || '').localeCompare(String(a.published || '')),
    old: (a, b) => String(a.published || '').localeCompare(String(b.published || '')),
    short: (a, b) => (Number(a.duration) || 1e9) - (Number(b.duration) || 1e9),
    long: (a, b) => (Number(b.duration) || 0) - (Number(a.duration) || 0),
  };
  function renderClips(animate) {
    const grid = $('#clip-grid'), empty = $('#clip-empty'), bar = $('#clip-filters');
    const all = lists.clips;
    const games = [...new Set(all.map(c => c.game))];
    const filters = [{ id: 'all', label: 'All', n: all.length }]
      .concat(CLIP_TYPES.map(t => ({ id: t.id, label: t.label, n: all.filter(c => c.tags.includes(t.id)).length })))
      .concat(games.length > 1 ? games.map(g => ({ id: `game:${g}`, label: g, n: all.filter(c => c.game === g).length })) : [])
      .filter(f => f.id === 'all' || f.n);
    if (!filters.some(f => f.id === clipFilter)) clipFilter = 'all';
    $('#clip-tools').hidden = !all.length;
    bar.innerHTML = all.length ? filters.map(f => `<button type="button" class="chip-btn" data-filter="${esc(f.id)}" aria-pressed="${f.id === clipFilter}">${esc(f.label)}<span class="n">${f.n}</span></button>`).join('') : '';
    const q = fold(clipQuery.trim());
    lists.clipsView = all
      .filter(c => clipFilter === 'all' || c.tags.includes(clipFilter) || `game:${c.game}` === clipFilter)
      .filter(c => !q || fold(`${c.title} ${c.game} ${c.tags.join(' ')}`).includes(q))
      .slice().sort(SORTS[clipSort] || SORTS.new);

    if (!all.length) {
      grid.innerHTML = pending.clips ? skeletons(6, 'ccard') : '';
      grid.setAttribute('aria-busy', String(pending.clips));
      empty.hidden = pending.clips;
      empty.innerHTML = `<p><b>No clips yet.</b> Shorts posted on the channel show up here on their own.</p>
        <a class="btn btn-ghost" href="${esc(`${YT.url}/shorts`)}" ${ext}>${icon('yt')} Shorts on YouTube</a>`;
      return;
    }
    grid.setAttribute('aria-busy', 'false');
    grid.classList.toggle('animate', !!animate && !reduceMotion);
    grid.innerHTML = lists.clipsView.map(clipCard).join('');
    empty.hidden = lists.clipsView.length > 0;
    if (!lists.clipsView.length) {
      empty.innerHTML = `<p><b>No clips match${q ? ` “${esc(clipQuery.trim())}”` : ' this filter'}.</b> Try another word or show all clips.</p>
        <button class="btn btn-ghost" type="button" data-clip-reset>${icon('redo')} Show all clips</button>`;
    }
  }
  $('#clip-filters').addEventListener('click', e => {
    const b = e.target.closest('[data-filter]');
    if (!b || b.dataset.filter === clipFilter) return;
    clipFilter = b.dataset.filter;
    renderClips(true);
  });
  let clipQTimer;
  $('#clip-q').addEventListener('input', e => {
    clearTimeout(clipQTimer);
    clipQTimer = setTimeout(() => { clipQuery = e.target.value; renderClips(true); }, 140);
  });
  $('#clip-sort').addEventListener('change', e => { clipSort = e.target.value; renderClips(true); });
  $('#clip-empty').addEventListener('click', e => {
    if (!e.target.closest('[data-clip-reset]')) return;
    clipFilter = 'all'; clipQuery = ''; $('#clip-q').value = '';
    renderClips(true);
  });
  $('#clip-grid').addEventListener('click', async e => {
    const b = e.target.closest('[data-share]');
    if (!b) return;
    const ok = await copyText(b.dataset.share);
    toast(ok ? 'Clip link copied' : 'Copy was blocked. Long-press the clip to share it.');
    if (!ok) return;
    b.classList.add('ok');
    b.innerHTML = icon('check');
    setTimeout(() => { b.classList.remove('ok'); b.innerHTML = icon('link'); }, 1600);
  });

  /* =============================================================
     Live status (via js/api.js), hero banner, live player
     ============================================================= */
  const demoLive = location.hash === '#live';
  const live = { youtube: { live: false }, kick: { live: false }, checked: false, src: null };
  const liveOn = () => (live.youtube.live ? 'youtube' : live.kick.live ? 'kick' : null);

  function renderBanner() {
    const el = $('#onair');
    const on = liveOn();
    const latest = lists.streams[0] || lists.videos[0];
    const state = on ? 'live' : live.checked ? 'offline' : 'checking';
    el.dataset.state = state;
    const thumbBtn = $('#onair-thumb');
    let title, meta = [], label, actions, thumbItem, thumbBadge = '';

    if (on) {
      const p = PLAT[on], info = live[on];
      label = `Live now on ${p.label}`;
      title = info.title || 'MagicTater is live';
      if (info.game) meta.push(`<span class="tag">${esc(info.game)}</span>`);
      if (info.viewers) meta.push(`<span>${icon('eye')} ${esc(info.viewers.toLocaleString('en-US'))} watching</span>`);
      if (live.youtube.live && live.kick.live) meta.push('<span>Also live on Kick</span>');
      thumbItem = { platform: on, id: info.id, title, thumb: info.thumb || (latest && latest.thumb) || '' };
      thumbBadge = '<span class="badge badge-live"><span class="dot"></span>Live</span>';
      actions = `<a class="btn btn-live" href="#live-now">${icon('play')} Watch live</a>
        <a class="btn btn-ghost" href="${esc(on === 'kick' ? KK.url : `${YT.url}/live`)}" ${ext}>${icon(p.icon)} Open on ${esc(p.label)}</a>`;
      thumbBtn.setAttribute('aria-label', 'Watch the live stream');
    } else {
      const unknown = live.checked && live.youtube.unknown && live.kick.unknown;
      label = state === 'checking' ? 'Checking live status' : unknown ? 'Live status unavailable right now' : 'Offline right now';
      el.dataset.unknown = String(!!unknown);
      if (latest) {
        const p = PLAT[latest.platform] || PLAT.youtube;
        title = latest.title;
        meta.push(`<span>Last stream <time datetime="${esc(latest.published)}" title="${esc(fmtDate(latest.published))}">${esc(fmtAgo(latest.published).toLowerCase())}</time></span>`);
        if (durOf(latest)) meta.push(`<span>${esc(durOf(latest))} long</span>`);
        meta.push(`<span class="pf" style="--c:${esc(p.color)}">${icon(p.icon)} ${esc(p.label)}</span>`);
        thumbItem = latest;
        thumbBadge = '<span class="badge badge-corner">Replay</span>';
        actions = `<button class="btn btn-primary" type="button" data-play-latest>${icon('play')} Watch replay</button>
          <a class="btn btn-ghost" href="#streams">All replays</a>`;
        thumbBtn.setAttribute('aria-label', `Play the latest stream: ${latest.title}`);
      } else {
        title = pending.streams ? '' : 'Streams land here once the first one is up';
        actions = `<a class="btn btn-primary" href="${esc(YT.url)}" ${ext}>${icon('yt')} Open YouTube</a>`;
      }
    }
    $('#onair-label').textContent = label;
    $('#onair-title').innerHTML = title ? esc(title) : '<span class="skel-line"></span>';
    $('#onair-meta').innerHTML = meta.join('');
    $('#onair-act').innerHTML = actions;
    const key = thumbItem ? `${thumbItem.platform}:${thumbItem.id}:${state}` : '';
    if (thumbBtn.dataset.key !== key) {
      thumbBtn.dataset.key = key;
      thumbBtn.innerHTML = thumbItem ? thumbHTML(thumbItem, { extra: thumbBadge, eager: true }) : '<span class="thumb is-loading"></span>';
    }
    thumbBtn.disabled = !thumbItem;
  }
  $('#onair').addEventListener('click', e => {
    const playLatest = e.target.closest('[data-play-latest], #onair-thumb');
    if (!playLatest) return;
    if (liveOn()) { $('#live-now').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); return; }
    if (lists.streams.length) openMedia('streams', 0);
    else if (lists.videos.length) openMedia('videos', 0);
  });

  function renderStatus() {
    const on = liveOn();
    const p = on ? PLAT[on] : null;
    const watchUrl = `${YT.url}/streams`;
    $$('.live-cta').forEach(b => {
      b.href = on ? '#live-now' : watchUrl;
      if (on) b.removeAttribute('target'); else b.setAttribute('target', '_blank');
      b.classList.toggle('is-live', !!on);
      $('.live-label', b).innerHTML = on ? `Live ${icon(p.icon)}` : 'Watch';
    });
    renderPlats();
    renderBanner();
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
      ? ['Live on Kick', info.viewers ? `${info.viewers.toLocaleString('en-US')} watching` : '', info.game].filter(Boolean).join('  ·  ')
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
    let res = null;
    try { res = API ? await API.checkLive({ channelId: YT.channelId, slug: KK.slug, seed: FEED.live }) : null; } catch (e) { /* offline */ }
    live.youtube = (res && res.youtube) || { live: false, unknown: true };
    live.kick = (res && res.kick) || { live: false, unknown: true };
    // #live in the URL is a manual preview of the live look; real status is detected on its own
    if (demoLive) {
      const s = lists.streams[0] || {};
      live.youtube = { live: true, id: s.id || null, title: 'Preview of the live look (#live)', thumb: s.id ? `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg` : '' };
      live.kick = { live: false };
    }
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
      const box = $(src.target).closest('.copy-row, .cfg-pre, .steps li') || $(src.target);
      box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
      $('use', btn).setAttribute('href', '#i-check');
      lbl.textContent = 'Copied';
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

  /* ---------- Hero: aim with my crosshair ---------- */
  // The hero's cursor is the real crosshair from the cfg, at the size it has in game.
  (() => {
    const u = SCREEN_H / 480;
    const ext = Math.max(...crosshairRects(X, u).map(([ax, ay, w, h]) => Math.max(Math.abs(ax), Math.abs(ax + w), Math.abs(ay), Math.abs(ay + h))));
    const size = Math.min(64, Math.max(16, Math.ceil(ext + 4) * 2));
    const c = size / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${crosshairMarkup(X, u, c, c)}</svg>`;
    document.documentElement.style.setProperty('--xh-cursor', `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, crosshair`);
  })();

  /* =============================================================
     Gear (soft "coming soon" while empty)
     ============================================================= */
  const soon = (title, text) => `<div class="soon">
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
          <li class="gear panel-card glow">
            <span class="gear-ic">${icon(it.icon)}</span>
            <div><small>${esc(it.label)}</small><b>${esc(it.name)}</b>${it.spec ? `<span class="spec">${esc(it.spec)}</span>` : ''}</div>
          </li>`).join('')}
      </ul>
    </div>`).join('') : soon('Gear & PC specs', 'The full setup list (PC, mouse, keyboard, monitor and stream gear) is on the way.');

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
     Winter mode: falling snow + icy name (off by default)
     ============================================================= */
  const snowCv = $('#snow');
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
  function setSnow(on) {
    snowOn = on;
    snowCv.classList.toggle('on', on);
    cancelAnimationFrame(snowRaf);
    if (on) { sizeSnow(); lastT = 0; snowRaf = requestAnimationFrame(drawSnow); }
    else sctx.clearRect(0, 0, sw0, sh0);
  }
  const winterBtn = $('#winter-toggle');
  const wordmark = $('#wordmark');
  const wordmarkHTML = wordmark.innerHTML;
  let winterOn = false, winterScript = null;
  const loadWinter = () => winterScript || (winterScript = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'js/winter.js';
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  }));
  async function setWinter(on, save) {
    winterOn = on;
    winterBtn.setAttribute('aria-pressed', String(on));
    document.documentElement.classList.toggle('winter', on);
    setSnow(on && !reduceMotion);
    if (save) store.set('mt-winter', on ? '1' : '0');
    if (!on) { wordmark.innerHTML = wordmarkHTML; wordmark.classList.remove('built'); return; }
    try {
      await loadWinter();
      if (!winterOn) return;
      await window.MT_WINTER.build(wordmark, S.name || 'MagicTater');
      if (!winterOn) { wordmark.innerHTML = wordmarkHTML; wordmark.classList.remove('built'); }
    } catch (e) { console.warn('winter mode', e); }
  }
  winterBtn.addEventListener('click', () => {
    setWinter(!winterOn, true);
    toast(winterOn ? 'Winter mode on' : 'Winter mode off');
  });
  window.addEventListener('resize', () => { if (snowOn) sizeSnow(); });
  if (store.get('mt-winter') === '1') setWinter(true, false);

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

  // Sliding highlight under the nav link you point at (falls back to the active section)
  const navBox = $('#nav-links'), navInd = $('.nav-ind', navBox);
  function moveNavInd(a) {
    if (!a) { navInd.style.opacity = '0'; return; }
    navInd.style.opacity = '1';
    navInd.style.width = `${a.offsetWidth}px`;
    navInd.style.transform = `translateX(${a.offsetLeft}px)`;
  }
  const activeNav = () => $('a.active', navBox);
  navBox.addEventListener('pointerover', e => { const a = e.target.closest('a'); if (a) moveNavInd(a); });
  navBox.addEventListener('pointerleave', () => moveNavInd(activeNav()));
  navBox.addEventListener('focusin', e => { const a = e.target.closest('a'); if (a) moveNavInd(a); });
  navBox.addEventListener('focusout', () => moveNavInd(activeNav()));
  window.addEventListener('scroll', () => { if (!navBox.matches(':hover')) requestAnimationFrame(() => moveNavInd(activeNav())); }, { passive: true });

  // Pointer-follow light on config cards
  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest('.glow');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });

  /* ---------- Card reveals: each grid fades its cards in once, the first time it's seen ----------
     Only transform/opacity animate, so nothing moves the layout. Off with reduced motion. */
  const REVEAL = ['#stream-grid', '#video-grid', '#clip-grid', '.cfg-trio', '#binds', '.about'];
  if ('IntersectionObserver' in window && !reduceMotion) {
    document.documentElement.classList.add('rv-on');
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if (!en.isIntersecting) return;
      const el = en.target;
      io.unobserve(el);
      [...el.children].forEach((c, i) => c.style.setProperty('--ri', Math.min(i, 9)));
      el.classList.add('revealing');
      setTimeout(() => { el.classList.add('revealed'); el.classList.remove('revealing'); }, 1200);
    }), { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    REVEAL.forEach(sel => $$(sel).forEach(el => { el.dataset.reveal = ''; io.observe(el); }));
  }

  /* ---------- Back to top (appears after scrolling a screen and a bit) ---------- */
  const fab = $('#fab-top');
  let fabOn = false;
  const syncFab = () => {
    const on = window.scrollY > window.innerHeight * 1.2;
    if (on === fabOn) return;
    fabOn = on;
    fab.classList.toggle('show', on);
    fab.setAttribute('aria-hidden', String(!on));
    fab.tabIndex = on ? 0 : -1;
  };
  window.addEventListener('scroll', () => requestAnimationFrame(syncFab), { passive: true });
  syncFab();

  /* ---------- Footer: copy site link / contact ---------- */
  const SITE_URL = S.site || 'https://magictater.site/';
  const copyBtn = async (btn, text, done) => {
    const ok = await copyText(text);
    toast(ok ? done : `Copy was blocked: ${text}`);
    if (!ok) return;
    btn.classList.add('ok');
    setTimeout(() => btn.classList.remove('ok'), 1600);
  };
  $('#copy-site').addEventListener('click', e => copyBtn(e.currentTarget, SITE_URL, 'Site link copied'));
  if (S.contact) {
    const cc = $('#copy-contact');
    cc.hidden = false;
    cc.title = S.contact;
    cc.addEventListener('click', () => copyBtn(cc, S.contact, 'Contact copied'));
  }

  /* ---------- Start ---------- */
  rebuildLists();
  if (lists.streams.length) pending.streams = false;
  if (lists.videos.length) pending.videos = false;
  if (lists.clips.length) pending.clips = false;
  renderGrid('streams');
  renderGrid('videos');
  renderClips();
  renderStatus();
  requestAnimationFrame(() => document.documentElement.classList.add('ready'));
  loadKickVods();
  refreshFeed();
  setInterval(() => { if (!document.hidden) refreshFeed(); }, 15 * 60e3);
  refreshLive();
  let lastCheck = Date.now();
  setInterval(() => { if (!document.hidden) { lastCheck = Date.now(); refreshLive(); } }, 90000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastCheck > 60000) { lastCheck = Date.now(); refreshLive(); }
  });

  $('#year').textContent = String(new Date().getFullYear());
})();
