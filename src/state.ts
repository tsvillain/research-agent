import { z } from "zod";

export const FindingSchema = z.object({
  source: z.url().or(z.string()),
  insight: z.string(),
  confidence: z.number().min(0).max(1),
});

export const ResearchStateSchema = z.object({
  topic: z.string(),
  findings: z.array(FindingSchema),
  draft: z.string().nullable(),
  finalReport: z.string().nullable(),
  errors: z.array(z.string()),
  step: z.enum(["plan", "research", "write", "review", "done"]),
  subQuestions: z.array(z.string()).optional(),
  reviewFeedback: z.string().optional(),
});

export type ResearchState = z.infer<typeof ResearchStateSchema>;

export function createInitialState(topic: string): ResearchState {
  return {
    topic,
    findings: [],
    draft: null,
    finalReport: null,
    errors: [],
    step: "plan",
    subQuestions: [],
  };
}
