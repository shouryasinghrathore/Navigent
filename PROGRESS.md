# Navigent — Progress

## Current state
- Status: P02 implemented and verified.
- Next phase: P03 — LLM integration.
- Repository: shouryasinghrathore/Navigent.
- Scope: local-first single browser agent, frontend goal input and live execution, safety controls and measurable evaluations.
- Runtime: Node.js 22, NestJS health API and a fixture-only Playwright service with validated browser tools.

## Phase tracker

| Phase | Status |
|---|---|
| P01 Scaffold and browser foundation | Complete |
| P02 Browser observation, tools and safety | Complete |
| P03 LLM integration | Not started |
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
- OpenRouter primary, Groq fallback, Ollama optional local mode. Model IDs are configurable; exact models will be selected during P03.
- MongoDB durable state; Redis/BullMQ background processing; Socket.io updates.
- Start with controlled fixtures; add external navigation only when egress and policy enforcement are verified.
- Keep phase prompts small and benchmark actual performance.

## Handoff
P02 added compact fixture observations, stale-safe element references, validated browser actions, and up to four tabs in one offline Chromium context. Network requests are denied by default and only exact synthetic HTTPS fixture navigations are fulfilled locally. P03 adds provider adapters and structured model output. Live browsing requires a separately verified network-layer egress boundary.

## Test and benchmark log
P01 verified on macOS arm64 with Node.js 22.17.0. Run commands from `backend/`.

- `npm ci --offline --cache /private/tmp/navigent-npm-cache` and `npm run build` passed.
- `npx --no-install playwright install chromium` and `npm test` passed with `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/navigent-playwright`. All seven tests passed, including loopback HTTP, two real Chromium runs with cleanup, and simulated setup failure, timeout and shutdown. The full suite required loopback and Chromium process access. The default sandbox blocked the HTTP listener.
- `PORT=0 node dist/main.js` exited with status 1 and reported the invalid configuration key.
- P01 review restricted Chromium's inherited environment, assigned shutdown signals to Nest and made browser closure dispose the fixture context directly. The build and all seven tests passed again. The real-browser suite left zero new Chromium processes and zero Playwright entries in its dedicated temporary directory.
- P02 verified on macOS arm64 with Node.js 22.17.0. From `backend/`, `npm run build` and `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/navigent-playwright npm test` passed. All 12 tests passed, including P01 regressions, the real Chromium tool workflow, stale references, blocked requests with zero loopback hits, timeouts, and cleanup. The full suite required access to loopback and Chromium processes outside the default sandbox. No Playwright entries remained in the dedicated test temporary directory.
- No benchmarks run.

## Blockers
None known. Local model, system dependencies and runtime capabilities will be verified during the relevant phases.
