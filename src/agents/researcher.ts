import { ResearchState, FindingSchema } from "../state";
import { webSearch, scrapePage } from "../tools";
import { textLLM, structuredLLM } from "../llm";
import { z } from "zod";

type Finding = z.infer<typeof FindingSchema>;

const SourceAssessmentSchema = z.object({
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
});

async function assessSourceConfidence(
  content: string,
  query: string,
): Promise<number> {
  try {
    const assessment = await structuredLLM(
      `You are a research quality assessor. Rate the confidence of this source on a scale from 0.0 to 1.0 based on:
- **Relevance**: How directly does the content address the query "${query}"?
- **Specificity**: Does it provide concrete facts, data, or citations rather than vague claims?
- **Source reliability**: Does the content appear well-structured, professional, and free of obvious bias or misinformation?
- **Recency signals**: Are there signs the information is current and up-to-date?

Content (first 2000 chars):
${content.slice(0, 2000)}

Return JSON: { "confidence": <number between 0.0 and 1.0>, "reasoning": "<brief one-sentence justification>" }`,
      SourceAssessmentSchema,
      "confidence-assessment",
    );
    return assessment.confidence;
  } catch {
    return 0.5;
  }
}

export async function researchStep(
  state: ResearchState,
): Promise<ResearchState> {
  const questions = state.subQuestions?.length
    ? state.subQuestions
    : [state.topic];

  const newFindings: Finding[] = [];

  for (const q of questions.slice(0, 4)) {
    const results = await webSearch(q);
    for (const r of results.slice(0, 2)) {
      const url = r.url || r.title;
      const content = await scrapePage(url || "");
      if (content.startsWith("Failed to scrape")) {
        state.errors.push(content);
        continue;
      }

      const summaryPrompt = `Summarize key insight from this content about "${q}":\n${content.slice(0, 4000)}`;
      const [insight, confidence] = await Promise.all([
        textLLM(summaryPrompt, "research"),
        assessSourceConfidence(content, q),
      ]);
      newFindings.push(
        FindingSchema.parse({
          source: url,
          insight: insight.slice(0, 500),
          confidence,
        }),
      );
    }
  }

  state.findings.push(...newFindings);
  state.step = "write";
  return state;
}
