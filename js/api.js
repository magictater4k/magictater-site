/* =============================================================
   MagicTater: data adapters (YouTube + Kick)
   -------------------------------------------------------------
   Everything the page knows about streams comes through here, so
   swapping in another source (YouTube Data API with a key, your
   own backend, Kick's official API) means changing this file only.

   Every list item has the same shape, whatever the source:
     {
       platform: "youtube" | "kick",
       id:        video id (YouTube) or VOD uuid (Kick),
       title:     string,
       published: ISO date string,
       views:     number | null,
       duration:  seconds (number) | null,
       url:       link that opens it on the platform,
       thumb:     image URL (YouTube thumbnails are upgraded to
                  higher resolutions automatically by main.js)
     }
   Live checks (checkLive) return, per platform, { live: false } or
     { live: true, title, id?, viewers?, game?, thumb? }
   ============================================================= */
(() => {
  'use strict';

  const FEED_PROXY = 'https://api.rss2json.com/v1/api.json?rss_url=';
  const CACHE_MS = 10 * 60e3;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };

  async function fetchWithTimeout(url, ms = 8000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, { signal: ctl.signal, credentials: 'omit' }); }
    finally { clearTimeout(timer); }
  }

  /* YouTube auto playlists: UULV = live streams, UULF = long videos, UUSH = Shorts.
     YouTube's RSS has no CORS headers, so browsers read it through rss2json.com.
     It has no views or durations: main.js keeps those from data/feed.js. */
  async function youtubeList(channelId, prefix, limit = 6) {
    const key = `mt-feed-${prefix}`;
    try {
      const c = JSON.parse(store.get(key) || 'null');
      if (c && Date.now() - c.t < CACHE_MS && Array.isArray(c.items)) return c.items.slice(0, limit);
    } catch (e) { /* bad cache */ }
    const rss = `https://www.youtube.com/feeds/videos.xml?playlist_id=${prefix}${channelId.slice(2)}`;
    const r = await fetchWithTimeout(FEED_PROXY + encodeURIComponent(rss));
    if (!r.ok) throw new Error(`feed ${r.status}`);
    const j = await r.json();
    if (j.status !== 'ok' || !Array.isArray(j.items)) throw new Error('feed not ok');
    const items = j.items.map(it => {
      const id = String(it.guid || '').replace('yt:video:', '') || ((String(it.link || '').match(/v=([\w-]{11})/) || [])[1]);
      return id && {
        platform: 'youtube', id, title: String(it.title || ''),
        published: it.pubDate ? `${String(it.pubDate).replace(' ', 'T')}Z` : '',
        views: null, duration: null,
        url: `https://www.youtube.com/watch?v=${id}`,
        thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
    }).filter(Boolean);
    store.set(key, JSON.stringify({ t: Date.now(), items }));
    return items.slice(0, limit);
  }

  /* Kick past broadcasts (Kick's public API allows browser requests). */
  async function kickVods(slug, limit = 6) {
    const r = await fetchWithTimeout(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/videos`);
    if (!r.ok) return [];
    const data = await r.json();
    if (!Array.isArray(data)) return [];
    return data.slice(0, limit).map(v => {
      const video = v.video || {};
      const uuid = video.uuid || v.uuid;
      let thumb = v.thumbnail;
      if (thumb && typeof thumb === 'object') thumb = thumb.src || thumb.url;
      return {
        platform: 'kick', id: uuid,
        title: String(v.session_title || 'Kick stream'),
        published: v.start_time || v.created_at,
        views: video.views ?? v.viewer_count ?? null,
        duration: Math.round((Number(v.duration) || 0) / 1000) || null, // Kick gives ms
        url: uuid ? `https://kick.com/${slug}/videos/${uuid}` : `https://kick.com/${slug}`,
        thumb: typeof thumb === 'string' ? thumb : '',
      };
    }).filter(v => v.id);
  }

  async function checkKick(slug) {
    const r = await fetchWithTimeout(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`);
    if (!r.ok) throw new Error(`Kick ${r.status}`);
    const j = await r.json();
    const ls = j && j.livestream;
    if (!ls) return { live: false };
    const cat = ls.categories && ls.categories[0] ? String(ls.categories[0].name || '') : '';
    let thumb = ls.thumbnail;
    if (thumb && typeof thumb === 'object') thumb = thumb.src || thumb.url;
    return {
      live: true, title: String(ls.session_title || 'Live on Kick'),
      viewers: Number(ls.viewer_count) || 0, game: cat,
      thumb: typeof thumb === 'string' ? thumb : '',
    };
  }

  /* Live status for both platforms, best source first:
       1. /api/live: the Vercel function in api/live.js. It reads YouTube's /live page on the
          server (browsers can't) and is cached 60 s by Vercel, so it is quick and cheap.
       2. Kick's public API, straight from the browser (Kick allows that; it blocks servers).
       3. The status data/feed.js was built with (GitHub Action every 30 min, or start-local.bat),
          only if it is less than 35 minutes old. Used when the page isn't on Vercel.
     Returns { youtube, kick }; each is { live: false } or { live: true, title, ... },
     plus `source` ("server" | "kick" | "feed") and `unknown: true` when nothing answered. */
  const SEED_MAX_AGE = 35 * 60e3;
  async function checkLive({ channelId, slug, seed } = {}) {
    let server = null;
    if (/^https?:$/.test(location.protocol)) {
      try {
        const r = await fetchWithTimeout('/api/live', 6000);
        if (r.ok && /json/.test(r.headers.get('content-type') || '')) server = await r.json();
      } catch (e) { /* not on Vercel, or the function is down */ }
    }
    const fromServer = k => (server && server[k] && typeof server[k].live === 'boolean' ? { ...server[k], source: 'server' } : null);
    const fresh = seed && seed.checkedAt && Date.now() - new Date(seed.checkedAt) < SEED_MAX_AGE ? seed : null;
    const fromSeed = k => (fresh && fresh[k] && typeof fresh[k].live === 'boolean' ? { ...fresh[k], source: 'feed' } : null);

    let youtube = fromServer('youtube') || fromSeed('youtube');
    let kick = fromServer('kick');
    if (!kick && slug) {
      try { kick = { ...(await checkKick(slug)), source: 'kick' }; } catch (e) { kick = fromSeed('kick'); }
    }
    if (youtube && youtube.live && youtube.id && !youtube.thumb) youtube.thumb = `https://i.ytimg.com/vi/${youtube.id}/hqdefault_live.jpg`;
    return {
      youtube: youtube || { live: false, unknown: true },
      kick: kick || { live: false, unknown: true },
    };
  }

  window.MT_API = { fetchWithTimeout, youtubeList, kickVods, checkKick, checkLive, store };
})();
