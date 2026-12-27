# MagicTater: streamer site

Dark, dependency-free esports-style site for MagicTater (CS2 & variety, YouTube + Kick).
Plain HTML + CSS + JavaScript: no build step, no framework, no npm install.

## Run it

**Double-click `start-local.bat`.** It refreshes the list of latest streams and
videos, starts a small local web server and opens the site (needs Python).

Double-clicking `index.html` also opens it, but YouTube refuses to play embedded
videos on a page opened from a file (Error 153), so use the .bat file locally,
or host the site (see Deploy).

## Folder structure

```
magictater site/
├── index.html            Page markup + inline SVG icons
├── api/live.js           Vercel function: is a stream on right now? (GET /api/live)
├── start-local.bat       Updates the feed, then opens http://localhost:8000
├── css/style.css         All styles (palette + fonts are CSS variables at the top)
├── js/
│   ├── data.js           ← CONTENT LIVES HERE (links, games, cfg, gear, clips, about)
│   ├── maps.js           Drawn map scenes for the crosshair preview
│   ├── api.js            YouTube / Kick fetchers (swap in a real API here)
│   ├── winter.js         Optional winter mode: icy name (loaded only when switched on)
│   └── main.js           Live banner, cards, highlights, cfg parser, tabs, lightbox
├── data/feed.js          Latest streams, videos + Shorts (generated, don't edit by hand)
├── tools/update-feed.py  Rebuilds data/feed.js from YouTube (and Kick)
├── .github/workflows/    Optional: refreshes data/feed.js every 30 min on GitHub
├── assets/
│   ├── logo.png          Logo (transparent)
│   ├── logo-tile.png     Logo on a dark square (avatars, social profiles)
│   ├── favicon.png       Browser-tab icon
│   ├── apple-touch-icon.png
│   └── maps/             Real CS2 screenshots for the crosshair preview (add your own)
└── README.md
```

## Latest streams & videos

The card rows update by themselves:

- **In the browser:** every visit (and every 15 minutes while open) the page reads the
  channel's public YouTube feeds through rss2json.com (YouTube's feed can't be read by
  browsers directly), so a new stream or video appears on its own, usually within the hour.
  Kick past broadcasts are read from Kick's public API the same way.
- **Views and durations** come from `data/feed.js`, written by `tools/update-feed.py`.
  A brand-new item shows without them until that file is refreshed, which happens
  each time `start-local.bat` runs, and every 30 minutes on GitHub thanks to the
  included workflow. If rss2json is down, the cards from `data/feed.js` are shown.

**Live:** every 90 seconds the page checks whether MagicTater is live, on its own (no
`#live` needed). While a stream is on, the status card in the hero shows a pulsing Live
badge, the stream title, viewers and a Watch live button; a "Live now" player appears under
the hero and the nav button turns into Live. When it ends, everything switches back.

Where the status comes from, best first:
1. `api/live.js`, a Vercel function: it reads the channel's Live tab from YouTube on the
   server (browsers can't) and is cached for 60 s, so YouTube sees at most one request a
   minute.
2. Kick's public API, read straight from the browser.
3. The `live` status in `data/feed.js` (written by `tools/update-feed.py`), if it is less
   than 35 minutes old, e.g. when the site runs locally with `start-local.bat`.

Add `#live` to the URL only to preview the live look while offline.

All network calls live in `js/api.js` (`MT_API`). Every function returns the same item
shape `{ platform, id, title, published, views, duration, url, thumb }`, so moving to the
official YouTube Data API or Kick API later only means changing that file.

## Highlights

The Highlights gallery is filled from the channel's YouTube Shorts automatically. Filter
pills (Clutches, Multi-kills, Funny, Moments) are worked out from each title, and a pill only
shows when it has clips. Visitors can search, sort (newest, oldest, shortest, longest), copy
a clip's link, and play clips in the lightbox (Esc closes, ← → switch clips). See `clips`
in `js/data.js` to pin your own clips or set tags by hand.

## Footer feedback

"Copy site link" is always there. Put a public email or Discord name in `contact` in
`js/data.js` and a "Copy contact" button appears next to it.

## Winter mode

The snowflake button in the bottom-right corner turns on winter mode: snowfall and the
icy name with the Santa hat. It's off by default and the choice is remembered per visitor.

## CS2 config

Everything in the config tab is generated from the `cs2.cfg` text in `js/data.js`:
crosshair preview, console commands, sensitivity (DPI 800 → eDPI), viewmodel, HUD,
binds and the downloadable `magictater.cfg`. Lines such as `password`, `name`,
`con_enable` and `cl_clanid` are stripped automatically, but keep private things out
of that file anyway.

- `crosshairCode`: paste your share code (CS2 › Settings › Crosshair › Share) to show
  a "Crosshair Code" row with a Copy button.
- `dpi`, `screenHeight` / `resolutionLabel`, `bindLabels`: see the comments in data.js.

### Map backgrounds

`assets/maps/` holds the Mirage, Dust2 and Ancient screenshots used by the crosshair
preview (the map list is `cs2.maps` in data.js). To add or replace one, in CS2 (practice
server is fine) stand at a typical spot and run:

```
cl_drawhud 0; r_drawviewmodel 0; crosshair 0
```

Press F12 (Steam screenshot), then save the image (16:9, 1920×1080 JPG is sharpest) as
`assets/maps/<map>.jpg` and list it in `cs2.maps`. Turn things back on with
`cl_drawhud 1; r_drawviewmodel 1; crosshair 1`.

## Coming soon sections

`gear` in `js/data.js` is empty, so Gear & PC shows a "Coming soon" card. Fill it in
(examples are in the comments) and the real content appears instead.

## Deploy

Any static host works. Upload the whole folder:
- **Vercel + GitHub** (current setup for magictater.site): every push to `main` deploys.
  The included workflow refreshes `data/feed.js` every 30 minutes, so run
  `git pull --rebase` before you push.
- **GitHub Pages**: push to a repo, Settings › Pages › deploy from branch, and allow
  Actions to write (Settings › Actions › Workflow permissions).
- **Netlify**: drag the folder onto app.netlify.com/drop
