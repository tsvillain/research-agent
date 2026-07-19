import { ResearchState } from "../state";
import { structuredLLM, stringArray } from "../llm";
import { z } from "zod";

const ReportSchema = z.object({
  executive_summary: z.string(),
  key_findings: stringArray,
  recommendations: stringArray,
});

export async function writerStep(state: ResearchState): Promise<ResearchState> {
  const prompt = `Create a professional research report on: ${state.topic}
  Findings: ${JSON.stringify(state.findings)}
  ${state.reviewFeedback ? `Address this reviewer feedback from the previous draft: ${state.reviewFeedback}` : ""}
  Return JSON with this exact shape (all three fields required, the two list fields are arrays of plain strings):
  { "executive_summary": "one paragraph", "key_findings": ["finding 1", "finding 2"], "recommendations": ["recommendation 1"] }`;

  const report = await structuredLLM(prompt, ReportSchema, "write");
  const sources = [...new Set(state.findings.map((f) => f.source))];
  state.draft = reportToMarkdown(state.topic, report, sources);
  state.reviewFeedback = undefined;
  state.step = "review";
  return state;
}

function reportToMarkdown(
  topic: string,
  report: z.infer<typeof ReportSchema>,
  sources: string[],
): string {
  return [
    `# ${topic}`,
    "",
    "## Executive summary",
    "",
    report.executive_summary,
    "",
    "## Key findings",
    "",
    ...report.key_findings.map((f) => `- ${f}`),
    "",
    "## Recommendations",
    "",
    ...report.recommendations.map((r) => `- ${r}`),
    "",
    "## Sources",
    "",
    ...sources.map((s) => `- ${s}`),
    "",
  ].join("\n");
}
