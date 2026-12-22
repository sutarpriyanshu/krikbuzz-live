# Krikbuzz Live

A real-time cricket match centre: live scores, over predictions, fan chat and AI that answers from match data.

Built so far: signup, login and roles, and an always-live demo match with a scorecard computed from every ball.

## Run it

You need Node 22 and Docker.

```sh
npm install
docker compose up -d
cp .env.example .env   # then set JWT_SECRET
npm run build -w web
npm run dev            # http://localhost:3000
```

For web work, also run `npm run dev:web`. It reloads on change and forwards API calls to port 3000.

## Test it

```sh
docker compose exec postgres createdb -U krikbuzz krikbuzz_test
TEST_DATABASE_URL=postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz_test npm test
```

The contract tests also run against a live link:

```sh
CONTRACT_URL=https://your-app.example npm run test:contract
```

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` as well to include the admin check. Each live run creates a few test accounts.

## Deploy on Railway

One service runs everything, built from the `Dockerfile`. Railway may offer separate `server` and `web` services when it imports the repo: keep `server` and delete `web`.

| Setting on the `server` service | Value |
| --- | --- |
| Root directory | Empty |
| Custom start command | `node server/dist/index.js` |
| Watch paths | None |
| Healthcheck path | `/api/health` |

Add a Postgres database, then set the variables from `.env.example`. `DATABASE_URL` is a reference to the Postgres service.

These live in the dashboard because Railway retires `railway.json` on 1 January 2027.

## API

| Request | Access | Result |
| --- | --- | --- |
| `GET /api/health` | Anyone | `{ "status": "ok" }` |
| `POST /api/auth/signup` | Anyone | 201 with `token` and `user`; 409 if the email is taken |
| `POST /api/auth/login` | Anyone | `token` and `user`; 401 if the details are wrong |
| `GET /api/auth/me` | Logged in | `user` |
| `GET /api/matches` | Anyone | `matches`, each with its score |
| `GET /api/matches/:id` | Anyone | `match` with the full scorecard |
| `GET /api/matches/:id/balls?since=<seq>` | Anyone | `balls` after `seq`, in order, and `firstSeq` |
| `POST /api/matches/:id/simulate` | Admin | Bowls one ball now. Optional `{ "event": "six" }`: `dot`, `single`, `four`, `six`, `wicket`, `wide` or `noBall` |

Errors look like `{ "error": { "code": "...", "message": "..." } }`.

## How the match works

- **Balls are the only record of play.** `server/src/cricket/scoring.ts` computes every score, batting line and bowling line from them. The tests compare it with a separate recount over 300 simulated matches.
- **The demo match never stops.** A ball is bowled every 2.5 seconds (`BALL_INTERVAL_MS`). When a match ends, the next ball starts a new one, called a loop.
- **`seq` never resets.** The match row is locked while a ball is stored, so two servers can't use the same number.
- **One server bowls at a time.** It holds a Postgres advisory lock. If it stops, another server takes over within a couple of seconds and carries on from the last stored ball.
- **Replay goes back to the start of the previous loop.** A client with an older `since` can tell from `firstSeq`, because it is more than `since + 1`.
- **Overs are numbered from 0**, so `over: 4, ball: 3` is shown as 4.3. A wide or no-ball shares its number with the ball bowled again.
- **Balls are kept for 7 days.** Final scorecards are kept for good.

Teams and players are invented.

## Security choices

- Passwords are hashed with scrypt at OWASP's 16 MiB setting, which fits a 512 MB host.
- Signup always creates a fan. The admin account comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Roles are read from the database on every request, so a role change applies at once.
- Signup and login are limited to 100 requests a minute per IP address.
