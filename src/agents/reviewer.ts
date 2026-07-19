import { ResearchState } from "../state";
import { structuredLLM } from "../llm";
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

  if (avgConfidence >= CONFIDENCE_THRESHOLD) {
    state.finalReport = state.draft;
    state.step = "done";
    return state;
  }

  const critique = await structuredLLM(
    `Critique this research draft. Source confidence is low (avg ${avgConfidence.toFixed(2)}), so check claims are appropriately hedged and well-supported.
    Draft: ${state.draft}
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
