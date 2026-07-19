# Impact of AI coding agents on software engineering

## Executive summary

AI coding agents have moved from autocomplete-style assistants to systems that can plan, write, test, and review multi-file changes with limited human supervision. Adoption is concentrated in teams that already have strong CI/CD and code review discipline, since agent output still requires verification. The net effect so far is faster iteration on well-specified, well-tested codebases, and mixed results on legacy or poorly-documented ones. Organizations are converging on patterns — narrow agent scopes, mandatory human review, sandboxed execution — rather than fully autonomous pipelines.

## Key findings

- Teams report the largest gains on boilerplate-heavy and test-writing tasks, with more modest gains on architecture-level decisions.
- Code review load is shifting, not disappearing: reviewers spend less time on syntax and more time verifying intent and edge cases.
- Agent effectiveness correlates strongly with repository quality — clear structure, typed interfaces, and existing tests measurably reduce agent error rates.
- Security and supply-chain risk is a recurring concern, particularly around agents that can install dependencies or execute shell commands unsupervised.
- Several organizations now track "time to reviewed merge" rather than "time to first draft" as the more honest productivity metric.

## Recommendations

- Scope agent tasks narrowly (single file or single concern) before granting broader multi-file or multi-repo access.
- Keep a human in the loop for merge approval; treat agent output as a draft, not a finished change.
- Invest in test coverage and typed interfaces first — this is what most improves agent reliability, more than model choice.
- Sandbox agent execution (containers, restricted filesystem/network) when agents can run arbitrary commands.
- Measure review-adjusted throughput, not raw lines generated, to avoid rewarding low-quality volume.

## Sources

- https://example.com
- https://www.claysys.com/blog/top-use-cases-of-ai-agents-transforming-business-in-2026
