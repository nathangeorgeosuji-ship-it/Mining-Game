# Deep Drill Tycoon: Vercel deploy

Files: `index.html` (the game), `api/auth.js` (sign up / log in / log out), `api/save.js` (cloud save),
`api/scores.js` (leaderboard), `api/_lib.js` (shared helpers), `package.json`.

1. Put this folder in a GitHub repo (or run `npx vercel` inside it).
2. In Vercel: New Project, import the repo, Deploy.
3. In the project's Storage tab, add **Upstash for Redis** (Marketplace) and connect it to the project.
   Vercel adds the env vars (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) automatically.
4. Redeploy once so the functions pick up the env vars.

Accounts: username (3-12 letters/numbers/_) + password (6+). Passwords are hashed with scrypt and salted;
sessions are random tokens that last 30 days. Progress syncs to the cloud every ~15 s and when the tab is hidden.
The newest progress (highest lifetime earnings) wins, so an older device can never overwrite a newer one.
Only logged-in players post to the leaderboard. If you deployed the earlier version, delete the Redis keys
`ddt:lb` and `ddt:names` once to remove its guest entries.

## Stage 2 (Magma Mantle)
Costs $2,000,000 (Upgrades panel > Stage 2 tab), 1000 m deep, with silver, gold, rare diamonds and erupting magma vents.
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
Crew now cost 30% more per hire (Stage 2 crew 50%) instead of 15%, crew earn about half as much,
upgrades cost more per level, fuel drains 25% faster and rock is 25% tougher.

## Upgrades (v3)
Original five (max Lv 15): Drill Power, Engine Speed, Cargo Hold, Fuel Tank, Refinery Deal.
New: Eco Engine (-4% fuel use/level, max 10), Lucky Strike (+2% chance to double an ore/level, max 10),
Rescue Beacon (keep +10% cargo when out of fuel/level, max 5), Crew Training (+4% crew income/level, max 10),
Heat Shield (-5% magma damage/level, max 10, appears once Stage 2 is unlocked).
