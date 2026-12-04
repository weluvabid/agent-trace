# AgentTrace

AgentTrace is a browser-based agent execution workbench. It runs a reproducible local agent simulation in a dedicated Web Worker, persists execution records in IndexedDB, and exposes traces for investigation.

## Requirements

- Node.js 22.13+ (use `.node-version`)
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

## Runtime architecture

- `src/domain/` — framework-independent execution contracts, state machine and approval invariants.
- `src/runtime/` — seeded PRNG, probability distributions, local agent simulation, worker protocol and population statistics.
- `src/workers/` — dedicated Web Worker. It owns simulation execution and persists before publishing updates.
- `src/persistence/` — IndexedDB repository. The browser workspace is local to the origin and browser profile.
- `src/trace-engine/` — deterministic trace reconstruction and integrity diagnostics.
- `src/evaluation/` — deterministic, versioned evaluation assertions.
- `src/comparison/` — structural and behavioural comparison.
- `src/app/` — Next.js App Router UI and server boundaries.

## Local simulation

The local runtime is a real deterministic state-machine simulation, not a replay of fixed event arrays. It uses a seeded PRNG and configurable probabilities for tool failures, approval requests and environmental degradation. Tool latency follows a log-normal distribution. Retries are bounded.

The same seed, configuration and execution index reproduce the same logical event sequence. Wall-clock timestamps and generated execution identifiers are observational metadata and can differ between runs.

The simulation is not an LLM and does not claim to reproduce model reasoning or semantic quality. Generated records are marked as simulated.

## Persistence and recovery

Execution records are stored in IndexedDB in the current browser profile. Approval resolution and resume operations run through the worker and update the same persisted record consumed by the explorer and inspector.

IndexedDB survives reloads, but a Web Worker is not a durable background process. Closing the tab terminates active work. Each execution is committed incrementally, so its last committed trace prefix remains inspectable; an execution interrupted before its terminal update can remain marked `running` until manually handled. Automatic lease-based recovery and multi-tab worker ownership are not implemented in this release.

Clearing site data removes the local workspace. Data is not synchronized between browsers or devices.

## Provider boundary

`POST /api/runtime/provider` is a server-side fixture boundary reserved for a future Groq adapter. It returns a clearly labelled fixture decision and does not make an outbound provider request. `GROQ_API_KEY` is read only on the server and is not required for local simulation. Do not expose it through a `NEXT_PUBLIC_` variable.

Actual Groq inference, streaming, provider health checks and automatic provider failover are intentionally not implemented in this release.

## Simulation configuration

The runtime supports a seed, execution count, step bound, tool failure probability, approval probability, mean tool latency, latency dispersion, environmental degradation probability and bounded retry policy. Population statistics include completion/failure rates, mean/median/P95 duration and Wilson confidence intervals.

## Limitations

- The local simulator models execution mechanics; it is not an offline language model.
- Simulation tool results are synthetic and must not be interpreted as production measurements.
- The current repository does not provide multi-device synchronization, authentication or remote persistence.
- The provider route is a fixture only; no Groq SDK or network integration is present.
