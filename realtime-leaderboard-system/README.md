# Realtime Arena — Real-time Leaderboard System

An implementation of roadmap.sh's [Real-time Leaderboard System](https://roadmap.sh/projects/realtime-leaderboard-system)
project: a backend that handles user accounts, accepts scores for different
games, keeps live rankings, and produces top-player reports for a given time
period — plus three small browser games so there's something real to
generate scores with.

```
Requirement (from the brief)         Where it lives
------------------------------------ --------------------------------------
User authentication                  POST /api/auth/register, /login
Score submission, multiple games     POST /api/scores
Real-time leaderboard updates        GET /api/leaderboard/:scope + SSE push
User rankings                        GET /api/rank/:scope
Top players report, by period        GET /api/reports/top-players
Score history tracking               GET /api/history
"Use Redis sorted sets"              src/store/sortedSet.ts (see below)
"Scheduling" (project tag)           src/services/reportScheduler.ts
```

## Quick start

You need Node.js 18+ and nothing else — there is no database to install and
no API keys to configure.

```bash
cd realtime-leaderboard-system
node dist/server.js
```

Then open **http://localhost:3000**. That's it — `dist/` is the already-compiled
JavaScript, checked in so this runs with zero setup. The server creates
`data/db.json` on first write and reloads it on restart, so your accounts and
scores survive a restart.

Register an account (any username/password — this is a local demo, not a
real identity system), play one of the three games on the **Play** tab, then
flip to **Leaderboard** to watch your rank. Open the app in two browser
windows and submit a score in one — the other updates on its own, no
refresh, via the live connection described below.

If you'd rather run it from the TypeScript source (e.g. to modify it):

```bash
npm install        # pulls in typescript + @types/node — dev-only, nothing at runtime
npm run build       # tsc -> dist/
npm start           # node dist/server.js
# or, for auto-reload while you edit:
npm run dev
```

To verify everything end-to-end yourself (it spins up a throwaway copy of
the server on port 4100, exercises every endpoint, and tears itself down):

```bash
npm test
```

## The three test games

| Game | What you do | Raw score | Points formula |
|---|---|---|---|
| **Reaction Time** | Click a box the instant it turns green | milliseconds (lower is better) | `max(0, 1000 − ms)` |
| **Click Speed** | Click a button as many times as possible in 5s | click count (higher is better) | `clicks × 10` |
| **Quick Math Sprint** | Answer simple arithmetic for 30s | correct answers (higher is better) | `correct × 20` |

They're deliberately simple — the point is to have three *different kinds*
of scoring (a time, a count, a count-under-pressure) so the leaderboard and
the global-ranking logic actually have something non-trivial to do. The
"points formula" column is explained in [How scoring across different games
works](#how-scoring-across-different-games-works) below.

## Tech stack, and why

**Backend: TypeScript, compiled to plain Node.js, with zero runtime
dependencies.**

TypeScript because that's the stack from the Personal API project we
discussed earlier, and it's a good fit for a backend with this many moving
pieces (auth, multiple leaderboards, periods, a scheduler) — `strict` mode
catches real mistakes here, like passing a `Period` where a `string` was
expected.

Zero runtime dependencies (no Express, no Redis client, no `jsonwebtoken`,
no `bcrypt`) was a deliberate choice for *this* deliverable, for a very
concrete reason: I don't have internet access in the sandbox I built this
in, which means I can't `npm install` anything. I could have written the
"normal" version against Express + ioredis + jsonwebtoken anyway and just
hoped it was correct — but "create this project in working condition" is an
explicit ask, and I'd rather hand you something I actually ran end-to-end
(registered users, submitted scores, checked the math, restarted the
server, confirmed data survived) than something I only wrote. Building it
on Node's built-in `http`, `crypto`, and `fs` modules meant every single
piece could be compiled and executed right here, repeatedly, while I built
it. The [Smoke test](#smoke-test) section shows exactly what was verified.

The upside isn't only "I could test it" — it's also that *you* don't need
to install or run anything either. No Redis server, no `npm install`, no
API keys. `node dist/server.js` and it works.

The trade-off is real and worth naming: this doesn't use battle-tested
libraries for auth tokens, password hashing, or the HTTP layer. The next
three sections explain exactly what replaced each one and why that's a
reasonable substitute rather than a shortcut.

**Frontend: plain HTML/CSS/JS, no build step.** The games and leaderboard UI
don't need a framework, and adding one (React, a bundler) would mean another
thing that has to be installed before this runs. It's also why the backend
and frontend are TypeScript and JavaScript respectively rather than both
TypeScript — the server benefits from types enough to be worth a compile
step; a few hundred lines of DOM manipulation doesn't.

### On the hand-rolled auth token

`src/auth/token.ts` produces and verifies a token with the exact structure
of a JWT (HS256) — three base64url parts, HMAC-SHA256 signed, with `exp`
checked on verification — using only Node's built-in `crypto.createHmac`.
It is **not** using the `jsonwebtoken` package, because that package isn't
available without a registry fetch. The actual cryptography
(`crypto.createHmac('sha256', ...)`, `crypto.timingSafeEqual(...)` to avoid
timing attacks on the signature check) is Node's own vetted implementation;
what's hand-written is just the envelope format around it. Swapping to the
real `jsonwebtoken` package later is a ten-line change in one file —
`issueToken`/`verifyToken` have the same signatures `jwt.sign`/`jwt.verify`
would.

### On password hashing without bcrypt

`src/auth/password.ts` uses `crypto.scryptSync` — scrypt, like bcrypt, is a
deliberately slow, salted key-derivation function designed for exactly this
job, and it's been a Node built-in since Node 10. This isn't a workaround;
it's a legitimate, commonly-recommended alternative to bcrypt when you don't
want the native-module build step bcrypt's package requires.

### On the Redis sorted set simulation

The brief's tip is explicit: *use Redis sorted sets to store leaderboards,
update them in real time, and query ranks.* `src/store/sortedSet.ts` is an
in-memory class that implements exactly the operations a Redis-backed
leaderboard would use — `ZADD`, `ZINCRBY`, `ZSCORE`, `ZRANK`, `ZREVRANK`,
`ZRANGE`, `ZREVRANGE` — with the same tie-breaking rules real Redis uses
(equal scores sort by member name). Every service in this app talks to
leaderboards only through that interface. That's the standard "ports and
adapters" pattern: the *shape* of the solution is Redis-shaped even though
the specific implementation underneath is an in-memory stand-in, which is
what makes swapping in real Redis later a one-file change rather than a
rewrite — see [Swapping in real Redis](#swapping-in-real-redis).

### On the hand-rolled scheduler

The project is tagged "Scheduling," which this reads as: generate a top-
players report on an interval, not just on demand. `src/services/
reportScheduler.ts` uses a plain `setInterval` (default: once every 24
hours, configurable via `REPORT_INTERVAL_MS`) instead of the `node-cron`
package, for the same no-registry-access reason as everything else. A
`setInterval` is a perfectly normal way to run a recurring in-process job;
`node-cron` mainly adds cron-string parsing ("run at 3am every weekday"),
which this project doesn't need. One snapshot also runs immediately on
startup and `POST /api/reports/generate` triggers one on demand, so you can
see the feature work without waiting a day — see
[Running the tests](#running-the-tests).

### On real-time updates: Server-Sent Events, not a WebSocket library

The leaderboard pushes updates to connected browsers over
[SSE](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events)
(`GET /api/stream`), not a WebSocket library like `socket.io`. SSE is a
plain HTTP response the server keeps open and keeps writing
`event: ...\ndata: ...\n\n` to; the browser's built-in `EventSource` handles
parsing and auto-reconnects on its own. It needs no library on either side
and is a good fit here because updates only flow one way (server → browser)
— exactly what this project needs.

## Architecture

```
src/
  types.ts                 Shared interfaces + the HttpError class
  config/games.ts          The 3 games: each one's points formula
  store/
    sortedSet.ts            In-memory Redis-ZSET equivalent (see above)
    persistence.ts           Debounced save/load to data/db.json
  auth/
    password.ts              scrypt hashing
    token.ts                 Sign/verify the auth token
    middleware.ts            requireAuth() wraps a route handler
  realtime/sseHub.ts        Tracks connected browsers, broadcasts events
  services/
    userService.ts           Register/login, in-memory user index
    leaderboardService.ts    The core engine — see below
    reportScheduler.ts        Periodic + on-demand report snapshots
  http/
    router.ts                 ~40-line path-to-regex router (Express' job)
    body.ts / respond.ts / static.ts    Request/response plumbing
  routes/                   One file per resource, wires services to paths
  server.ts                 Wires everything together, the HTTP server
public/
  index.html, styles.css, app.js    The frontend (no build step)
test/smoke-test.sh          End-to-end check, see "Running the tests"
```

This mirrors the controllers/routes/services split from the Personal API
project, minus a separate "controllers" layer — at this size, the route
files are thin enough to do that job themselves without an extra layer of
indirection.

## How scoring across different games works

Reaction time is better when it's *lower*; click speed and quick math are
better when they're *higher*. A single global leaderboard across all three
needs one consistent direction, so every game's raw score is converted to
**points**, where higher is always better — that's the `toPoints` function
in `config/games.ts`. Reaction time's `max(0, 1000 − ms)` is just "turn a
small-is-good number into a big-is-good number" (250ms → 750 points, 180ms →
820 points). The multipliers on the other two games (`×10`, `×20`) just
bring all three games into a roughly comparable points range — they're easy
to retune in that one file if you want a different balance.

## How periods and the global board work

Every score submission updates **four** sorted sets for its game at once —
`daily`, `weekly`, `monthly`, and `alltime` — keyed by a date bucket (e.g.
`game:reaction_time|daily|2026-11-15`). Within each of those, a new
submission only overwrites your entry if it beats your *existing best in
that period* — so spamming a game doesn't flood the leaderboard with your
worse attempts, and each period naturally resets when its bucket changes
(a new day gets a fresh daily board automatically).

The global board is the sum of your best points across every game, per
period. It's kept up to date incrementally: when a game score improves your
best-in-period, the *difference* (new best − old best) is added to your
global score for that same period (`ZINCRBY`) rather than recomputing the
sum from scratch on every request. This is also why playing more games
helps your global rank even if you're not the best at any single one —
each game you play adds its own points to the total.

## API reference

All responses are JSON. `scope` below is either a game id
(`reaction_time`, `click_speed`, `quick_math`) or the literal `global`.
`period` is one of `daily`, `weekly`, `monthly`, `alltime`.

| Method & path | Auth? | Purpose |
|---|---|---|
| `POST /api/auth/register` | — | `{username, password}` → `{token, user}` |
| `POST /api/auth/login` | — | same shape as register |
| `GET /api/me` | yes | current user's profile |
| `GET /api/games` | — | list of games (id, label, unit) |
| `POST /api/scores` | yes | `{game, score}` → `{points, isNewBestAllTime}` |
| `GET /api/history?game=&limit=` | yes | your own submitted scores, newest first |
| `GET /api/leaderboard/:scope?period=&limit=` | — | top N for that scope/period |
| `GET /api/rank/:scope?period=` | yes | your rank + points in that scope/period |
| `GET /api/reports/top-players?scope=&period=&limit=` | — | on-demand report (same data as leaderboard, different framing) |
| `GET /api/reports/history?limit=` | — | past scheduled/manual report snapshots |
| `POST /api/reports/generate` | — | trigger a report snapshot right now |
| `GET /api/stream` | — | Server-Sent Events: `leaderboard-update` events |
| `GET /api/health` | — | liveness check |

## Running the tests

`npm test` runs `test/smoke-test.sh`, which builds the project, starts a
real copy of the server on port 4100 against a throwaway data directory,
and then — for real, over HTTP, not mocked — registers two users, submits
scores that deliberately make one beat the other on some games and not
others, and checks:

- registration/login, including the duplicate-username and wrong-password
  error cases
- auth is actually enforced (`/api/me` with no token → 401)
- unknown games are rejected
- the per-game leaderboard ranks correctly (lower ms → more points → rank 1)
- the **global** leaderboard total matches hand-computed arithmetic
  (820+300+400 = 1520 vs 750+400+240 = 1390)
- rank lookups match the leaderboard
- score history is recorded
- a report exists immediately on startup (the scheduler's first run) and a
  manually-triggered one is added to the history
- the SSE endpoint responds with the right headers
- the frontend's static files are served correctly

before shutting the test server down and cleaning up after itself. This is
the same test I ran while building this, not a new one written after the
fact.

## Swapping in real Redis

If you want this backed by an actual Redis instance instead of the in-
memory stand-in (for multiple server processes sharing one leaderboard, for
instance), the change is contained to one file and one constructor:

1. Replace `src/store/sortedSet.ts`'s in-memory `Map` internals with calls
   to a Redis client (e.g. `ioredis`): `zadd` → `client.zadd(key, score,
   member)`, `zrevrange` → `client.zrevrange(key, start, stop, 'WITHSCORES')`,
   and so on — the method names were chosen to match Redis commands
   one-to-one, so this is mostly a find-and-replace.
2. Since Redis operations are async, `LeaderboardService` in
   `leaderboardService.ts` would need its methods to be `async` and
   `await` each store call (they currently aren't, because the in-memory
   version doesn't need to be).
3. Persistence (`store/persistence.ts`) becomes unnecessary — Redis already
   persists to disk on its own — so `server.ts`'s load/save calls would
   come out.

Everything above the store layer (routes, auth, games, the frontend) is
unaffected, because none of it knows the leaderboard is in-memory — it only
calls `zadd`/`zrevrange`/etc.

## Limitations (what a production version would add)

Being upfront about what this reference implementation doesn't do:

- **Rank lookups are O(n log n), not O(log n).** `SortedSet` resorts an
  array on read; real Redis sorted sets use a skip list for true O(log n)
  rank queries. Fine at the hundreds-to-low-thousands-of-users scale this
  is meant for; not how you'd want it at real scale.
- **Single process, in-memory.** Restart and you reload from
  `data/db.json`, but there's no replication or multi-process sharing — see
  [Swapping in real Redis](#swapping-in-real-redis) above.
- **The math games trust the client.** Quick Math Sprint counts correct
  answers in the browser and reports a number; nothing stops someone from
  editing that number before it's sent. A hardened version would have the
  *server* generate questions and grade answers. Same "honor system" trust
  model as most casual score-attack games, just worth naming.
- **One shared `AUTH_SECRET`**, defaulted in code for convenience. Set the
  `AUTH_SECRET` environment variable to a long random value before using
  this for anything beyond local testing — `openssl rand -hex 32` generates
  one.
- **No rate limiting, no HTTPS termination** — this is meant to run behind
  something that handles that (or just on `localhost`), not be directly
  exposed to the internet.

## A note on the frontend's look

The visual direction ("Realtime Arena") leans into the subject rather than
a generic dashboard look: a scoreboard-ledger layout (ranks as a numbered,
bordered list rather than a grid of identical cards), a deep-ink background
with a medal-gold accent for the thing that matters most (your rank), and
tabular-numeral monospace for anything that's actually a score, so digits
line up. `public/styles.css` has the full palette as CSS custom properties
at the top if you want to retheme it.
