# OFFBEAT — think differently

**OFFBEAT** is an original multiplayer knowledge party game for 2–12 friends.
Create a room, share the six-character code (or the invite link / QR code),
and compete in fast rounds of odd, creative, sometimes unreasonably specific
knowledge. Unique answers win. Identical answers split the points and the
dignity.

No installs, no mandatory accounts, no downloads for sound effects (they are
synthesized live with WebAudio). Works on phones.

---

## Run the repaired game

Extract the ZIP before starting. Install Node.js 22 or 24 with npm. On Windows, double-click **START-WINDOWS.bat**. It installs dependencies on first launch, so the first run needs internet access. Leave the terminal open.

On any platform, open a terminal in the folder containing package.json and run

~~~sh
npm ci
npm start
~~~

Open [the game](http://localhost:3001) on that computer. The [health check](http://localhost:3001/api/health) should return JSON with an ok value of true. The prebuilt client and server are included. After editing source, run `npm run build` and restart.

**Playing with friends on Wi-Fi** — Open the game using the host computer's LAN address on both devices, for example http://192.168.1.20:3001 if that is your computer's address. Generate the invite from that address. A localhost invite points back to each player's own device.

**Playing over the internet** — Deploy the whole folder as one Node web service. For Render, use the included render.yaml or configure the following manually.

| Setting | Value |
| --- | --- |
| Root | Folder containing package.json |
| Build | npm ci --include=dev && npm run build |
| Start | npm start |
| Health check | /api/health |
| Instances | 1 |

Use the public service URL to invite friends. Static hosting, opening index.html directly or serving only dist cannot run the game server. The service uses the host's PORT. If using a reverse proxy, forward /socket.io/ including GET, POST and WebSocket upgrades, along with /api/ and the site. Room data lives in one running process and disappears on restart. Set ADMIN_TOKEN to enable administrative statistics.

**Development** — Run `npm run dev` and use http://127.0.0.1:5173 for hot reload. Vite forwards API and socket traffic to the backend, normally port 3001. Set PORT in .env if that port is busy. Restart after changing .env. Use a different port from Vite.

**Solo practice** uses labelled practice bots and also requires the Node server.

## Docker

~~~sh
docker build -t offbeat .
docker run -p 3001:3001 offbeat
~~~

## How a match works

1. **Play with friends** → you get a room code like `RYCD7K`.
2. Share it via the lobby buttons (copy link, WhatsApp, native share, QR).
3. Friends enter the code on the home screen (mechanical letter wheels!) or
   open your `/?room=CODE` link.
4. Ready up in the illustrated waiting room, tweak settings (host), then the
   host **pulls the lever**.
5. Rounds play out with server-owned timers, validation and scoring.
6. **The OFFBEAT Times** newspaper reports the match: headline generated from
   real events, honours (“Confidently Incorrect”, “Last Second Legend”…),
   rankings, round-by-round breakdown, and shareable story/square images.

Modes: **Odd Mind · Brain Bridge · Estimate It · Bluff Master · Category
Chaos · Knowledge Survival · Chain Reaction · Who Knows Me · Pixel Panic ·
Timeline · Odd One Out · Higher or Lower · Two Truths & a Lie · Speed Round ·
Mind Wars** (the flagship mixed tournament with power-ups and a doubled
final round).

## Game modes & scoring notes

- **Odd Mind** — unique valid answer 100 · pair 50 each · 3+ share 20 each.
- **Brain Bridge** — connecting word accepted from a curated list; speed bonus.
- **Estimate It** — symmetric log-ratio closeness (being “100× off” really is
  bad), proper year tolerance, unit conversion (km/mi/m/ft, crore, lakh…).
- **Bluff Master** — invent a fake answer, then spot the real one: +100 for
  truth, +40 per player you fool. You can't pick your own bluff.
- **Category Chaos** — five categories, one letter, 30 seconds.
- **Knowledge Survival** — 3 lives, rising difficulty, sudden-death tiebreaks.
- **Chain Reaction** — one shared chain built simultaneously by everyone
  (each valid word +20), invalid words earn strikes.
- **Who Knows Me** — a featured player answers privately; everyone predicts.
- **Pixel Panic** — original procedurally drawn pictures sharpen over time;
  early guesses pay more; guesses are capped.
- **Timeline** — drag tickets (or use ↑/↓ buttons) into chronological order.
- **Speed Round** — rapid-fire MCQs for 45 seconds.

Power-ups (earned by scoring 80+ in a round, server-validated): Double
Points, Hint, +5s Extra Time, Shield, Second Chance, Swap.

## Architecture

```
apps are not used in this build; the tree is intentionally flat:

src/            React + TypeScript client (Vite)
  components/   Home (intro + wordmark + setup), Lobby, GameScreen (all mode
                boards & reveals), Results (The OFFBEAT TIMES), Panels
                (stats/how-to/settings/packs/admin), Characters (16 SVG
                characters with blink/eye-tracking/moods)
  progression.ts  local profile, XP, 40 achievements, match history
  audio.ts      WebAudio synthesized SFX + haptics
  i18n.ts       EN / Hindi / Hinglish UI strings + microcopy lines
server/
  index.ts      authoritative Express + Socket.IO server: rooms, state
                machine, timers, validation calls, scoring, bots, power-ups,
                reconnection/host migration, REST (/api/health, /api/stats,
                /api/daily, /api/admin/stats, /api/reports)
shared/         code shared verbatim by client and server
  data.ts       curated datasets (countries/capitals, words banks, facts…)
  questions.ts  per-mode question generators + honest pool counts
  validation.ts answer normalisation, aliases, conservative fuzzy matching,
                numeric parsing/scoring, seeded RNG
database/
  schema.sql    full PostgreSQL schema for cloud deployment (see below)
tests/
  validation.test.ts   Vitest unit tests (validation, estimates, pools)
  multiplayer.mjs      two real Socket.IO clients: create→join→play→finish→rematch
  modes-smoke.mjs      one-round bot matches across all modes
```

**Authority model.** The server owns match state, question selection,
deadlines, answer validation, scoring and power-up availability. Clients
receive per-player *views*: correct answers, other players' private
submissions and score-critical metadata are stripped until the reveal phase.
Room state resyncs from a server snapshot after refresh/reconnect; the
server also handles duplicate sessions (newest tab wins), host migration,
disconnected seats with a 60s grace period, and automatic cleanup after 90 seconds without human connections.

**Motion.** GSAP drives the intro (letters fall, spin, get carried in by a
character and dropped), reveal choreography and rolling counters; CSS
handles character idle/blink/celebrate cycles. `prefers-reduced-motion` and
an in-app Reduced Motion setting are respected. Layout breakpoints are
considered at 320px–1920px; mobile-first stacking on small screens.

## Question database — honest counts

The in-app Admin panel (`/api/admin/stats`) reports live pool statistics.
Curated base items total **~1,700** across banks/datasets (384 word-bank
entries counted per category, 84 curated facts, 30 estimates, 40 bridges,
36 bluffs, 36 dated timeline events, 20 pixel pictures…). *Playable prompt
combinations* are far larger because modes combine datasets (every valid
category×letter for Odd Mind, every 4-event timeline ordering, …). The
panel shows both numbers per mode with notes — no inflated totals.

Templated questions are generated only from the verified datasets above or
from computed maths in the datasets; sources are never invented. Unvetted
player packs stay private to their rooms (public distribution would require
moderation review, which is not enabled in this build).

## Testing

```bash
npm test                  # 10 unit tests (validation/scoring/pools/daily)
node tests/connections.mjs
npm run test:multiplayer  # 19 checks: two live clients, full match, rematch
node tests/modes-smoke.mjs estimate bluff pixel timeline   # per-mode smoke
npm run typecheck
npm run build
```

Reported results from the final verification run are in
[`TESTING.md`](TESTING.md).

## Configuration

See [`.env.example`](.env.example). Everything important works with zero
configuration; `ADMIN_TOKEN` is the only recommended secret.

## Known limitations (honest list)

- **Runtime storage is in-memory.** Rooms, daily attempts and reports live
  in server memory and reset on restart. `database/schema.sql` contains the
  full relational schema (users, rooms, matches, questions, achievements,
  friendships, leaderboards, moderation…) to wire PostgreSQL/Prisma/Drizzle
  in production without changing the game protocol.
- **Guest profiles persist locally** (`localStorage`): XP, achievements,
  match history, daily streaks, settings and custom packs. Email/OAuth
  accounts, friend lists and cross-device sync are schema-ready but not
  implemented in this build.
- **Questions are English-only.** The UI translates to English/Hindi/
  Hinglish; properly localized *content* packs are future work.
- **Team mode** from the configuration wishlist is not implemented (no dead
  toggle is shown for it). Spectators, bots and power-ups are fully wired.
- **Chain Reaction** is adapted for simultaneous play (shared chain, strikes)
  instead of strict turn rotation.
- **Pixel Panic pictures** are original vector drawings rendered on a canvas
  (no external/licensed imagery needed), drawn by shape ID server-side.
- **Admin auth** is a shared `ADMIN_TOKEN` header (fine for a college/small
  deployment; use proper accounts + roles behind a real admin UI in cloud).
- **Audio** is synthesized live (no asset files); replace/extend in
  `src/audio.ts` if recorded assets are procured.
