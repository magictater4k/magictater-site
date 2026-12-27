/* =============================================================
   MagicTater: site content
   -------------------------------------------------------------
   Edit this file to update the whole site. No build step needed.
   ============================================================= */
window.SITE = {
  name: "MagicTater",

  /* ---------- Platforms (only these two are shown) ----------
     Live status is checked automatically every 2 minutes:
     Kick through its public API, YouTube through its /live page.
     Open the site with #live at the end of the URL to preview the live look. */
  platforms: {
    primary: "youtube",
    youtube: {
      label: "YouTube",
      handle: "@magictateryt",
      url: "https://www.youtube.com/@magictateryt",
      channelId: "UCYYltfcKlb3UlHMTy_CmNog",
      note: "Main stream + all VODs",
      color: "#ff3d3d",
    },
    kick: {
      label: "Kick",
      handle: "magictater4k",
      url: "https://kick.com/magictater4k",
      slug: "magictater4k",
      note: "Live here too",
      color: "#53fc18",
    },
  },

  onYouTubeSince: 2021,

  games: [
    { name: "Counter-Strike 2",       note: "Main game",                 share: 70 },
    { name: "Apex Legends",           note: "Second main",               share: 20 },
    { name: "Minecraft & other games", note: "Whatever the night calls for", share: 10 },
  ],

  /* ---------- CS2 config ----------
     The whole CS2 tab (crosshair, sens, viewmodel, HUD, binds, download)
     is read from the cfg text below. Paste an updated cfg here and the
     site follows. Lines like password / name / IPs are stripped
     automatically, but keep them out of here anyway. */
  cs2: {
    cfgName: "magictater.cfg",
    crosshairCode: "",          // optional: paste your CSGO-xxxxx share code (CS2 > Settings > Crosshair > Share) to show it with a Copy button
    dpi: 800,                   // mouse DPI (eDPI = DPI × sensitivity)
    screenHeight: 960,          // your in-game vertical resolution: sets the crosshair's pixel size in the preview
    resolutionLabel: "1280 × 960",

    /* Crosshair preview backgrounds. Save a real in-game screenshot at the
       given path (16:9, 1920×1080 JPG works best) and it replaces the drawn
       scene automatically. In CS2: cl_drawhud 0; r_drawviewmodel 0; crosshair 0
       then F12 (Steam screenshot). The first map is the one shown first. */
    maps: [
      { id: "mirage",  name: "Mirage",  image: "assets/maps/mirage.jpg?v=2" },
      { id: "dust2",   name: "Dust2",   image: "assets/maps/dust2.jpg" },
      { id: "ancient", name: "Ancient", image: "assets/maps/ancient.jpg?v=2" },
      // more maps: add { id: "inferno", name: "Inferno", image: "assets/maps/inferno.jpg" }
    ],

    /* Friendly names for the binds card. Keys not listed show the raw command;
       keys in hideBinds are left off the card (they're still in the cfg). */
    bindLabels: {
      n: "Quick bomb drop",
      alt: "Switch hands",
      uparrow: "Buy all grenades",
      rightarrow: "Buy AK-47 / M4A1-S",
      downarrow: "Buy kevlar + helmet",
      leftarrow: "Buy Desert Eagle",
      z: "Flashbang",
      x: "HE grenade",
      c: "Smoke",
      v: "Molotov / incendiary",
      mouse3: "Ping",
      mwheelup: "Jump",
      mwheeldown: "Jump",
      q: "Cycle radar zoom",
      j: "Clear smokes (practice)",
      p: "Noclip (practice)",
    },
    hideBinds: ["mouse1", "mouse2", "mouse_x", "mouse_y"],

    cfg: `// MagicTater's config
// amjilt

// ── Mouse ────────────────────────────────────────────────────────────────────
sensitivity "1.3"
zoom_sensitivity_ratio "0.818933027098955175"

// ── Quick Bomb Drop Bind ─────────────────────────────────────────────────────
alias "+dpb" "slot3; slot5"
alias "-dpb" "slot3; slot5; drop"
bind "n" "+dpb"

// ── Switch Hands ─────────────────────────────────────────────────────────────
bind "alt" "switchhands"

// ── Binds: Arrow Keys (Buy) ──────────────────────────────────────────────────
bind "uparrow" "buy molotov;buy incgrenade;buy flashbang;buy smokegrenade;buy hegrenade;"
bind "rightarrow" "buy ak47;buy m4a1_silencer;"
bind "downarrow" "buy vesthelm;buy vest;"
bind "leftarrow" "buy deagle;"

// ── Binds: Grenades ──────────────────────────────────────────────────────────
bind "z" "slot7"
bind "x" "slot6"
bind "c" "slot8"
bind "v" "slot10"

// ── Binds: Mouse ─────────────────────────────────────────────────────────────
bind "MOUSE_X" "yaw"
bind "MOUSE_Y" "pitch"
bind "MOUSE1" "+attack"
bind "MOUSE2" "+attack2"
bind "MOUSE3" "player_ping"
bind "MWHEELDOWN" "+jump"
bind "MWHEELUP" "+jump"

// ── Crosshair ────────────────────────────────────────────────────────────────
crosshair "1"
cl_crosshairstyle "4"
cl_crosshairsize "3"
cl_crosshairgap "2"
cl_crosshairthickness "2"
cl_crosshairdot "0"
cl_crosshair_t "0"
cl_crosshair_drawoutline "0"
cl_crosshair_recoil "0"
cl_crosshaircolor "5"
cl_crosshaircolor_r "0"
cl_crosshaircolor_g "255"
cl_crosshaircolor_b "255"
cl_crosshairusealpha "1"
cl_crosshairalpha "255"
cl_crosshairgap_useweaponvalue "0"
cl_crosshair_sniper_width "1"
cl_crosshair_dynamic_splitdist "3"
cl_crosshair_dynamic_maxdist_splitratio "1"
cl_crosshair_dynamic_splitalpha_innermod "0"
cl_crosshair_dynamic_splitalpha_outermod "1"
cl_ironsight_usecrosshaircolor "0"
cl_ironsight_dot_scale "1"

// ── Radar ────────────────────────────────────────────────────────────────────
bind "q" "incrementvar cl_radar_scale 0 1 0.25"

// ── HUD ──────────────────────────────────────────────────────────────────────
hud_scaling "0.95"
cl_hud_color "2"
cl_hud_telemetry_frametime_show "2"
cl_hud_telemetry_net_misdelivery_show "2"
cl_hud_telemetry_ping_show "2"
cl_showloadout "1"
cl_teamid_overhead_mode "2"
cl_teamid_overhead_fade_near_crosshair "1"
cl_teammate_colors_show "1"
cl_show_team_equipment "1"

// ── Network ──────────────────────────────────────────────────────────────────
rate "786432"
cl_interp_ratio "1"

// ── Viewmodel ────────────────────────────────────────────────────────────────
viewmodel_fov "68"
viewmodel_offset_x "1.5"
viewmodel_offset_y "0"
viewmodel_offset_z "-1.5"
viewmodel_presetpos "2"

// ── Misc ─────────────────────────────────────────────────────────────────────
volume "0.33"
safezonex "1.0"
safezoney "1.0"
cl_color "1"
cl_allow_animated_avatars "0"
cl_hide_avatar_images "0"
cl_sniper_delay_unscope "0"
cl_use_opens_buy_menu "0"
r_show_build_info "0"
fps_max "600"
r_drawtracers_firstperson "1"

// ── Practice server only (needs sv_cheats) ───────────────────────────────────
bind "j" "ent_fire smokegrenade_projectile kill; stopsound"
bind "p" "sv_cheats 1; noclip"

// keep these at the end so the cfg is written to your game files
host_writeconfig
clear
echo "magictater.cfg loaded, GLHF"
`,
  },

  /* ---------- Gear & PC ----------
     Empty = the tab shows "Coming soon". Fill it like this:
     { group: "PC build", items: [
         { label: "CPU", name: "AMD Ryzen 7 7800X3D", spec: "8 cores", icon: "cpu" },
     ] }
     icons: cpu gpu ram disk monitor mouse keyboard pad headset mic camera terminal */
  gear: [],

  /* ---------- Highlights ----------
     The gallery fills itself from the channel's YouTube Shorts (data/feed.js + live feed).
     Filters come from the title: "1v3", "clutch" → Clutches; "3k", "ace" → Multi-kills;
     anything else → Moments. Clips listed here are shown first, e.g.
     { title: "1v4 clutch", youtubeId: "OrghdXjeWS8", duration: "0:48", date: "2026-03-13",
       tags: ["clutch"], game: "CS2" }   (tags: clutch | multikill | moments) */
  clips: [],

  /* ---------- Contact (footer "Copy contact" button) ----------
     Optional: a public email or Discord name for feedback, e.g. "magictater#0001".
     Empty = the button is hidden (the "Copy site link" button always shows). */
  contact: "",

  /* ---------- About ---------- */
  about: {
    handle: "@magictateryt",
    bio: [
      "Hey, I'm MagicTater. I stream Counter-Strike 2 most nights, mainly on YouTube, with Kick streams too.",
      "When I'm not on CS2 it's Apex Legends, and sometimes Minecraft or whatever game the night calls for. Pull up, say hi in chat and copy the config below.",
    ],
    facts: [
      ["Main game", "Counter-Strike 2"],
      ["Also plays", "Apex Legends"],
      ["Streams on", "YouTube · Kick"],
      ["On YouTube since", "2021"],
    ],
  },
};
