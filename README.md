# AgentTrace

AgentTrace is a developer-facing workbench for inspecting AI-agent executions, evaluating behaviour, comparing agent versions, and investigating regressions.

## Requirements

- Node.js 22.13+ (use the version in `.node-version`)
- pnpm 10+

## Development

```sh
pnpm install
pnpm dev
```

The app starts at `http://localhost:3000`.

## Quality gates

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check
```

## Architecture

- `src/domain/` — framework-independent domain contracts and invariants.
- `src/trace-engine/` — deterministic trace ingestion, validation and reconstruction.
- `src/evaluation/` — deterministic, versioned evaluation assertions.
- `src/comparison/` — structural and behavioural comparison.
- `src/app/` — Next.js App Router UI and server boundaries.
