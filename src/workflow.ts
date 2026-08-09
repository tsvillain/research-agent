import { ResearchState, createInitialState } from "./state";
import { plannerStep } from "./agents/planner";
import { researchStep } from "./agents/researcher";
import { writerStep } from "./agents/writer";
import { reviewStep } from "./agents/reviewer";
import { logState, saveResults, classifyError, computeBackoffMs, sleep, getErrorMessage } from "./utils";
import { logger, recordStepMetric } from "./logger";

const MAX_STEPS = 8;
const MAX_STEP_ATTEMPTS = 2;

export async function runWorkflow(topic: string): Promise<ResearchState> {
  let state = createInitialState(topic);
  logger.info("workflow", `Starting workflow: ${topic}`);
  logState(state, "Starting workflow");

  let steps = 0;
  let consecutiveStepFailures = 0;

  while (state.step !== "done" && state.step !== "failed" && steps < MAX_STEPS) {
    steps++;
    const stepName = state.step;
    const startedAt = Date.now();
    try {
      switch (stepName) {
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
      recordStepMetric(stepName, Date.now() - startedAt, true);
      consecutiveStepFailures = 0;
      logState(state, `Completed step: ${stepName}`);
    } catch (error) {
      recordStepMetric(stepName, Date.now() - startedAt, false);
      const message = getErrorMessage(error);
      state.errors.push(`[${stepName}] ${message}`);
      consecutiveStepFailures++;

      const classification = classifyError(error);
      const exhausted = consecutiveStepFailures >= MAX_STEP_ATTEMPTS;

      if (classification === "fatal" || exhausted) {
        state.step = "failed";
        logger.error(stepName, exhausted ? "Step retries exhausted, failing run" : "Non-retryable error, failing run", {
          message,
          attempts: consecutiveStepFailures,
        });
      } else {
        const backoffMs = computeBackoffMs(consecutiveStepFailures, 1000);
        logger.warn(stepName, "Step failed, retrying with backoff", {
          message,
          attempt: consecutiveStepFailures,
          backoffMs: Math.round(backoffMs),
        });
        await sleep(backoffMs);
      }
    }
  }

  if (state.step !== "done" && state.step !== "failed") {
    // Ran out of the shared step budget without an outright error — most
    // likely an unresolved write/review revision loop. Ship the best-effort
    // draft, but flag it clearly rather than pretending it was approved.
    state.degradations.push(
      `Workflow hit maxSteps (${MAX_STEPS}) while still in '${state.step}'; shipping best-effort draft as final report without reviewer approval`,
    );
    if (state.draft) {
      state.finalReport = state.draft;
    }
    state.step = "done";
  }

  if (state.step === "failed") {
    logger.error("workflow", "Run failed", { errors: state.errors });
  } else {
    logger.info("workflow", "Run finished", {
      degradations: state.degradations.length,
      errors: state.errors.length,
    });
  }

  await saveResults(state);

  return state;
}
