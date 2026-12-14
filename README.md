# Deep Drill Tycoon: Vercel deploy

Files: `index.html` (the game), `api/auth.js` (sign up / log in / log out), `api/save.js` (cloud save),
`api/scores.js` (leaderboard), `api/_lib.js` (shared helpers), `package.json`.

1. Put this folder in a GitHub repo (or run `npx vercel` inside it).
2. In Vercel: New Project, import the repo, Deploy.
3. In the project's Storage tab, add **Upstash for Redis** (Marketplace) and connect it to the project.
   Vercel adds the env vars (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) automatically.
4. Redeploy once so the functions pick up the env vars.

**Important:** this is not a static-only website. Sign-up, login, cloud saves, the leaderboard and global chat require the Vercel `/api` functions and a connected Upstash Redis database. GitHub Pages or another static host can serve the game page, but cannot create accounts. After deployment, open `/api/config` on your site; it should return JSON. If it does not, fix the Vercel deployment or Redis connection before testing account creation.

Accounts: username (3-12 letters/numbers/_) + password (6+). Passwords are hashed with scrypt and salted;
sessions are random tokens that last 30 days. Progress syncs to the cloud every ~15 s and when the tab is hidden.

## Global chat

Global chat is available to signed-in accounts. Open the **Chat** panel in-game, type a message, then press **Send** or Enter. Chat history is stored in Upstash Redis (up to 200 recent messages, with messages older than 24 hours removed). If the panel reports a connection error, confirm that `/api/chat` is deployed with the other Vercel functions and that the Upstash Redis environment variables are connected; the browser console and Vercel function logs now include chat request errors.
The newest progress (highest lifetime earnings) wins, so an older device can never overwrite a newer one.
Only logged-in players post to the leaderboard. If you deployed the earlier version, delete the Redis keys
`ddt:lb` and `ddt:names` once to remove its guest entries.

## Stage 2 (Magma Mantle)
Costs $6,000,000 (Stage 2 tab), 1000 m deep, with silver, gold, rare diamonds and erupting magma vents.
Unlocks four new crew types and a Drill Shop (Titanium, Diamond-Tip, Plasma). Progress syncs with the cloud save.
Art: drop the Pixel Engine PNGs into `assets/` (see `assets/README.txt`). The game works without them.

## Admin controls (server side)
1. In Vercel: Project > Settings > Environment Variables, add **ADMIN_KEY** (a long secret only you know), then redeploy.
2. In the game press **Alt+T**, enter the local password, tap **Server admin**, and enter your ADMIN_KEY.
3. You can then see every player and:
   - **Reset**: wipes that player's stats. Their own device clears its local progress the next time it syncs.
   - **Delete**: removes the account, save and leaderboard entry. Their device is logged out and cleared.
   - **Reset leaderboard**: clears the board. Players only reappear after beating their previous best depth.
Wrong keys are rate-limited (10 tries per 10 minutes per IP). The ADMIN_KEY is checked on the server, so it cannot be bypassed from the browser.

## Balance (v2)
(superseded by v4 below)

## Upgrades (v3)
Original five (max Lv 15): Drill Power, Engine Speed, Cargo Hold, Fuel Tank, Refinery Deal.
New: Eco Engine (-4% fuel use/level, max 10), Lucky Strike (+2% chance to double an ore/level, max 10),
Rescue Beacon (keep +10% cargo when out of fuel/level, max 5), Crew Training (+4% crew income/level, max 10),
Heat Shield (-5% magma damage/level, max 10, appears once Stage 2 is unlocked).

## v4: Hard mode, mutations, live events

**Pace.** The whole economy was re-tuned so that **$1,000,000,000 takes about 5 days**. All the pace knobs are in one
block in `index.html` between `/*BAL-START*/` and `/*BAL-END*/` (`BAL.sell`, `BAL.crew`, `BAL.cost`, `BAL.hard`, `BAL.fuel`,
`BAL.gate`, crew cost growth `cg`, drill prices...). I tuned it with a headless simulator that runs this exact block with a
bot miner and a "smart shopper": about 5 days for someone playing ~5 h/day, about 6 days at 2 h/day, still about 5 days at
10 h/day (late game is limited by crew payback, not by how long you play). Sell prices are x0.4, crew pay x0.05, upgrades
cost 3x, rock is 1.5x tougher, fuel drains 1.3x faster, magma burns 30% of fuel and vents are denser.
Crew costs grow x1.55 (Stage 1) / x1.9 (Stage 2) per hire. A new gold bar under cargo/fuel shows progress to $1B,
with milestone toasts and a Billionaire celebration.

**Offline earnings.** Crew now really earn while you are away (also while the tab is hidden): 50% pay, up to 12 h.

**Mutations.** About 4% of ore blocks spawn mutated (glowing outline). Mutated ore sells for a multiple of its price:
Shiny x2, Radioactive x3.5, Crystalline x6, Molten x10, Cosmic x25, Void x60, Rainbow x150. New upgrades:
**Mutation Catalyst** (+15% mutation chance/level) and **Gene Splicer** (+10% mutation value/level). The **Genes** tab
lists every mutation, its odds and how many you found. Mutation counts sync with the cloud save.

**Admin Abuse (Alt+T > Admin Abuse).** Uses your `ADMIN_KEY`; changes reach every player within ~10 seconds.
- **Announcement**: pop-up + banner on every screen (info / event / warning, optional timer, Clear button).
- **Boosts for everyone**: **Luck** (more/rarer mutations, more lucky doubles and gushers), **Mutation multiplier**
  (multiplies every mutation payout) and **Income multiplier** (crew pay), x1 to x1000, with an optional timer.
  Presets for x10 and a CHAOS combo (luck x25, mutation x25, income x5). Boosts show as timers on players' screens.
- **Gift money** to everyone or one player (claimed automatically once per account, logged-in players only).
Backend: `api/config.js` (public live config + gift claim), new actions in `api/admin.js`, stored in Redis key `ddt:cfg`.

## Performance improvements

The current build reduces work on each frame to keep play smoother, especially on phones:
- Achievement conditions are checked twice per second instead of on every animation frame.
- HUD text and progress bars update at 10 Hz and only when their displayed values change.
- Canvas rendering is capped at about 45 FPS on narrow/mobile screens and 50 FPS on larger screens, with a lower backing resolution on phones.
- Full-screen menu/admin/achievement overlays no longer redraw the hidden game canvas, and the animation loop pauses while the browser tab is hidden.
- Particle bursts and floating text have hard caps to prevent temporary effects from creating an excessive workload.
- Expensive backdrop blur filters are disabled on smaller screens.
