# Navigent — Progress

## Current state
- Status: P03 implemented and verified with mocked providers.
- Next phase: P04 — Agent loop and recovery.
- Repository: shouryasinghrathore/Navigent.
- Scope: local-first single browser agent, frontend goal input and live execution, safety controls and measurable evaluations.
- Runtime: Node.js 22, NestJS health API and a fixture-only Playwright service with validated browser tools.

## Phase tracker

| Phase | Status |
|---|---|
| P01 Scaffold and browser foundation | Complete |
| P02 Browser observation, tools and safety | Complete |
| P03 LLM integration | Complete |
| P04 Agent loop and recovery | Not started |
| P05 Persistence, auth and task worker | Not started |
| P06 Approval and execution controls | Not started |
| P07 Extraction and exports | Not started |
| P08 Frontend and realtime preview | Not started |
| P09 Evaluation and MVP hardening | Not started |
| P10 Checkpoint recovery and memory | Not started |
| P11 Vision and scheduling | Not started |
| P12 Docker deployment and final demo | Not started |

## Decisions
- TypeScript throughout; NestJS modular monolith + React UI.
- Playwright + LangGraph.js single-agent workflow.
- OpenRouter primary, optional Groq fallback, and Ollama in explicit local mode. Default model IDs are `openrouter/free` and `openai/gpt-oss-120b`. Ollama requires an installed, tool-capable model.
- MongoDB durable state; Redis/BullMQ background processing; Socket.io updates.
- Start with controlled fixtures; add external navigation only when egress and policy enforcement are verified.
- Keep phase prompts small and benchmark actual performance.

## Handoff
P03 added an internal LLM service that proposes one Zod-validated P02 action, with bounded provider retries, fallback, and per-attempt usage. See `backend/.env.example` for configuration. Groq requires an explicitly enabled Free-plan key, and local mode requires an Ollama daemon with cloud features disabled. P04 adds the execution loop for controlled fixtures. Live browsing requires a separately verified network-layer egress boundary.

## Test and benchmark log
P01 verified on macOS arm64 with Node.js 22.17.0. Run commands from `backend/`.

- `npm ci --offline --cache /private/tmp/navigent-npm-cache` and `npm run build` passed.
- `npx --no-install playwright install chromium` and `npm test` passed with `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/navigent-playwright`. All seven tests passed, including loopback HTTP, two real Chromium runs with cleanup, and simulated setup failure, timeout and shutdown. The full suite required loopback and Chromium process access. The default sandbox blocked the HTTP listener.
- `PORT=0 node dist/main.js` exited with status 1 and reported the invalid configuration key.
- P01 review restricted Chromium's inherited environment, assigned shutdown signals to Nest and made browser closure dispose the fixture context directly. The build and all seven tests passed again. The real-browser suite left zero new Chromium processes and zero Playwright entries in its dedicated temporary directory.
- P02 verified on macOS arm64 with Node.js 22.17.0. From `backend/`, `npm run build` and `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/navigent-playwright npm test` passed. All 12 tests passed, including P01 regressions, the real Chromium tool workflow, stale references, blocked requests with zero loopback hits, timeouts, and cleanup. The full suite required access to loopback and Chromium processes outside the default sandbox. No Playwright entries remained in the dedicated test temporary directory.
- P03 verified on macOS arm64 with Node.js 22.17.0. From `backend/`, `npm run build` and `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/navigent-playwright npm test` passed with Chromium and loopback access. Twenty tests passed, including all P01/P02 regressions. Two live smoke tests were skipped. Set `LLM_SMOKE_OPENROUTER=1` with a free OpenRouter configuration or `LLM_SMOKE_OLLAMA=1` with a local-only Ollama configuration to exercise the respective provider.
- P03 review added handling for in-band OpenRouter errors, preserved terminal HTTP status through stalled bodies, disabled paid OpenRouter plugins per request, and protected proposals and usage metadata from credential echoes. Truncated replies and reported nonzero OpenRouter costs stop the proposal, with reported usage retained. Paid OpenRouter plugins must also be disabled in account settings when overrides are locked. On Node.js 22.17.0, the build passed, all 12 mocked provider tests passed, and the full suite passed 24 tests with two opt-in live smoke tests skipped.
- No benchmarks run.

## Blockers
None known. Local model, system dependencies and runtime capabilities will be verified during the relevant phases.
