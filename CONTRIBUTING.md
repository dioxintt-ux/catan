# Contributing

Thank you for your interest in contributing to this project.

## Development Workflow

1. Fork the repository and create a feature or fix branch from `main`.
2. Install dependencies with `npm ci`.
3. Add or update unit tests in `packages/engine/src/engine.test.ts` when changing game rules or state transitions.
4. Make sure checks pass before opening a pull request:
   - `npm test`
   - `npm run typecheck`
   - `npm run build`
5. Open a pull request with a clear summary of what changed and why.
