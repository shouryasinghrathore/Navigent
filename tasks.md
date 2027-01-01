# Navigent — Development Tasks

Implement one phase at a time. Each phase must build, pass relevant tests and update PROGRESS.md before advancing. Requirements references are in requirements.md.

| Phase | Deliverable | Acceptance gate |
|---|---|---|
| P01 | Scaffold NestJS/TypeScript; health endpoint, config validation, local Playwright browser module; basic fixture page and bounded browser lifecycle | Build + unit/HTTP tests; open/observe/close fixture browser with no leaks |
| P02 | DOM/accessibility observation, element IDs, typed browser tools and allowlisted navigation/egress, tab isolation, timeouts | Fixture click/type/scroll/select/tab tests; block unsafe targets and stale references |
| P03 | LLM provider interface, OpenRouter primary + Groq fallback and optional Ollama adapter, Zod action schemas, bounded timeout/fallback, usage counters | Mock provider contract and fallback tests; opt-in OpenRouter smoke test and optional local model test; reject invalid actions |
| P04 | Single LangGraph agent loop, plan/observe/act/verify, state, finite budgets and recovery | Complete read-only fixture task dynamically; stop on invalid actions, repeated state, failure and cancellation |
| P05 | MongoDB task/step persistence, auth and ownership, Redis/BullMQ worker, lifecycle, idempotency, events | API creates task and returns ID; worker completes it; two-user isolation and duplicate/cancel tests |
| P06 | Human approval, sensitive-action policy, pause/resume/cancel, durable suspension and safety checks | No denied/expired/replayed/unapproved side effects; safe resume revalidates state; adversarial fixture tests |
| P07 | Structured extraction with provenance, JSON/CSV/XLSX exports, primary career demo | Verified fixture results exported correctly, formula injection escaped; partial results labeled |
| P08 | Minimal React frontend, sign-in, goal input, live Socket.io activity/preview, task history, controls, approval and exports | Full UI-to-worker flow; authorized rooms, reconnection and responsive layout |
| P09 | Automated evaluation harness and MVP hardening | Versioned fixture benchmark, opt-in live run, documented actual metrics, security and failure tests; README quick start |
| P10 | Advanced durable checkpoint recovery and explicit preference memory | Safe restart and checkpoint tests; no duplicate side effects; preference consent and deletion |
| P11 | Optional vision fallback and scheduled recurring tasks | Vision budget/capability tests; schedule authorization, deduplication and cancellation |
| P12 | Docker deployment, integration tests, README, demo and resume evidence | Reproducible local stack, production-safe config/egress policy, benchmark report and verified demo |

## Phase policy
P01–P09 form the MVP; start with controlled, read-only fixtures. Implement safety checks before live external navigation and sensitive tools before enabling them. P10–P12 extend and package the project. Docker Compose may be added earlier as needed for MongoDB/Redis. P12 finalizes deployment; production exposure requires verified security, resource quotas and secrets management. Multi-agent work is out of scope unless benchmark evidence justifies a new phase.

## Definition of done for each phase
- Implement only the selected phase and its necessary dependencies.
- Add focused positive/negative tests, including applicable security and failure cases.
- Run relevant tests and build/typecheck. Record actual commands/results or explain any unverified check.
- Update PROGRESS.md with completed deliverables, decisions, blockers and next phase.
- Keep docs in sync if a requirement or architectural decision changes. Do not mark future phases complete.
- Do not commit/push automatically unless requested.

## Codex prompt pattern
```text
Implement PXX from tasks.md. Read AGENTS.md, PROGRESS.md and only the relevant requirements/architecture sections. Inspect relevant files; preserve other behavior. Implement the smallest maintainable solution, add focused tests, run relevant checks, update PROGRESS.md. Report changes, test results and remaining risks. Stop after PXX.
```
