# AgentTrace architecture

AgentTrace is a browser-based agent execution workbench built around durable execution records, append-only traces, isolated runtime execution, deterministic evaluation, and version comparison. The workspace uses IndexedDB as its persistent data layer and a dedicated Web Worker as its execution boundary.

## System structure

```text
Next.js application
  ├── Feature views and React hooks
  │     ├── Execution explorer and inspector
  │     ├── Agent registry
  │     ├── Evaluation workbench
  │     └── Version comparison
  │
  ├── Application layer
  │     ├── SimulationCoordinator
  │     └── Zustand execution workspace store
  │
  ├── Dedicated Web Worker
  │     ├── Local deterministic runtime
  │     ├── Groq agent loop
  │     └── Shared fixture-backed tool registry
  │
  ├── Persistence layer
  │     ├── IndexedDB execution repository
  │     ├── Append-only trace event store
  │     ├── Request idempotency ledger
  │     ├── Worker leases and recovery
  │     └── Cross-tab coordination
  │
  └── Domain and analysis
        ├── Execution state transitions
        ├── Trace reconstruction and integrity
        ├── Evaluation assertions and statistics
        └── Structural and regression comparison
```

The domain layer defines execution records, trace events, state transitions, and approval behaviour. The application layer coordinates workflows through repository and runtime interfaces. Browser APIs, worker messaging, and IndexedDB are connected at the infrastructure boundary.

## Runtime execution

The execution explorer starts work by sending a typed runtime command to the shared worker client. The worker validates the command and delegates it to `SimulationCoordinator`.

The coordinator owns request lifecycle, execution ownership, cancellation, persistence checkpoints, and terminal state transitions. It records execution metadata before work begins and commits trace events as they are produced. The UI receives execution updates from the worker and updates its in-memory Zustand store; IndexedDB remains the durable source of truth.

AgentTrace provides two execution paths:

- **Local simulation:** a seeded pseudo-random generator and rule-based decision provider select tools and generate reproducible execution behaviour. Configurable failure probability, latency, environment degradation, retry policy, and approval probability drive the simulation.
- **Groq inference:** the model selects from the exposed tool definitions and generates the final response. The server-side provider route reads the Groq API credential and forwards the completion response to the worker runtime. Read-only and computational tool calls execute through the shared local fixture registry. The `request_human_approval` tool pauses the owning worker continuation and persists an approval request. The inspector records the decision; approval resumes the same Groq conversation, while rejection records the decision and completes the execution with a rejection output. The requested action is not performed. User-requested cancellation follows the separate cancellation lifecycle.

Both runtimes use the same tool registry for knowledge search, document retrieval, and metric calculation.

## Fixture-backed tools and metrics

The knowledge-base fixture contains versioned reference documents with subject scope, exclusions, tags, summaries, and content. MiniSearch indexes these documents for ranked retrieval. `search_knowledge_base` returns ranked references and snippets; `fetch_document` retrieves the selected document by identifier.

Business metrics use the canonical scenario dataset in `src/runtime/fixtures/scenario-data.ts`. The dataset contains twelve weekly observations with visitor, conversion, account, and eligible-account totals. The shared calculation function aggregates the observations before calculating:

- Conversion rate: total conversions divided by total visitors.
- Account eligibility: eligible accounts divided by total accounts.

Metric results include the numerator, denominator, observation count, reporting period, dataset identifier, and definition. The same calculation function is used by local simulation and Groq-selected tool calls, so a metric request has the same result in either runtime.

## IndexedDB persistence model

The `agenttrace-workspace` database stores the workspace in the current browser profile. Its object stores are:

| Store                | Responsibility                                                       |
| -------------------- | -------------------------------------------------------------------- |
| `executions`         | Current execution records and their lifecycle state                  |
| `traceEvents`        | Individual persisted trace events, indexed by execution and event ID |
| `agents`             | Agent registry records                                               |
| `agentVersions`      | Version and configuration identity                                   |
| `simulationConfigs`  | Execution configuration snapshots                                    |
| `evaluationSuites`   | Versioned evaluation suite definitions                               |
| `evaluationResults`  | Persisted evaluation results                                         |
| `simulationRequests` | Request claim, execution association, and terminal request status    |

Execution records and trace events are committed incrementally. Each trace event is keyed by execution and sequence, while its event ID has a unique index. Repository updates validate append-only event history and legal execution state transitions inside a strict-durability IndexedDB transaction.

The request ledger gives each start request a durable identity. A request is claimed before execution begins, execution IDs are associated with that request, and the request is finalised when its work completes or fails. Replaying a previously claimed request returns its recorded execution association rather than starting the work again.

Zustand holds the current in-memory workspace snapshot for React views. Hooks hydrate that snapshot from IndexedDB and refresh it when worker or cross-tab messages indicate that persisted data has changed.

## Worker ownership, heartbeat, and recovery

The worker client shares one dedicated worker across the workspace and execution inspector. Disposing a view unsubscribes that view without terminating an active execution.

Execution ownership uses the Web Locks API where available. Each running record also carries a worker lease with its owning request ID and heartbeat timestamp. Groq executions refresh that lease independently while a provider request is in flight; durable execution updates also refresh the lease.

Recovery periodically checks running records. A record whose lease has expired is rechecked under its execution lock before recovery is committed. Recovery transitions the execution to failed, appends a `WORKER_INTERRUPTED` event, removes its lease, and updates the associated request ledger entry. The workspace is notified after recovery so open views reload the changed record.

Cancellation follows the same durable lifecycle. The UI enters a stopping state when cancellation is requested. The worker aborts the active provider operation, commits the cancelled execution and trace event, publishes the terminal record, and then acknowledges the original execution request.

Cross-tab workspace updates use `BroadcastChannel`. The worker publishes execution changes, the recovery monitor publishes recovery changes, and settings refreshes its workspace counts from IndexedDB on workspace notifications, tab visibility changes, and a low-frequency refresh interval.

## Trace reconstruction and inspection

Trace events are persisted as they occur and reconstructed by the trace engine for inspection. The trace engine validates sequence and event relationships and produces integrity diagnostics for the execution inspector. Event payloads retain tool arguments and results, provider metadata, retry details, timing, token usage, approval decisions, and final output.

Execution statistics are derived from recorded runs. The statistics layer includes completion and failure rates, mean, median, and P95 duration, plus Wilson confidence intervals for rates.

## Evaluation and comparison

Evaluation suites are versioned collections of deterministic assertions over execution records and traces. Assertions cover required and forbidden tools, required events, output content, and duration thresholds. Evaluation results are persisted with the suite version and execution identity, preserving the history of prior evaluations when a suite is revised.

The initial suite set separates Groq's retrieval workflow, Groq's human approval handoff, and the local simulation approval lifecycle. Each suite checks the tool and event sequence for its respective runtime workflow.

The comparison layer compares recorded traces structurally and evaluates regression signals across execution results. Agent versions, evaluation suites, and execution configuration hashes provide the identities used to relate runs and compare behaviour.

## Engineering choices

- **Local-first persistence:** execution state, traces, agent metadata, configuration snapshots, suites, and evaluation results live in IndexedDB.
- **Worker isolation:** inference and simulation work run outside the React rendering thread.
- **Typed boundaries:** runtime commands, runtime messages, execution records, tool arguments, and domain transitions have explicit contracts.
- **Append-only evidence:** trace events are committed incrementally and validated against the previously persisted sequence.
- **Idempotent starts:** a durable request ledger prevents duplicate request execution.
- **Deterministic local behaviour:** seeded simulation and fixture-backed calculations make local runs reproducible.
- **Shared runtime tools:** local and Groq execution use one registry and one calculation implementation.
- **Versioned evaluation:** suite changes create new versions while existing evaluation history remains addressable.
