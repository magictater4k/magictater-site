/* =============================================================
   GET /api/live: is MagicTater live right now? (Vercel function)
   -------------------------------------------------------------
   Browsers can't ask YouTube directly (no CORS), so this runs on
   Vercel and answers the page with one small JSON object:
     { checkedAt, youtube: {live, id?, title?, viewers?}, kick: {...} }
   A platform that couldn't be checked comes back as { error }.
   Vercel's CDN caches the answer for 60 s, so YouTube and Kick see
   at most one request a minute however many people are on the site.
   ============================================================= */
const YT_CHANNEL = 'UCYYltfcKlb3UlHMTy_CmNog';
const KICK_SLUG = 'magictater4k';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function get(url, headers = {}, ms = 7000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...headers }, signal: ctl.signal, redirect: 'follow' });
  } finally { clearTimeout(timer); }
}

const jsonString = raw => { try { return JSON.parse(`"${raw}"`); } catch (e) { return raw; } };

const viewersFrom = txt => {
  const m = String(txt || '').match(/([\d.,]+)\s*([KM]?)\s+watching/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return Math.round(n * (m[2].toUpperCase() === 'M' ? 1e6 : m[2].toUpperCase() === 'K' ? 1e3 : 1)) || null;
};

/* 1st choice: the channel's "Live" tab through YouTube's own web API (youtubei). It answers
   servers normally, while the /live page comes back empty to datacenter IPs like Vercel's.
   A stream that is on now carries the LIVE thumbnail badge. */
async function youtubeBrowse(channelId) {
  const r = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json', 'Accept-Language': 'en-US,en;q=0.9', Origin: 'https://www.youtube.com' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'en', gl: 'US' } },
      browseId: channelId,
      params: 'EgdzdHJlYW1z8gYECgJ6AA==', // the "Live" tab
    }),
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok) throw new Error(`YouTube browse ${r.status}`);
  const t = await r.text();
  const items = t.split('"lockupViewModel":{').slice(1, 8);
  if (!items.length) {
    if (!/"tabRenderer"/.test(t)) throw new Error('YouTube browse unreadable');
    return { live: false }; // no streams on the tab at all
  }
  for (const it of items) {
    if (!/"badgeStyle":"THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE"/.test(it)) continue;
    const id = (it.match(/"contentId":"([\w-]{11})"/) || [])[1];
    if (!id) continue;
    const title = (it.match(/"title":\{"content":"((?:[^"\\]|\\.)*)"/) || [])[1];
    const watching = (it.match(/"content":"([^"]*watching[^"]*)"/) || [])[1];
    return { live: true, id, title: title ? jsonString(title) : 'Live on YouTube', viewers: viewersFrom(watching) };
  }
  return { live: false };
}

/* 2nd choice: youtube.com/channel/<id>/live, which shows the stream that is on now
   (complete for home connections, often stripped for servers). */
async function youtubePage(channelId) {
  const r = await get(`https://www.youtube.com/channel/${channelId}/live`, { Cookie: 'CONSENT=YES+1; SOCS=CAI' });
  if (!r.ok) throw new Error(`YouTube ${r.status}`);
  const html = await r.text();
  const vd = html.match(/"videoDetails":\{"videoId":"([\w-]{11})","title":"((?:[^"\\]|\\.)*)"/);
  if (!vd) throw new Error('YouTube page has no video data');
  const details = html.slice(vd.index, vd.index + 6000);
  if (!/"isLive":true/.test(details) || /"isUpcoming":true/.test(details)) return { live: false };
  const viewers = Number((html.match(/"originalViewCount":"(\d+)"/) || [])[1]) || null;
  return { live: true, id: vd[1], title: jsonString(vd[2]), viewers };
}

async function youtube(channelId = YT_CHANNEL) {
  try { return await youtubeBrowse(channelId); } catch (e) {
    try { return await youtubePage(channelId); } catch (e2) { throw new Error(`${e.message}; ${e2.message}`); }
  }
}

async function kick() {
  const r = await get(`https://kick.com/api/v2/channels/${KICK_SLUG}`, { Accept: 'application/json' });
  if (!r.ok) throw new Error(`Kick ${r.status}`);
  const j = await r.json();
  const ls = j && j.livestream;
  if (!ls || ls.is_live === false) return { live: false };
  let thumb = ls.thumbnail;
  if (thumb && typeof thumb === 'object') thumb = thumb.src || thumb.url;
  return {
    live: true,
    title: String(ls.session_title || 'Live on Kick'),
    viewers: Number(ls.viewer_count) || 0,
    game: ls.categories && ls.categories[0] ? String(ls.categories[0].name || '') : '',
    thumb: typeof thumb === 'string' ? thumb : '',
  };
}

module.exports = async (req, res) => {
  // temporary: ?probe=<channel id> checks another channel, to test against one that is live
  const probe = ((req.url || '').match(/[?&]probe=(UC[\w-]{22})\b/) || [])[1];
  const [yt, kk] = await Promise.allSettled([youtube(probe || YT_CHANNEL), kick()]);
  const out = {
    checkedAt: new Date().toISOString(),
    youtube: yt.status === 'fulfilled' ? yt.value : { error: String(yt.reason && yt.reason.message || yt.reason) },
    kick: kk.status === 'fulfilled' ? kk.value : { error: String(kk.reason && kk.reason.message || kk.reason) },
  };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', probe ? 'no-store' : 'public, max-age=0, s-maxage=60, stale-while-revalidate=60');
  res.statusCode = 200;
  res.end(JSON.stringify(out));
};
