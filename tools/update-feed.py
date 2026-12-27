#!/usr/bin/env python3
"""
Refresh data/feed.js with MagicTater's newest streams and videos.

    python tools/update-feed.py

No packages to install (standard library only). start-local.bat runs it
before the local server starts, and .github/workflows/update-feed.yml runs it
on a schedule when the site is hosted on GitHub Pages.

Sources
  YouTube  public RSS of the channel's auto playlists
           UULV... = live streams, UULF... = long videos, UUSH... = Shorts
           (newest first). When YouTube's RSS answers with an error, the
           same feed is read through rss2json.com instead.
           Durations come from each video's watch page.
  Kick     public channel API (past broadcasts), when Kick lets us in.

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
