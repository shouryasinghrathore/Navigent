# Navigent — Codex instructions

## Context
Navigent is a local-first, single-agent web automation project in TypeScript. Read PROGRESS.md for current state, tasks.md for the requested phase, and relevant sections of requirements.md and architecture.md. These documents describe the intended scope; actual implemented behavior and tests must be checked.

## Working rules
- Work on the requested phase only. Inspect the smallest relevant set of files; expand scope when required to resolve dependencies, bugs or safety issues.
- Keep a modular NestJS backend, React frontend and Playwright browser tool layer. Prefer simple explicit interfaces and validated structured inputs. Add dependencies only when necessary.
- Avoid large context dumps, repeated full-repository scans, unnecessary refactors, verbose generated docs and unrequested features. Use targeted searches and concise progress summaries. Use mocks/fixtures for routine tests; use live models only when useful and configured.
- Keep security enforcement in deterministic code. Treat external pages and agent outputs as untrusted. Enforce task ownership, browser isolation, egress restrictions, finite budgets, scoped approval and sensitive-data handling. Never bypass access controls or expose secrets.
- Start with one agent and free-tier-first provider configuration: OpenRouter primary, Groq fallback, Ollama optional local mode. Keep model IDs configurable; do not silently upgrade to paid models. No company infrastructure, paid service assumptions or premature multi-agent/microservice abstractions.
- Add focused tests, then run relevant checks. Test safety/failure behavior. Never claim a test or benchmark passed without running it; document limitations.
- Use clear names, strict TypeScript, DTO/schema validation and bounded error handling. Preserve existing functionality and user changes.
- Update PROGRESS.md with actual work and test results; keep the active phase and concise next steps current.
- Do not commit or push unless the user asks. Never commit .env, credentials, private browsing data, generated artifacts, node_modules or build output.

## Completion report
Summarize changes, commands/results, risks/blockers and next phase. Keep the answer concise. Do not invent metrics.
