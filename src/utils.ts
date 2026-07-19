import { mkdir, writeFile } from "fs/promises";
import path from "path";
import type { ResearchState } from "./state";

export async function retry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  delayMs = 1000,
): Promise<T> {
  for (let attemp = 1; attemp <= maxAttempts; attemp++) {
    try {
      return await fn();
    } catch (error) {
      if (attemp === maxAttempts) throw error;
      console.warn(
        `Retry ${attemp}/${maxAttempts} after error:`,
        (error as Error).message,
      );

      await new Promise((res) => setTimeout(res, delayMs * attemp));
    }
  }
  throw new Error("Retry failed");
}

export function logState(state: any, message: any) {
  console.log(`\n=== ${message} ===`);
  console.log(JSON.stringify(state, null, 2));
}

function slugify(topic: string): string {
  return topic
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function saveResults(state: ResearchState): Promise<void> {
  const date = new Date().toISOString().slice(0, 10);

  await mkdir("reports", { recursive: true });
  await writeFile(
    path.join("reports", `${date}_${slugify(state.topic)}.md`),
    state.finalReport || state.draft || "No report generated",
  );

  await mkdir("states", { recursive: true });
  await writeFile(path.join("states", "last-run.md"), stateToMarkdown(state));
}

function stateToMarkdown(state: ResearchState): string {
  const lines: string[] = [`# ${state.topic}`, "", `- Step: ${state.step}`, ""];

  if (state.subQuestions?.length) {
    lines.push("## Sub-questions", "");
    for (const q of state.subQuestions) lines.push(`- ${q}`);
    lines.push("");
  }

  if (state.findings.length) {
    lines.push("## Findings", "");
    for (const f of state.findings) {
      lines.push(
        `- **${f.source}** (confidence: ${f.confidence}) — ${f.insight}`,
      );
    }
    lines.push("");
  }

  if (state.draft) {
    lines.push("## Draft", "", state.draft, "");
  }

  if (state.reviewFeedback) {
    lines.push("## Review feedback", "", state.reviewFeedback, "");
  }

  if (state.finalReport) {
    lines.push("## Final report", "", state.finalReport, "");
  }

  if (state.errors.length) {
    lines.push("## Errors", "");
    for (const e of state.errors) lines.push(`- ${e}`);
    lines.push("");
  }

  return lines.join("\n");
}
