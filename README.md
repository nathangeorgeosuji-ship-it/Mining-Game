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
