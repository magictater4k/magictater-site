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
   Live checks return { live: false } or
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

  /* oEmbed resolves /channel/<id>/live only while a stream is on; it answers 404 otherwise. */
  async function checkYouTube(channelId) {
    const liveUrl = `https://www.youtube.com/channel/${channelId}/live`;
    const r = await fetchWithTimeout(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(liveUrl)}`);
    if ([400, 401, 403, 404].includes(r.status)) return { live: false };
    if (!r.ok) throw new Error(`YouTube ${r.status}`);
    const j = await r.json();
    const m = String(j.html || '').match(/embed\/([\w-]{11})/);
    return m
      ? { live: true, id: m[1], title: String(j.title || 'Live on YouTube'), thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault_live.jpg` }
      : { live: false };
  }

  window.MT_API = { fetchWithTimeout, youtubeList, kickVods, checkKick, checkYouTube, store };
})();
