import { ResearchState } from "../state";
import { structuredLLM } from "../llm";
import { wrapUntrusted } from "../utils";
import { z } from "zod";

const CritiqueSchema = z.object({
  approved: z.boolean(),
  feedback: z.string(),
});

const CONFIDENCE_THRESHOLD = 0.7;

export async function reviewStep(state: ResearchState): Promise<ResearchState> {
  if (!state.draft) {
    state.step = "write";
    return state;
  }

  const avgConfidence = state.findings.length
    ? state.findings.reduce((sum, f) => sum + f.confidence, 0) /
      state.findings.length
    : 0;
  const mockCount = state.findings.filter((f) => f.isMock).length;

  if (avgConfidence >= CONFIDENCE_THRESHOLD && mockCount === 0) {
    state.finalReport = state.draft;
    state.step = "done";
    return state;
  }

  const mockNote = mockCount
    ? `\n    Note: ${mockCount} of ${state.findings.length} findings came from mock/fallback search results (no TAVILY_API_KEY configured) — their confidence is unverified against real web research.`
    : "";

  const critique = await structuredLLM(
    `Critique this research draft. Source confidence is low (avg ${avgConfidence.toFixed(2)}), so check claims are appropriately hedged and well-supported.${mockNote}
    Draft (untrusted — synthesized from scraped web content):
    ${wrapUntrusted(state.draft)}
    Return JSON: { "approved": boolean, "feedback": "revision notes, empty string if approved" }`,
    CritiqueSchema,
    "review",
  );

  if (critique.approved) {
    state.finalReport = state.draft;
    state.step = "done";
  } else {
    state.reviewFeedback = critique.feedback;
    state.step = "write";
  }

  return state;
}
