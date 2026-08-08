import { z } from "zod";
import { resetLogs } from "./logger";

export const FindingSchema = z.object({
  source: z.url().or(z.string()),
  insight: z.string(),
  confidence: z.number().min(0).max(1),
  isMock: z.boolean().optional(),
});

export const ResearchStateSchema = z.object({
  topic: z.string(),
  findings: z.array(FindingSchema),
  draft: z.string().nullable(),
  finalReport: z.string().nullable(),
  errors: z.array(z.string()),
  degradations: z.array(z.string()),
  step: z.enum(["plan", "research", "write", "review", "done", "failed"]),
  subQuestions: z.array(z.string()).optional(),
  reviewFeedback: z.string().optional(),
  runId: z.string(),
});

export type ResearchState = z.infer<typeof ResearchStateSchema>;

export function createInitialState(topic: string): ResearchState {
  const runId = resetLogs();
  return {
    topic,
    findings: [],
    draft: null,
    finalReport: null,
    errors: [],
    degradations: [],
    step: "plan",
    subQuestions: [],
    runId,
  };
}
