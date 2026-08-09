import { ResearchState, FindingSchema } from "../state";
import { webSearch, scrapePage } from "../tools";
import { textLLM, structuredLLM } from "../llm";
import { sanitizeUntrustedContent, wrapUntrusted } from "../utils";
import { logger } from "../logger";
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
      `You are a research quality assessor. Rate the confidence of the source below on a scale from 0.0 to 1.0 based on:
- **Relevance**: How directly does the content address the query "${query}"?
- **Specificity**: Does it provide concrete facts, data, or citations rather than vague claims?
- **Source reliability**: Does the content appear well-structured, professional, and free of obvious bias or misinformation?
- **Recency signals**: Are there signs the information is current and up-to-date?

${wrapUntrusted(content.slice(0, 2000))}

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
  const newDegradations: string[] = [];

  for (const q of questions.slice(0, 4)) {
    const results = await webSearch(q);
    const usedMock = results.some((r) => r.isMock);
    if (usedMock) {
      newDegradations.push(
        `Search fell back to a mock result for "${q}" (no TAVILY_API_KEY set)`,
      );
    }

    for (const r of results.slice(0, 2)) {
      const url = r.url || r.title;
      const scraped = await scrapePage(url || "");
      if (!scraped.ok) {
        newDegradations.push(`Skipped source ${url}: ${scraped.error}`);
        continue;
      }

      const { sanitized, flagged } = sanitizeUntrustedContent(scraped.content);
      if (flagged) {
        newDegradations.push(
          `Possible prompt-injection pattern detected in source ${url}; content sanitized before use`,
        );
        logger.warn("research", "Sanitized suspected prompt injection", { url });
      }

      const summaryPrompt = `Summarize the key insight relevant to "${q}" from the untrusted web content below.

${wrapUntrusted(sanitized.slice(0, 4000))}

Return only the summary as plain text, 1-3 sentences.`;
      const [insight, confidence] = await Promise.all([
        textLLM(summaryPrompt, "research"),
        assessSourceConfidence(sanitized, q),
      ]);
      newFindings.push(
        FindingSchema.parse({
          source: url,
          insight: insight.slice(0, 500),
          confidence,
          isMock: r.isMock,
        }),
      );
    }
  }

  state.findings.push(...newFindings);
  state.degradations.push(...newDegradations);
  state.step = "write";
  return state;
}
