# Peder Stok MVP

Mobile-first purchase-memory foundation for quickly finding products, suppliers, and—beginning in Phase 2—historical purchase prices. The repository currently contains **Phase 1 only**.

## Technology stack

- **Mobile:** Expo 57, React Native, TypeScript, Expo SQLite
- **API:** Fastify 5, TypeScript, Zod
- **Database:** SQLite for a zero-service local setup, using versioned SQL migrations and repository interfaces
- **Shared code:** npm workspaces for contracts, domain ports, and persistence
- **Quality:** Vitest, ESLint, TypeScript, tsup

The end-user interface is Turkish. User-visible copy is centralized under `apps/mobile/src/i18n`, with `tr-TR` as the formatting and search locale. Code identifiers and technical contracts remain English.

SQLite is the Phase 1 runtime database. The schema uses UUIDs, portable value representations, explicit foreign keys, and account-scoped uniqueness. Persistence is hidden behind domain repositories so a production PostgreSQL adapter can be added without changing API or UI contracts.

## Repository layout

```text
apps/
  api/                 Fastify HTTP API and composition root
  mobile/              Expo/React Native application and local cache
packages/
  contracts/           Shared Zod API schemas and inferred types
  domain/              Domain ports, identity, and sync boundaries
  database/            SQLite adapter and versioned migrations
```

## Run locally

Prerequisites: Node.js 24+ and npm 11+.

```bash
npm install
npm run db:migrate
npm run dev
```

The API listens on `http://localhost:3000`. Expo opens its development server separately. Copy `.env.example` to `.env` if overrides are needed. On a physical phone, set `EXPO_PUBLIC_API_URL` to the computer's LAN address instead of `localhost`.

The Phase 1 development composition root seeds one local account/user. API requests carry their UUIDs in `x-account-id` and `x-user-id`; this is an explicit authentication seam, not production authentication.

## Available API

- `GET /health`
- `GET|POST /v1/products`
- `GET|POST /v1/suppliers`

Search supports names, primary product codes, aliases, tax numbers, and mapped supplier product identifiers. The create endpoints accept client-generated UUIDs for future offline synchronization.

## Quality commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check
```

GitHub Actions runs `npm ci` and `npm run check` for every push and pull request targeting `main`.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for current architecture and [PROJECT_STATUS.md](./PROJECT_STATUS.md) for the phase boundary.
