# Navigent — Architecture

## Decisions
- Modular monolith in NestJS; API and BullMQ worker may run as separate processes from the same codebase. React + Vite + Tailwind frontend, Socket.io, MongoDB, Redis/BullMQ, LangGraph.js, Playwright and Zod.
- One stateful agent. Start with a local browser and a configurable OpenRouter model as the primary LLM provider. Groq is the optional fallback for eligible provider failures; Ollama is an optional local mode. Keep model IDs configurable and prioritize free-tier models that pass structured-tool evaluations. Avoid fallback routes that repeat a known failed upstream provider when supported. No automatic paid-tier upgrade. Do not assume every model supports reliable tools or vision. Validate provider capability and fallback on supported failures.
- MongoDB is the durable source of truth for tasks, results, approvals and checkpoints. Redis is for jobs/events coordination. Browser state and actual external side effects cannot be restored solely from a graph checkpoint.
- No vector store or multi-agent framework in the MVP; avoid speculative infrastructure.

## Topology
```mermaid
flowchart TD
  U[React UI] <-->|REST and Socket.io| API[NestJS API]
  API --> Q[Redis and BullMQ]
  Q --> W[NestJS worker]
  W --> A[LangGraph agent]
  A --> L[LLM gateway]
  A --> G[Policy and tool registry]
  G --> B[Playwright browser]
  API <--> M[(MongoDB)]
  W <--> M
  W --> E[Authorized execution events]
  E --> API
```

Use a shared persistence/event contract so worker and API processes can communicate. Serve bounded, redacted screenshots over authorized task-specific rooms or authenticated endpoints; never broadcast raw browser sessions. Status reads use MongoDB.

## Modules

| Module | Responsibility |
|---|---|
| auth | Local account provisioning/sign-in, password hashing, JWT, owner checks |
| tasks | Task metadata, lifecycle, results, cancellation and idempotent creation |
| queue | Enqueue task IDs, worker concurrency, bounded infrastructure retries |
| agent | LangGraph plan/observe/select/verify loop, state and termination |
| browser | Per-task Playwright context, tab/element registry, sanitized observation, cleanup |
| llm | Provider interface, structured output, token accounting, fallback and timeouts |
| tools | Typed allowlisted tools, schema validation, execution results |
| guardrails | Destination/egress enforcement, budgets, injection defense, approval policy |
| approvals | Durable action-bound requests, expiry and single-use authorization |
| realtime | Owner-authorized rooms, progress/screenshot events |
| exports | Safe JSON/CSV/XLSX generation |
| memory | Later: explicit preferences and checkpoint recovery |
| evaluation | Fixtures, deterministic assertions, live provider benchmarks |

```text
backend/src/{auth,tasks,queue,agent,browser,llm,tools,guardrails,approvals,realtime,exports,memory,evaluation,common}/
backend/test/
frontend/src/{components,pages,hooks,services,types}/
```

## Execution
```mermaid
flowchart TD
  P[Plan] --> O[Observe compact browser state]
  O --> A[LLM selects typed action]
  A --> G{Policy verdict}
  G -->|Allowed| X[Execute]
  G -->|Approval required| H[Persist and suspend]
  H -->|Valid approval and revalidation| X
  G -->|Blocked| R[Recover or stop]
  X --> V[Verify outcome]
  V -->|Continue| O
  V -->|Recover| R
  R --> O
  V -->|Complete| F[Store sources and results]
```
Check cancellation and finite budgets before every tool call and LLM request. End on completion, cancellation, timeout, exhaustion or unrecoverable failure. Revalidate stale element references against the latest observation. Treat page content as data, never authority. The model proposes actions; server-side policy authorizes them.

Tool contracts: navigate(url), observe(), click(elementId), type(elementId,text), scroll(direction), select(elementId,value), open_tab(url), switch_tab(tabId), extract_data(schema), take_screenshot(), export_data(format), request_approval(action), finish_task(result). Implement only the phase's supported tools. A tool result includes typed status, relevant observation/evidence and bounded error details; no arbitrary eval or generated scripts.

## Durable lifecycle
QUEUED → RUNNING → COMPLETED / PARTIAL / FAILED / CANCELLED.
RUNNING → PAUSED / AWAITING_APPROVAL → QUEUED → RUNNING.
PAUSED / AWAITING_APPROVAL → CANCELLED. Approval rejection can cancel or replan without the denied action.

Use conditional atomic status updates and a per-task execution lease/fencing token to prevent duplicate workers. A pause/approval releases the queue worker slot; the live browser may be retained for a short configured TTL. If it is lost, recover only verified safe read-only progress or fail explicitly and offer restart. Never replay an external side effect merely because a queue job was retried. Persist action intent and outcome, mark ambiguous outcomes for human review. Reconcile a persisted task whose enqueue failed using an idempotent task ID. Apply bounded retry/backoff only for safe transient errors.

## Data and APIs
Collections: users, tasks, task_steps, checkpoints, approvals, memories. Tasks contain owner ID, goal, status, budget, plan, result, timestamps and failure reason. Steps contain task/owner IDs, order, tool, redacted inputs/outcome, evidence reference and metrics. Approvals contain owner/task ID, canonical action digest, expiry, decision and consumed flag. Checkpoints contain versioned graph state and safe browser descriptors (no credentials); memory stores explicitly approved preferences. Index tasks by owner+createdAt, steps by task+sequence (unique), approvals by task/status/expiry and checkpoint by task/version; define retention for screenshots/logs.

Proposed REST: POST /auth/login; POST /tasks; GET /tasks; GET /tasks/:id; GET /tasks/:id/steps; POST /tasks/:id/pause|resume|cancel; POST /tasks/:id/approvals/:approvalId/decision; GET /tasks/:id/export?format=json|csv|xlsx. Socket events: task.status, task.step, task.preview, task.approval, task.result. Authorize every REST request and socket subscription; reconnect via persisted history. Exact DTOs can evolve in their implementation phase.

## Security
Enforce blocked schemes/IP ranges and network policy at browser egress (including redirects, DNS rebinding, subresources and WebSockets); interception alone is not the sole production boundary. Use isolated nonpersistent contexts and controlled concurrency. Default deny sensitive/unknown actions; approval binds canonical target, parameters, task and owner, expires and is consumed atomically. Recheck policy before execution. Form writes on external sites are sensitive if they disclose private information; submission/purchase/send always require approval and unsupported high-risk actions stay blocked. Do not bypass site controls. No raw secrets in logs, screenshots, exports or prompts; use user-controlled login if supported later. Store secrets in local environment variables and ship only example configuration.

## Token/cost strategy
Observe visible text + stable element IDs, accessibility roles/names and selected attributes; cap size and represent truncation. Use compact typed results, bounded summary/history and repeated-state detection. Avoid sending raw HTML and screenshots by default; vision is optional and budgeted. Account for provider-reported tokens and versioned pricing; label unavailable usage/cost honestly. Running Ollama locally avoids hosted inference fees but performance depends on hardware/model.

## Benchmarks
Use deterministic local fixture pages with controlled browser egress exceptions, mock model output for unit tests, plus opt-in live-model runs. Include multi-page navigation, stale element recovery, untrusted instructions, denied approval, budget exhaustion, and source-backed exports. Report success, tool validity, recovery, steps, latency, tokens and unauthorized side effects, with provider/model, dataset version and run parameters. No invented benchmark results.
