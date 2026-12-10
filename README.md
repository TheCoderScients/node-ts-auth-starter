# node-ts-auth-starter

[![CI](https://github.com/TheCoderScients/node-ts-auth-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/TheCoderScients/node-ts-auth-starter/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

A REST API starter built for production use. It shows how I build backend services: a layered architecture, strict input validation, secure authentication, tests that the pipeline enforces, and a Docker image that runs anywhere.

The domain is deliberately simple: users register and log in, then manage their own private notes. That keeps the focus on the engineering rather than the business logic.

## Highlights

- **Express 5 + TypeScript (strict)**. The code is split into routes → controllers → services → repositories, and every dependency is injected through `createApp()`.
- **JWT access tokens that can be revoked.** Each token carries a `ver` claim. Changing the password increments the user's token version, which logs out every other session immediately.
- **Brute-force protection.** An email is locked after 5 failed logins within 15 minutes. The API then returns `429` with a `Retry-After` header.
- **No account enumeration.** A wrong password and an unknown email produce the same response. The unknown-email path still runs a bcrypt comparison, so response times match too.
- **Joi validation on every input.** All errors are reported at once, unknown fields are rejected, and a password longer than 72 bytes is refused instead of being silently truncated by bcrypt.
- **Ownership enforcement.** Another user's note returns `404`, not `403`, so note ids cannot be probed.
- **Consistent JSON errors.** Unexpected errors are logged, but their internals are never sent to the client.
- **One contract test suite for both repositories.** The in-memory repositories used by the API tests are verified to behave exactly like the MariaDB ones.
- **Coverage enforced in CI:** at least 95% of lines, 90% of branches and 95% of functions, using only Node's built-in test runner.
- **Multi-stage Docker image.** It runs as a non-root user and includes a healthcheck backed by a real database ping.
- **GitHub Actions** runs type-checking, the tests against a real MariaDB service, a dependency audit, a Docker build, and an end-to-end smoke test of the running stack.

## Tech stack

| Concern | Choice |
|---|---|
| Runtime | Node.js 24, TypeScript 5 (strict, ESM) |
| HTTP | Express 5, helmet, cors |
| Database | MariaDB 11.4 through mysql2 (pooled, parameterized queries) |
| Validation | Joi |
| Auth | jsonwebtoken (HS256), bcryptjs |
| Tests | `node:test` + built-in coverage, no extra framework |
| Delivery | Docker (multi-stage), Docker Compose, GitHub Actions |

## Quick start (Docker)

```bash
cp .env.example .env
# Set JWT_SECRET in .env, e.g. to the output of: openssl rand -hex 32
docker compose up -d --build --wait
curl http://localhost:3000/health   # {"status":"ok"}
```

The database schema in `sql/` is applied automatically the first time the database volume is created. If port 3306 is already in use on your machine, set `DB_PORT` in `.env` (for example `DB_PORT=33306`) and use that port in the URLs below.

## Local development

```bash
npm ci
npm test                 # all tests, no database needed
npm run test:coverage    # same, plus a coverage report in coverage/lcov.info
```

To run the MariaDB contract tests and the full coverage gate locally:

```bash
docker compose up -d db
TEST_DATABASE_URL=mysql://app:app_password@127.0.0.1:3306/app npm run test:ci
```

To run the API itself against that database:

```bash
npm run build
DATABASE_URL=mysql://app:app_password@127.0.0.1:3306/app npm run db:migrate
DATABASE_URL=mysql://app:app_password@127.0.0.1:3306/app NODE_ENV=development npm start
```

## API

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | – | Readiness check (pings the database; `503` when it is unreachable) |
| `POST` | `/auth/register` | – | Create an account and receive a token |
| `POST` | `/auth/login` | – | Exchange email and password for a token (rate-limited) |
| `GET` | `/auth/me` | Bearer | Current user |
| `POST` | `/auth/change-password` | Bearer | Change password, revoke old tokens and return a new one |
| `GET` | `/notes?page=&limit=&search=` | Bearer | List your notes, newest first (`limit` ≤ 100) |
| `POST` | `/notes` | Bearer | Create a note |
| `GET` | `/notes/:id` | Bearer | Read one of your notes |
| `PATCH` | `/notes/:id` | Bearer | Update the title and/or body |
| `DELETE` | `/notes/:id` | Bearer | Delete a note (`204`) |

### Example

```bash
TOKEN=$(curl -s -X POST localhost:3000/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"ada@example.com","name":"Ada","password":"correct-horse-battery"}' | jq -r .accessToken)

curl -s -X POST localhost:3000/notes -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"title":"First note","body":"Hello"}'

curl -s "localhost:3000/notes?search=first" -H "authorization: Bearer $TOKEN"
```

### Error format

Every error uses the same shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed",
    "details": [{ "field": "email", "message": "\"email\" must be a valid email" }]
  }
}
```

The possible codes are `validation_error`, `invalid_json`, `unauthorized`, `invalid_credentials`, `invalid_current_password`, `not_found`, `conflict`, `payload_too_large`, `too_many_requests` and `internal_error`.

## Project structure

```
src/
  app.ts                 # builds the Express app from injected dependencies
  server.ts              # production wiring: config, MariaDB pool, graceful shutdown
  config.ts              # validated environment config (fails fast on bad values)
  domain/types.ts        # entities and repository interfaces
  modules/
    auth/                # routes, controller, service, Joi schemas
    notes/               # routes, controller, service, Joi schemas
  middleware/            # authentication, JSON error handling
  repositories/          # in-memory and MariaDB implementations
  lib/                   # tokens, password hashing, rate limiter, validation
  db/                    # connection pool and schema runner
sql/                     # idempotent schema files
tests/                   # API, unit and repository contract tests
```

## Configuration

All configuration comes from environment variables (see `.env.example`). The app refuses to start when a value is invalid. In production it also refuses to start without a `JWT_SECRET` of at least 32 characters.

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | |
| `DATABASE_URL` | – | Required by `npm start`, e.g. `mysql://user:pass@host:3306/db` |
| `JWT_SECRET` | dev-only value | Required in production, at least 32 characters |
| `JWT_EXPIRES_IN` | `900` | Seconds, 60–86400 |
| `BCRYPT_ROUNDS` | `12` | 4–15 |
| `CORS_ORIGIN` | empty (CORS off) | Comma-separated list of allowed origins |

## Design notes and trade-offs

- **Login lockout is keyed by email.** This stops password guessing against a single account. The trade-off is that someone could deliberately lock an account for 15 minutes. A larger system would combine this with per-IP limits.
- **Rate-limit state lives in memory.** That is fine for a single instance. To run several replicas, move it to Redis.
- **Access tokens only, with no refresh tokens.** Tokens are short-lived (15 minutes by default) and can be revoked through the token version. Refresh-token rotation is the next step on the roadmap.

## Roadmap

- Refresh-token rotation
- OpenAPI specification with Swagger UI
- Structured request logging (pino) with request ids
- Versioned migrations with checksums

## License

MIT © 2026 Morino Samjaya
