import { ResearchState, createInitialState } from "./state";
import { plannerStep } from "./agents/planner";
import { researchStep } from "./agents/researcher";
import { writerStep } from "./agents/writer";
import { reviewStep } from "./agents/reviewer";
import { logState, saveResults } from "./utils";

export async function runWorkflow(topic: string): Promise<ResearchState> {
  let state = createInitialState(topic);
  logState(state, "Starting workflow");

  const maxSteps = 8;
  let steps = 0;

  while (state.step !== "done" && steps < maxSteps) {
    steps++;
    try {
      switch (state.step) {
        case "plan":
          state = await plannerStep(state);
          break;
        case "research":
          state = await researchStep(state);
          break;
        case "write":
          state = await writerStep(state);
          break;
        case "review":
          state = await reviewStep(state);
          break;
        default:
          state.step = "done";
      }
      logState(state, `Completed step: ${state.step}`);
    } catch (error) {
      state.errors.push((error as Error).message);
      console.error("Step error:", error);
      if (state.step === "research") {
        state.step = "write";
      }
    }
  }

  if (!state.finalReport && state.draft) {
    state.finalReport = state.draft;
  }

  await saveResults(state);

  return state;
}
