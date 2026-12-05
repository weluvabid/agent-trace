# AgentTrace

AgentTrace is a browser-based agent execution workbench for exploring agent runs, inspecting execution traces, evaluating behaviour, and comparing agent versions.

It provides a reproducible local simulation runtime and a Groq-backed agent runtime. Both run through a dedicated Web Worker and share the same fixture-backed tools. Execution records and trace events are persisted incrementally in IndexedDB and can be inspected through the workspace. See [the architecture guide](docs/architecture.md) for the runtime, persistence, coordination, trace, evaluation, and comparison design.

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

- `src/domain/` — execution contracts, state transitions, and approval invariants.
- `src/application/` — application workflows and shared client-side state; Zustand stores hold ephemeral state while IndexedDB remains authoritative.
- `src/runtime/` — seeded random generation, rule-based simulation policy, Groq agent loop, local fixture tools, worker protocol, and population statistics.
- `src/workers/` — dedicated Web Worker adapter for runtime messages, scheduling, and cross-tab notifications; simulation orchestration lives in `src/application/simulation/`.
- `src/persistence/` — IndexedDB workspace, execution repository, request ledger, worker ownership, and recovery.
- `src/trace-engine/` — trace reconstruction and integrity diagnostics.
- `src/evaluation/` — versioned evaluation suites and deterministic assertions.
- `src/comparison/` — structural trace comparison and evaluation regression analysis.
- `src/app/` — Next.js App Router pages and server boundaries.
- `src/features/` — feature-specific hooks, presentation components, configuration, and view models.
- `src/hooks/` — browser lifecycle and React integration for execution data and worker runtime.
- `src/config/` — stable application intent identifiers and shared UI labels.
- `src/components/` — route-level composition and shared shadcn/ReUI primitives.

## Local simulation

The local runtime uses a seeded PRNG and a rule-based decision policy to generate execution flows. Configurable probabilities control tool failures, approval requests, and environmental degradation. Tool latency follows a log-normal distribution, and retries are bounded.

The same seed, configuration, and execution index reproduce the same logical event sequence. Wall-clock timestamps and generated execution identifiers are observational metadata and can differ between runs. Generated execution records are tagged as simulated.

The simulator includes local tools for knowledge-base search, document retrieval, and metric calculation. Metric calculations aggregate the canonical weekly scenario dataset shared by both runtimes. The simulator records planning, tool calls and results, retries, approval events, and final outcomes.

## Persistence and recovery

Execution records and trace events are stored in IndexedDB for the current browser profile. Events are committed incrementally, so the latest persisted trace is available after a reload.

Simulation requests use a persistent request ledger to prevent duplicate processing when a request is replayed. Worker ownership is coordinated across tabs with the Web Locks API where available. Timestamp leases provide recovery fallback in browsers without Web Locks.

When a worker exits unexpectedly, known running executions are finalised as failed. Stale running executions are also recovered when the workspace is loaded. Recovery writes an error event and preserves the previously committed trace.

Approval resolution and resume operations run through the worker and update the persisted execution record used by the explorer and inspector.

The workspace is persisted in the current browser profile. Clearing site data removes the local workspace.

## Simulation configuration

The runtime supports a seed, execution count, step bound, tool failure probability, approval probability, mean tool latency, latency dispersion, environmental degradation probability, and bounded retry policy.

Population statistics include completion and failure rates, mean, median, and P95 duration, plus Wilson confidence intervals.

## Groq inference

The execution explorer supports two runtimes:

- **Local simulation** uses the seeded, rule-based policy and is reproducible.
- **Groq inference** uses the configured Groq chat model to select tools and produce a final response. Read-only and computational tool calls execute against the shared local fixture registry. For consequential actions, `request_human_approval` pauses the owning worker and persists a pending approval in IndexedDB. Approving resumes the same Groq conversation; rejecting records the decision, completes the execution with a rejection outcome, and does not perform the requested action. A user-requested stop is a separate cancellation path.

Copy `.env.example` to `.env.local` and configure the server-only credentials:

```sh
GROQ_API_KEY=your-groq-api-key
GROQ_MODEL=your-groq-model-id
```

Restart the Next.js development server after changing environment variables. The provider route reads the API key server-side. Groq runs one execution per request. The runtime records model-selected tool calls, fixture results, approval handoffs and decisions, model identity, token usage, and the final output in the persisted trace.

### Groq run protection

The Groq provider route is protected by Vercel Firewall rate limiting. Configure a custom **Fixed Window** rule with:

- Match: `POST /api/runtime/provider`
- Counting key: source IP
- Window: `10 minutes`
- Request limit: `40`
- Action: `Default` (HTTP 429)

This limits provider-step requests rather than execution starts. The Groq agent is capped at eight provider HTTP requests per execution, including retries, so the window accommodates five maximum-length executions per IP. Keep the rule scoped to this route; it must not affect unrelated application routes.

The server also records Groq quota headers in Vercel Runtime Cache. New provider requests are paused when the observed daily request quota reaches the 25% reserve or the token-per-minute quota is exhausted. Temporary provider failures activate a short cooldown. If Groq is unavailable for a provider or network reason, AgentTrace preserves the failed Groq trace and starts a separate deterministic local execution. Invalid model output, cancellation, and approval decisions do not trigger fallback.
