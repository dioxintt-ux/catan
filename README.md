# Catan — Self-Hosted Multiplayer Web & PWA Game

A self-hosted, real-time multiplayer implementation of Catan built as a TypeScript monorepo. Supports standard 3–4 player and extended 5–6 player games with deterministic server-authoritative rules, SVG board rendering, 3D dice physics (Three.js), and SQLite room persistence.

## Highlights

- **Deterministic Game Engine (`@catan/engine`)**: Pure TypeScript state reducer with full rule validation (board generation with non-adjacent 6/8 tokens, setup phase, resource distribution, robber & knight mechanics, domestic/maritime trading, longest road, largest army, development cards, and victory conditions), covered by Vitest unit tests.
- **Authoritative Realtime Server (`@catan/server`)**: Express + WebSocket (`ws`) room server with token-based player reconnection and SQLite persistence (`node:sqlite` / local `./data` storage) so active games survive restarts.
- **Responsive Web & PWA Client (`@catan/web`)**: React 19, Vite 6, Tailwind CSS v4, custom SVG tabletop board, and Three.js 3D dice rolling with Web Audio sound effects.
- **Zero External Dependencies to Self-Host**: Runs locally via Node.js 22+ or in a single Docker container with a `/api/health` endpoint.

## Monorepo Structure

```text
packages/
  engine/   # Pure TypeScript rules engine, board generator, reducer, and Vitest suite
  server/   # Express HTTP API, WebSocket room hub, and SQLite state persistence
  web/      # React 19 + Vite + Tailwind v4 + Three.js PWA frontend
```

## Quick Start (Local Development)

Requires **Node.js 22+**.

```bash
npm ci
```

Run the server and web client in separate terminals:

```bash
# Terminal 1 — API & WebSocket server (default port 3000)
npm run dev:server

# Terminal 2 — Vite dev server
npm run dev:web
```

## Running Tests & Checks

```bash
# Run engine unit tests (Vitest)
npm test

# Type-check all workspaces
npm run typecheck

# Production build (engine + server + web)
npm run build
```

## Self-Hosting with Docker

Build and run as a standalone container:

```bash
docker build -t catan-selfhosted .
docker run -d \
  --name catan \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e PORT=3000 \
  -e DB_PATH=/app/data/catan.sqlite \
  -v "$(pwd)/data:/app/data" \
  catan-selfhosted
```

Verify health:

```bash
curl http://127.0.0.1:3000/api/health
```

## Contributing

Bug reports, rule edge-case tests, and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

## License

Licensed under the [MIT License](./LICENSE).
