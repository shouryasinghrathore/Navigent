# Navigent — Requirements

## Product goal
Navigent is an autonomous web AI agent. A user describes a goal in natural language, watches the agent navigate supported websites, and receives verified structured results. The project demonstrates agentic AI engineering in TypeScript.

Primary demo: Find up to 10 Node.js developer jobs in Pune requiring 2–4 years of experience, and export company, title, location, experience, source URL and evidence to Excel. Missing fields must be marked unknown. Report partial results honestly; do not invent jobs or bypass access restrictions.

## Functional requirements

| ID | Requirement | Release |
|---|---|---|
| FR01 | Accept a bounded natural-language goal through the frontend/API. | MVP |
| FR02 | Create a task plan and revise it from browser observations. | MVP |
| FR03 | Navigate, observe, click, type, scroll and select via validated Playwright tools. | MVP |
| FR04 | Dynamically choose actions and verify their results until completion or a budget limit. | MVP |
| FR05 | Recover from stale elements, transient failures and changed page layouts within retry limits. | MVP |
| FR06 | Support multiple tabs within one isolated browser context. | MVP |
| FR07 | Stream sanitized browser screenshots and execution events. | MVP |
| FR08 | Show task status, action history and execution progress. | MVP |
| FR09 | Pause, resume and cancel tasks. | MVP |
| FR10 | Require explicit approval for sensitive actions, including external submissions, sending messages, purchases and disclosing private data; block unsupported actions. | MVP |
| FR11 | Extract source-backed structured results. | MVP |
| FR12 | Export JSON, CSV and XLSX. | MVP |
| FR13 | Persist task history and results; enforce ownership. | MVP |
| FR14 | Persist execution checkpoints and resume interrupted tasks when browser state can be safely restored and verified. | Later |
| FR15 | Remember user-approved preferences with view/edit/delete controls. | Later |
| FR16 | Use optional screenshot-based vision fallback when DOM observation is insufficient. | Later |
| FR17 | Schedule approved, recurring tasks with ownership checks and fresh approval for sensitive actions. | Later |
| FR18 | Use OpenRouter as the primary LLM provider, Groq as configured fallback and Ollama as an optional local provider; apply timeouts and bounded fallback. | MVP |
| FR19 | Authenticate users; protect task, export, screenshot, approval and event access by owner. | MVP |

## Non-functional requirements

| ID | Requirement |
|---|---|
| NFR01 | Compact browser observations and bounded context/history; record token usage when available. |
| NFR02 | Bound time, actions, output size, retries, concurrency and loop detection. |
| NFR03 | Validate input, model output and tool arguments; handle cancellation and failures predictably. |
| NFR04 | Treat website content and model instructions derived from it as untrusted; enforce authorization in code. |
| NFR05 | Isolate browser contexts, task state and user data; deny cross-tenant access. |
| NFR06 | Record elapsed time, actions, recovery, provider usage and estimated cost when known. |
| NFR07 | Do not commit secrets, capture passwords/payment details or log sensitive content. Protect stored artifacts and define cleanup/retention. |
| NFR08 | Maintain modular NestJS/TypeScript code and a small React UI. |
| NFR09 | Local development, free-tier-first; use personal resources and configurable providers with OpenRouter as the default. |
| NFR10 | Automated unit/integration/end-to-end tests, reproducible evaluation and Docker deployment. |
| NFR11 | Permit only approved HTTP(S) destinations; block localhost/private/link-local/internal networks, unsafe schemes, downloads by default and redirect/subresource bypasses. Test with a controlled fixture exception that cannot be enabled in production. |
| NFR12 | Respect site access restrictions, rate limits and user authorization; do not solve CAPTCHAs or evade access controls. |

## MVP acceptance criteria
- A signed-in user creates a task, gets an ID immediately and sees a live status/history view.
- On controlled test sites, the agent chooses tools from observations, completes a multi-step task and returns verified results without site-specific navigation scripts.
- Failed actions trigger bounded recovery; repeated failures, cancellation and budgets have terminal outcomes.
- Sensitive actions cannot execute without valid task-specific approval for the exact action; rejected or stale approvals cannot execute. Unknown/high-risk actions default to blocked.
- Two users cannot read or control each other's task, browser preview, approval or export.
- Results have source URLs and provenance, with explicit partial/failed status when evidence is insufficient.
- Demo supports authorized public career pages; blocked or unavailable sites are recorded as limitations. Controlled fixtures provide repeatable tests.
- JSON, CSV and XLSX downloads match results; spreadsheet formula-like values are escaped.
- Evaluation reports actual results on a versioned benchmark, including task success, tool accuracy, recovery rate, steps, latency, tokens/cost where available, and unauthorized actions.

## Scope
Start with one agent, local development on Apple silicon, Node.js/TypeScript, minimal dependencies and a free-tier OpenRouter model where suitable. Ollama is optional. No vector DB, Kafka, Kubernetes or microservices required. Avoid generic desktop control, native mobile apps, CAPTCHA bypass, autonomous financial transactions, and arbitrary JavaScript execution. Multi-agent orchestration is an optional future extension only if justified by evaluation. No guaranteed support for every website or model.
