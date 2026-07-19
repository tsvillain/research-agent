import { ResearchState } from "../state";
import { structuredLLM, stringArray } from "../llm";
import { z } from "zod";

const PlanSchema = z.object({
  sub_questions: stringArray,
});

export async function plannerStep(
  state: ResearchState,
): Promise<ResearchState> {
  const prompt = `Topic: ${state.topic}
  Break this topic into 3-5 specific sub-questions to guide research. Return JSON with a "sub_questions" array of plain strings, e.g.:
  { "sub_questions": ["What is X?", "How does Y work?"] }`;

  const { sub_questions } = await structuredLLM(prompt, PlanSchema, "plan");

  state.subQuestions = sub_questions;
  state.step = "research";
  return state;
}
