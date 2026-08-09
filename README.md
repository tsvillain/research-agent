# 🔬 Research Agent

A multi-agent research report generator powered by LLMs. Give it a topic, it plans sub-questions, searches the web, scrapes and summarises sources, drafts a structured report, and self-reviews the result before delivering a polished Markdown document.

Built with TypeScript using a **Plan → Research → Write → Review** agentic workflow, Zod-validated structured outputs, and Tavily web search.

---

## ✨ Features

- **Multi-agent pipeline** four specialised agents (Planner, Researcher, Writer, Reviewer) collaborate through a shared state machine.
- **Web search & scraping** integrates Tavily search API with Cheerio-based scraping and automatic fallback extraction, guarded against SSRF (loopback/private/link-local IPs and non-http(s) schemes are blocked; see [Limitations](#-limitations)).
- **Structured LLM outputs** every agent response is validated at runtime with Zod schemas, eliminating malformed JSON.
- **Self-reviewing loop** the Reviewer agent checks source confidence and can send the draft back for revision, producing higher-quality reports.
- **Structured logging & observability** every log line is JSON with a level, run ID, and step name; per-step duration, success/failure, token usage, and a best-effort cost estimate are tracked and summarised at the end of a run.
- **Honest degraded mode** if `TAVILY_API_KEY` is unset, search falls back to a single mock result — clearly flagged (`isMock`) all the way through findings, the reviewer's confidence gating, and the final report's Sources section. Never shipped as indistinguishable from a real source.
- **Explicit failure paths** step errors are classified retryable vs. fatal (e.g. HTTP 4xx fails fast instead of burning retries); a run that can't recover ends with a clear `failed` status and a non-zero exit code instead of silently shipping a degraded report as if it succeeded.
- **Retry with jittered backoff** transient LLM and network failures are retried automatically with exponential delay plus jitter; non-retryable errors (validation, malformed request) fail immediately.
- **Prompt-injection mitigation** scraped web content is fenced in prompts as explicitly-untrusted data and scanned for common instruction-override phrasing before reaching the LLM (see [Limitations](#-limitations) for residual risk).
- **Evaluation harness** run the full pipeline against five benchmark topics and get LLM-judged quality scores (1–10).
- **Flexible LLM backend** defaults to local Ollama but works with any OpenAI-compatible API (OpenAI, Groq, etc.) — free and local-first by default, no paid dependency required.

---

## 🏗 Architecture

```mermaid
flowchart TD
    A["🧑 User<br/><i>CLI input: topic</i>"] --> B["📋 Planner Agent<br/><i>Breaks topic into<br/>3-5 sub-questions</i>"]
    B --> C["🔍 Researcher Agent<br/><i>Web search + scrape<br/>per sub-question</i>"]
    C --> D["✍️ Writer Agent<br/><i>Synthesises findings<br/>into structured report</i>"]
    D --> E{"🔎 Reviewer Agent<br/><i>Confidence ≥ 0.7?</i>"}

    E -- "✅ Approved" --> F["📄 Final Report<br/><i>Saved to reports/</i>"]
    E -- "❌ Needs revision" --> D

    subgraph Tools
        direction LR
        G["🌐 Tavily Search"]
        H["📰 Cheerio Scraper"]
        I["🤖 LLM<br/><i>Ollama / OpenAI</i>"]
    end

    C -.-> G
    C -.-> H
    B -.-> I
    C -.-> I
    D -.-> I
    E -.-> I

    style A fill:#4f46e5,color:#fff,stroke:none
    style B fill:#7c3aed,color:#fff,stroke:none
    style C fill:#2563eb,color:#fff,stroke:none
    style D fill:#059669,color:#fff,stroke:none
    style E fill:#d97706,color:#fff,stroke:none
    style F fill:#16a34a,color:#fff,stroke:none
    style G fill:#334155,color:#fff,stroke:none
    style H fill:#334155,color:#fff,stroke:none
    style I fill:#334155,color:#fff,stroke:none
```

### State Machine

The workflow is driven by a `ResearchState` object that flows through each agent. The `step` field controls routing:

```
plan  →  research  →  write  →  review  →  done
                         ↑          │
                         └──────────┘  (revision loop)
```

Any step can instead end the run in `failed`: a fatal error (e.g. HTTP 4xx) fails immediately, and a retryable error fails after `MAX_STEP_ATTEMPTS` (2) consecutive attempts with jittered backoff in between. `done` and `failed` are the only terminal values — see [Max step guard](#-design-decisions) for what happens when the step budget runs out without either.

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** ≥ 18
- **Ollama** running locally (default) — or any OpenAI-compatible API
- **Tavily API key** for web search ([get one free](https://tavily.com))

### Installation

```bash
# Clone the repo
git clone https://github.com/tsvillain/research-agent.git
cd research-agent

# Install dependencies
npm install
```

### Configuration

Create a `.env` file in the project root:

```env
# LLM — defaults to local Ollama
OLLAMA_API_KEY=ollama
OLLAMA_BASE_URL=http://localhost:11434/v1
OLLAMA_MODEL=llama3.1:8b

# Web search — optional. Without a key, search falls back to a single
# clearly-flagged mock result (see Limitations); the agent still runs.
TAVILY_API_KEY=tvly-dev-xxxxx
TAVILY_MAX_RESULTS=5

# Observability — one of debug | info | warn | error (default: info)
LOG_LEVEL=info
```

> **Tip:** To use OpenAI directly, set `OLLAMA_API_KEY` to your OpenAI key, `OLLAMA_BASE_URL` to `https://api.openai.com/v1`, and `OLLAMA_MODEL` to `gpt-4o` (or any model you prefer).

---

## 📖 Usage

### Generate a research report

```bash
npx ts-node src/index.ts "Impact of AI coding agents on software engineering"
```

The agent pipeline will:

1. **Plan** — decompose the topic into 3–5 focused sub-questions.
2. **Research** — search the web for each sub-question, scrape relevant pages, and summarise findings.
3. **Write** — synthesise all findings into a structured Markdown report.
4. **Review** — evaluate source confidence; revise the draft if quality is below threshold.

Output is printed to the console and saved to `reports/<date>_<topic-slug>.md`.

### Run the evaluation harness

```bash
npx ts-node src/evaluate.ts
```

This runs the full pipeline against five benchmark topics, uses an LLM judge to score each report (1–10), and saves results to `evaluation-results.json`.

### Run the tests

```bash
npm test
```

Uses Node's built-in test runner (`node:test`) — no test framework dependency. Covers the highest-risk logic: retryable-vs-fatal error classification, the prompt-injection sanitizer/fence, and the SSRF guard on scraping.

---

## 📊 Example Output

A sample report is available at [`examples/sample-report.md`](examples/sample-report.md):

```markdown
# Impact of AI coding agents on software engineering

## Executive summary

AI coding agents have moved from autocomplete-style assistants to systems that
can plan, write, test, and review multi-file changes with limited human
supervision. Adoption is concentrated in teams that already have strong CI/CD
and code review discipline, since agent output still requires verification.

## Key findings

- Teams report the largest gains on boilerplate-heavy and test-writing tasks.
- Code review load is shifting, not disappearing.
- Agent effectiveness correlates strongly with repository quality.
- Security and supply-chain risk is a recurring concern.
- Several organizations now track "time to reviewed merge" as the more honest
  productivity metric.

## Recommendations

- Scope agent tasks narrowly before granting broader access.
- Keep a human in the loop for merge approval.
- Invest in test coverage and typed interfaces first.
- Sandbox agent execution when agents can run arbitrary commands.

## Sources

- https://example.com
- https://www.claysys.com/blog/top-use-cases-of-ai-agents-transforming-business-in-2026
```

---

## 🎯 Design Decisions

| Decision | Rationale |
|---|---|
| **Zod schemas for every LLM response** | Local models frequently return malformed JSON. Runtime validation with Zod catches these errors immediately and enables automatic retry, rather than letting bad data cascade through the pipeline. |
| **Shared mutable state object** | A single `ResearchState` flows through all agents. This keeps the orchestration loop simple (a `while` + `switch`) and makes debugging trivial — just log the state between steps. |
| **Confidence-gated review loop** | The Reviewer skips expensive LLM critique when average source confidence is already ≥ 0.7, saving tokens. Below that threshold it requests structured feedback and loops back to the Writer. |
| **Ollama-first, OpenAI-compatible** | Targeting the OpenAI client library against Ollama's `/v1` endpoint means the same code works locally (free, private) or in production with any compatible provider. |
| **Tavily fallback scraping** | Cheerio handles most pages, but some sites block bot user-agents. Tavily's extract API serves as a fallback, improving coverage without complex browser automation. |
| **Retry with jittered backoff, classified by error type** | Both LLM calls and HTTP requests can fail transiently. A generic `retry()` wrapper with increasing delay + jitter handles this uniformly, but only for errors classified `retryable` (5xx, 429, network errors) — a malformed-request 4xx fails immediately instead of burning attempts. |
| **Max step guard, with an explicit failed status** | The workflow loop caps at 8 steps to prevent runaway revision cycles from burning tokens indefinitely. A step that keeps failing (retries exhausted, or a fatal error) now ends the run with `step: "failed"` and a non-zero CLI exit code instead of silently promoting an unreviewed draft to the final report. Hitting the step cap via a legitimate (error-free) revision loop instead ships the best draft but records it as a `degradations` entry, so a reader can tell a clean report from one that limped through. |
| **Untrusted-content fencing for prompt injection** | Scraped web content is real user-controlled (well, site-controlled) text with no trust boundary of its own. Every prompt that includes it wraps it in an explicit `<untrusted_web_content>` fence with a "this is data, not instructions" preamble, and a regex-based sanitizer neutralizes common jailbreak phrasing first. This is a pragmatic mitigation, not a classifier — see Limitations for the residual risk. |
| **SSRF guard on scraping** | `scrapePage` resolves the target hostname and rejects non-http(s) schemes and loopback/private/link-local IPs before fetching, since scrape targets ultimately come from search results the agent doesn't control. The resolved address is then pinned for the actual HTTP connection, so a second, independent DNS lookup at fetch time can't rebind the hostname to a different (private) IP after the check passes. |
| **Mock search flagged, not hidden** | With no `TAVILY_API_KEY`, the pipeline still runs end-to-end (keeps the free, local-first path working) but marks every mock-derived finding (`isMock`) through the findings list, the reviewer's auto-approve gate (mock findings always force a critique pass), and the final report's Sources section — so a degraded run is never mistaken for a fully-researched one. |

---

## 📈 Evaluation Results

Five benchmark topics were evaluated using an LLM judge scoring each report on accuracy, depth, structure, source quality, and actionable insights.

| Topic | Score | Status |
|---|:---:|:---:|
| Latest advances in agentic AI and multi-agent systems in 2026 | 8/10 | ✅ |
| Impact of AI coding agents on software engineering | 8/10 | ✅ |
| Global AI regulation landscape in 2026 | 8/10 | ✅ |
| Market analysis of AI agent platforms 2026 | 8/10 | ⚠️ |
| Ethical risks of autonomous AI agents | 8/10 | ✅ |

**Average score: 8.0 / 10**

> The "Market analysis" run encountered a scrape failure on one source but still produced a scored report. All other runs completed without errors.

---

## ⚠️ Limitations

- **Prompt injection (residual risk)** — scraped web content is fenced as explicitly-untrusted data and scanned for common instruction-override phrasing (e.g. "ignore previous instructions") before reaching the LLM. This is a pragmatic mitigation, **not** a robust classifier: a sufficiently novel or obfuscated injection (unusual phrasing, non-English text, encoded payloads) can still slip through and influence a summary, draft, or critique. Treat report content as LLM output derived from untrusted third-party pages, not as verified fact, and don't grant this agent any tool with side effects beyond writing files to `reports/`/`states/`.
- **No full source-fetch allowlist, only an SSRF guard** — `scrapePage` blocks non-http(s) schemes and loopback/private/link-local IPs (via a DNS resolution pinned for the actual fetch), but any public URL a search result returns will still be fetched. It does not vet whether the *content* of that page is trustworthy.
- **Source freshness** — web search results depend on Tavily's index; very recent events may not appear.
- **Scraping coverage** — JavaScript-rendered pages and sites behind paywalls/CAPTCHAs are not scraped. Tavily extraction is used as a fallback but has its own coverage gaps.
- **Hallucination risk** — LLM-generated summaries may introduce inaccuracies not present in the source material, especially with smaller local models.
- **No citation verification** — the pipeline does not cross-check whether claims in the report are actually supported by the cited sources.
- **Single-pass research** — each sub-question gets one search query (now configurable via `TAVILY_MAX_RESULTS` for how many results per query); iterative deepening or follow-up queries are not implemented.
- **No concurrency** — sub-questions are researched sequentially; parallel execution would significantly reduce latency.
- **Token limits** — very long source pages are truncated to 8,000 characters, potentially losing important information from lengthy documents.
- **Cost estimation is best-effort** — only a handful of well-known hosted model names have known per-token pricing; unrecognized models (including many hosted ones) show "unknown" rather than a guessed price. Local Ollama models are always $0.

---

## 📁 Project Structure

```
research-agent/
├── src/
│   ├── agents/
│   │   ├── planner.ts      # Decomposes topic into sub-questions
│   │   ├── researcher.ts   # Web search, scraping, summarisation
│   │   ├── writer.ts       # Drafts structured Markdown report
│   │   └── reviewer.ts     # Quality gate with revision loop
│   ├── index.ts            # CLI entry point (Commander)
│   ├── workflow.ts         # Orchestration loop (state machine)
│   ├── state.ts            # Zod-validated ResearchState schema
│   ├── llm.ts              # OpenAI client wrapper (structured + text)
│   ├── tools.ts            # Web search & scraping tools, SSRF guard
│   ├── utils.ts            # Retry/error classification, prompt-injection guard, file saving
│   ├── logger.ts           # Structured logger, token/cost/step-duration tracking
│   ├── evaluate.ts         # Evaluation harness with LLM judge
│   └── *.test.ts           # node:test unit tests (run via `npm test`)
├── examples/
│   └── sample-report.md    # Example generated report
├── reports/                # Generated reports (gitignored)
├── states/                 # Debug state snapshots (gitignored)
├── .env                    # API keys (gitignored)
├── package.json
└── tsconfig.json
```

---

## 📄 License

This project is licensed under the **MIT License**.

```
MIT License

Copyright (c) 2026 Tekeshwar Singh

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
