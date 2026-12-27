#!/usr/bin/env python3
"""
Refresh data/feed.js with MagicTater's newest streams and videos.

    python tools/update-feed.py

No packages to install (standard library only). start-local.bat runs it
before the local server starts, and .github/workflows/update-feed.yml runs it
on a schedule (every 30 min) on GitHub.

Sources
  YouTube  public RSS of the channel's auto playlists
           UULV... = live streams, UULF... = long videos, UUSH... = Shorts
           (newest first). When YouTube's RSS answers with an error, the
           same feed is read through rss2json.com instead.
           Durations come from each video's watch page.
  Kick     public channel API (past broadcasts), when Kick lets us in.
  Live     whether a stream is on right now (YouTube /live page, Kick API),
           written as "live" for the page to fall back on.

Nothing is ever lost on a bad run: a list that can't be fetched keeps its
previous contents, and views/durations YouTube didn't return this time are
carried over from the last data/feed.js.

Browsers can't read the YouTube RSS directly (no CORS), which is why this
runs here and writes a plain .js file the page loads.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

CHANNEL_ID = "UCYYltfcKlb3UlHMTy_CmNog"   # youtube.com/@magictateryt
KICK_SLUG = "magictater4k"
LIMIT = 6                                 # cards per row-set on the site
CLIP_LIMIT = 12                           # Shorts in the Highlights gallery
PROXY = "https://api.rss2json.com/v1/api.json?rss_url="
OUT = Path(__file__).resolve().parent.parent / "data" / "feed.js"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
NS = {
    "a": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


def get(url, accept="*/*"):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": accept,
        "Accept-Language": "en-US,en;q=0.8",
        "Cookie": "CONSENT=YES+1; SOCS=CAI",
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf-8", "replace")


def yt_item(vid, title, published, views=None):
    return {
        "platform": "youtube",
        "id": vid,
        "title": title.strip(),
        "published": published,
        "views": views,
        "duration": None,
        "url": f"https://www.youtube.com/watch?v={vid}",
        "thumb": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
    }


def yt_playlist(prefix, limit=LIMIT):
    """Entries of one of the channel's auto playlists, newest first."""
    feed_url = f"https://www.youtube.com/feeds/videos.xml?playlist_id={prefix}{CHANNEL_ID[2:]}"
    try:
        root = ET.fromstring(get(feed_url))
        items = []
        for e in root.findall("a:entry", NS)[:limit]:
            stats = e.find("media:group/media:community/media:statistics", NS)
            items.append(yt_item(
                e.findtext("yt:videoId", "", NS),
                e.findtext("a:title", "", NS),
                e.findtext("a:published", "", NS),
                int(stats.get("views", 0)) if stats is not None else None,
            ))
        return items
    except Exception as exc:
        print(f"  youtube rss {prefix}: {exc.__class__.__name__}, trying rss2json")
    data = json.loads(get(PROXY + urllib.parse.quote(feed_url, safe=""), "application/json"))
    if data.get("status") != "ok":
        raise RuntimeError(data.get("message") or "rss2json not ok")
    items = []
    for it in data.get("items", [])[:limit]:
        vid = str(it.get("guid", "")).replace("yt:video:", "")
        if not vid:
            continue
        pub = str(it.get("pubDate", ""))
        items.append(yt_item(vid, str(it.get("title", "")), pub.replace(" ", "T") + "+00:00" if pub else ""))
    return items


def yt_duration(video_id):
    try:
        html = get(f"https://www.youtube.com/watch?v={video_id}", "text/html")
    except Exception:
        return None
    m = re.search(r'"lengthSeconds":"(\d+)"', html)
    secs = int(m.group(1)) if m else 0
    return secs or None   # 0 = still live / premiere


def kick_vods():
    try:
        data = json.loads(get(f"https://kick.com/api/v2/channels/{KICK_SLUG}/videos", "application/json"))
    except Exception as exc:
        print(f"  kick: skipped ({exc.__class__.__name__})")
        return []
    items = []
    for v in (data if isinstance(data, list) else [])[:LIMIT]:
        video = v.get("video") or {}
        uuid = video.get("uuid") or v.get("uuid")
        thumb = v.get("thumbnail")
        if isinstance(thumb, dict):
            thumb = thumb.get("src") or thumb.get("url")
        items.append({
            "platform": "kick",
            "id": uuid,
            "title": (v.get("session_title") or "Kick stream").strip(),
            "published": v.get("start_time") or v.get("created_at"),
            "views": video.get("views") or v.get("viewer_count"),
            "duration": round((v.get("duration") or 0) / 1000) or None,  # Kick gives ms
            "url": f"https://kick.com/{KICK_SLUG}/videos/{uuid}" if uuid else f"https://kick.com/{KICK_SLUG}",
            "thumb": thumb,
        })
    return items


def viewers_from(text):
    m = re.search(r"([\d.,]+)\s*([KM]?)\s+watching", text or "", re.I)
    if not m:
        return None
    n = float(m.group(1).replace(",", ""))
    return round(n * {"K": 1e3, "M": 1e6}.get(m.group(2).upper(), 1)) or None


def yt_live_browse():
    """The channel's "Live" tab via YouTube's web API (youtubei). Works from servers such as
    GitHub's runners, where the /live page comes back without video data."""
    body = json.dumps({
        "context": {"client": {"clientName": "WEB", "clientVersion": "2.20241201.00.00", "hl": "en", "gl": "US"}},
        "browseId": CHANNEL_ID,
        "params": "EgdzdHJlYW1z8gYECgJ6AA==",
    }).encode()
    req = urllib.request.Request("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", data=body, headers={
        "User-Agent": UA, "Content-Type": "application/json", "Accept-Language": "en-US,en;q=0.9", "Origin": "https://www.youtube.com",
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        text = r.read().decode("utf-8", "replace")
    items = text.split('"lockupViewModel":{')[1:8]
    if not items:
        if '"tabRenderer"' not in text:
            raise RuntimeError("browse unreadable")
        return {"live": False}
    for it in items:
        if '"badgeStyle":"THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE"' not in it:
            continue
        vid = re.search(r'"contentId":"([\w-]{11})"', it)
        if not vid:
            continue
        title = re.search(r'"title":\{"content":"((?:[^"\\]|\\.)*)"', it)
        watching = re.search(r'"content":"([^"]*watching[^"]*)"', it)
        try:
            title = json.loads(f'"{title.group(1)}"') if title else "Live on YouTube"
        except ValueError:
            title = title.group(1)
        return {"live": True, "id": vid.group(1), "title": title, "viewers": viewers_from(watching.group(1) if watching else "")}
    return {"live": False}


def yt_live():
    """Is a stream on now? The Live tab first, then the /live page."""
    try:
        return yt_live_browse()
    except Exception:
        return yt_live_page()


def yt_live_page():
    """What youtube.com/channel/<id>/live shows: the stream that is on now, if any."""
    html = get(f"https://www.youtube.com/channel/{CHANNEL_ID}/live", "text/html")
    m = re.search(r'"videoDetails":\{"videoId":"([\w-]{11})","title":"((?:[^"\\]|\\.)*)"', html)
    if not m:
        raise RuntimeError("page has no video data")
    details = html[m.start():m.start() + 6000]
    if '"isLive":true' not in details or '"isUpcoming":true' in details:
        return {"live": False}   # an upcoming stream, or an old one
    try:
        title = json.loads(f'"{m.group(2)}"')
    except ValueError:
        title = m.group(2)
    views = re.search(r'"originalViewCount":"(\d+)"', html)
    return {"live": True, "id": m.group(1), "title": title, "viewers": int(views.group(1)) if views else None}


def kick_live():
    data = json.loads(get(f"https://kick.com/api/v2/channels/{KICK_SLUG}", "application/json"))
    ls = (data or {}).get("livestream")
    if not ls or ls.get("is_live") is False:
        return {"live": False}
    cats = ls.get("categories") or []
    thumb = ls.get("thumbnail")
    if isinstance(thumb, dict):
        thumb = thumb.get("src") or thumb.get("url")
    return {
        "live": True,
        "title": (ls.get("session_title") or "Live on Kick").strip(),
        "viewers": ls.get("viewer_count") or 0,
        "game": (cats[0].get("name") or "") if cats else "",
        "thumb": thumb if isinstance(thumb, str) else "",
    }


def check_live():
    """Live status at the time of this run. The page checks again on its own (api/live.js
    and Kick's API); this is the fallback for when that isn't available."""
    out = {"checkedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    for key, fn in (("youtube", yt_live), ("kick", kick_live)):
        try:
            out[key] = fn()
        except Exception as exc:
            out[key] = {"error": exc.__class__.__name__}
            print(f"  live {key}: unknown ({exc.__class__.__name__})")
            continue
        print(f"  live {key}: {'LIVE ' + out[key].get('title', '') if out[key]['live'] else 'offline'}")
    return out


def load_previous():
    """The current data/feed.js as a dict (empty lists when there is none)."""
    try:
        text = OUT.read_text(encoding="utf-8")
        return json.loads(text[text.index("{"):text.rindex("}") + 1])
    except Exception:
        return {}


def carry_over(fresh, old):
    """Keep views/durations from the last run when this run didn't get them."""
    known = {x.get("id"): x for x in old}
    for item in fresh:
        prev = known.get(item["id"]) or {}
        for key in ("views", "duration"):
            if item.get(key) is None and prev.get(key) is not None:
                item[key] = prev[key]
    return fresh


def main():
    # Titles can hold emoji / Cyrillic; don't let a Windows console code page crash the run
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace")
        except (AttributeError, ValueError):
            pass
    prev = load_previous()
    feed = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "streams": [], "videos": [], "clips": []}
    got_any = False
    for key, prefix, limit in (("streams", "UULV", LIMIT), ("videos", "UULF", LIMIT), ("clips", "UUSH", CLIP_LIMIT)):
        old = [x for x in prev.get(key, []) if x.get("platform") != "kick"]
        try:
            fresh = yt_playlist(prefix, limit)
        except Exception as exc:
            fresh = []
            print(f"  youtube {key}: failed ({exc})")
        if fresh:
            got_any = True
            feed[key] = carry_over(fresh, old)
            print(f"  youtube {key}: {len(fresh)}")
        else:
            feed[key] = old
            print(f"  youtube {key}: nothing new, keeping {len(old)} from the last run")

    for item in feed["streams"] + feed["videos"] + feed["clips"]:
        if not item.get("duration"):
            item["duration"] = yt_duration(item["id"])

    vods = kick_vods()
    if vods:
        got_any = True
        print(f"  kick vods: {len(vods)}")
        feed["streams"] = sorted(feed["streams"] + vods, key=lambda x: x["published"] or "", reverse=True)[:LIMIT]

    if not got_any:
        print("Nothing fetched (offline?). Keeping the old data/feed.js.")
        return 1
    feed["live"] = check_live()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps(feed, ensure_ascii=False, indent=2)
    OUT.write_text(
        "/* Generated by tools/update-feed.py. Don't edit by hand: run the script again. */\n"
        f"window.FEED = {body};\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT.relative_to(OUT.parent.parent)} ({feed['updated']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
