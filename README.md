# Krikbuzz Live

A real-time cricket match centre: live scores, over predictions, fan chat and AI that answers from match data.

Built so far: health check, signup, login and roles.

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
| `POST /api/matches/:id/simulate` | Admin | 501 until the simulator is built |

Errors look like `{ "error": { "code": "...", "message": "..." } }`.

## Security choices

- Passwords are hashed with scrypt at OWASP's 16 MiB setting, which fits a 512 MB host.
- Signup always creates a fan. The admin account comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Roles are read from the database on every request, so a role change applies at once.
- Signup and login are limited to 100 requests a minute per IP address.
