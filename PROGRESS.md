# Navigent — Progress

## Current state
- Status: P01 implemented and verified.
- Next phase: P02 — Browser observation, tools and safety.
- Repository: shouryasinghrathore/Navigent.
- Scope: local-first single browser agent, frontend goal input and live execution, safety controls and measurable evaluations.
- Runtime: Node.js 22, NestJS health API and a fixture-only Playwright service.

## Phase tracker

| Phase | Status |
|---|---|
| P01 Scaffold and browser foundation | Complete |
| P02 Browser observation, tools and safety | Not started |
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
P01 added validated startup configuration, `GET /health`, and a fixture runner with one active run, bounded observation and isolated Chromium cleanup. Next: implement P02 from tasks.md, including browser tool validation and navigation/egress controls before external navigation.

## Test and benchmark log
P01 verified on macOS arm64 with Node.js 22.17.0. Run commands from `backend/`.

- `npm ci --offline --cache /private/tmp/navigent-npm-cache` and `npm run build` passed.
- `npx --no-install playwright install chromium` and `npm test` passed with `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/navigent-playwright`. All seven tests passed, including loopback HTTP, two real Chromium runs with cleanup, and simulated setup failure, timeout and shutdown. The full suite required loopback and Chromium process access. The default sandbox blocked the HTTP listener.
- `PORT=0 node dist/main.js` exited with status 1 and reported the invalid configuration key.
- P01 review restricted Chromium's inherited environment, assigned shutdown signals to Nest and made browser closure dispose the fixture context directly. The build and all seven tests passed again. The real-browser suite left zero new Chromium processes and zero Playwright entries in its dedicated temporary directory.
- No benchmarks run.

## Blockers
None known. Local model, system dependencies and runtime capabilities will be verified during the relevant phases.
