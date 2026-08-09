# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

- Build: `npm run build` (tsc). Tests: `npm test` — runs `node --require ts-node/register/transpile-only --test $(find src -name '*.test.ts')`. Test files are enumerated via `find`, not a `src/**/*.test.ts` shell glob: without bash's `globstar` (off by default, and unavailable at all in POSIX `/bin/sh`/dash, which is what `npm` actually invokes on Linux) `**` doesn't cross directory boundaries, so the glob silently fails to expand and node gets a literal unmatched string. This passed locally on macOS (whose `/bin/sh` glob happens to still match) but failed hard on Linux CI with "Could not find" — don't reintroduce a bare glob here without testing under `/bin/dash` first. Must use `ts-node/register/transpile-only`, not plain `ts-node/register`: full type-check mode in ts-node 10.9.2 fails to resolve `node:test`/`node:assert/strict` ambient types against this repo's TypeScript version, even though `@types/node` declares them and plain `tsc` type-checks the same files fine. If that pairing ever gets bumped, re-check whether transpile-only is still needed.
- No CI workflow is configured for this repo (by explicit product decision, not an oversight) — `no-mistakes axi run --skip=ci` skips the pipeline's CI-wait step, which would otherwise hang forever since no check will ever register.
- Local-first, zero-cost path is a hard requirement: the pipeline must always run end-to-end against local Ollama with no `TAVILY_API_KEY` set. Missing the key is a *degraded* mode (mock search, honestly flagged via `isMock`/`degradations`), never a hard failure and never silently indistinguishable from real search — see the "Mock search flagged, not hidden" design decision in README.md.
- `ResearchState.step` has two terminal values: `"done"` (finalReport produced, possibly with `degradations` noting how it was degraded) and `"failed"` (no finalReport, no `reports/*.md` written — only `states/last-run.md` for debugging). `index.ts` exits non-zero on `"failed"`. Don't reintroduce a path that silently promotes a draft to `finalReport` on a genuine step failure.
- Scraped web content is untrusted input: any new prompt that includes it must go through `wrapUntrusted`/`sanitizeUntrustedContent` in `src/utils.ts`. See README.md's Limitations section for the documented residual prompt-injection risk this does and doesn't cover.
- `scrapePage` (src/tools.ts) enforces an SSRF guard (`isUrlSafeToFetch`) before every fetch; don't add a new outbound-fetch path that bypasses it.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
