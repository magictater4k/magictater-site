/* =============================================================
   GET /api/live: is MagicTater live right now? (Vercel function)
   -------------------------------------------------------------
   Browsers can't read YouTube's /live page (no CORS), so this runs
   on Vercel and answers the page with one small JSON object:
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

/* youtube.com/channel/<id>/live shows the stream that is on now. When nothing is
   live it shows the channel page (or an upcoming stream, which isn't live yet). */
async function youtube() {
  const r = await get(`https://www.youtube.com/channel/${YT_CHANNEL}/live`, { Cookie: 'CONSENT=YES+1; SOCS=CAI' });
  if (!r.ok) throw new Error(`YouTube ${r.status}`);
  const html = await r.text();
  const vd = html.match(/"videoDetails":\{"videoId":"([\w-]{11})","title":"((?:[^"\\]|\\.)*)"/);
  if (!vd) {
    if (!/ytInitialData|canonical/.test(html)) throw new Error('YouTube page not readable');
    return { live: false };
  }
  // "isLive":true sits in videoDetails only while the broadcast is on
  const details = html.slice(vd.index, vd.index + 6000);
  if (!/"isLive":true/.test(details) || /"isUpcoming":true/.test(details)) return { live: false };
  const viewers = Number((html.match(/"originalViewCount":"(\d+)"/) || [])[1]) || null;
  return { live: true, id: vd[1], title: jsonString(vd[2]), viewers };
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
  if (/[?&]debug=1/.test(req.url || '')) {   // temporary: what does YouTube send this server?
    const r = await get(`https://www.youtube.com/channel/${YT_CHANNEL}/live`, { Cookie: 'CONSENT=YES+1; SOCS=CAI' });
    const h = await r.text();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(JSON.stringify({ status: r.status, url: r.url, len: h.length, vd: (h.match(/"videoDetails":\{"videoId":"[^"]*","title":"[^"]{0,40}/) || [''])[0], canonical: (h.match(/<link rel="canonical" href="[^"]*"/) || [''])[0], isLive: (h.match(/"isLive":true/g) || []).length, title: (h.match(/<title>[^<]*/) || [''])[0], consent: /consent\.youtube|before you continue/i.test(h), bot: /confirm you.re not a bot|unusual traffic/i.test(h), region: process.env.VERCEL_REGION || '' }));
  }
  const [yt, kk] = await Promise.allSettled([youtube(), kick()]);
  const out = {
    checkedAt: new Date().toISOString(),
    youtube: yt.status === 'fulfilled' ? yt.value : { error: String(yt.reason && yt.reason.message || yt.reason) },
    kick: kk.status === 'fulfilled' ? kk.value : { error: String(kk.reason && kk.reason.message || kk.reason) },
  };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=60');
  res.statusCode = 200;
  res.end(JSON.stringify(out));
};
