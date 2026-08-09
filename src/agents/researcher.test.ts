import { test } from "node:test";
import assert from "node:assert/strict";
import * as tools from "../tools";
import { researchStep } from "./researcher";
import { createInitialState } from "../state";

// researchStep is invoked by workflow.ts's step-retry logic with the *same*
// state object when the same step throws mid-call and is retried. This
// exercises that exact scenario: the first call fails partway through (after
// already recording a degradation for an earlier sub-question), and the
// retry succeeds on a fresh pass over both sub-questions. Degradations from
// the failed first attempt must not leak into state alongside the retry's.
test("researchStep: does not duplicate degradations when the same state is retried after a mid-call failure", async () => {
  const originalWebSearch = tools.webSearch;
  const originalScrapePage = tools.scrapePage;

  let webSearchCalls = 0;
  (tools as any).webSearch = async () => {
    webSearchCalls++;
    if (webSearchCalls === 2) {
      throw new Error("simulated transient search failure");
    }
    return [{ title: "t", url: "https://example.com/a", content: "c", isMock: false }];
  };
  (tools as any).scrapePage = async (url: string) => ({
    ok: false,
    url,
    error: "simulated scrape failure",
  });

  try {
    const state = createInitialState("test topic");
    state.subQuestions = ["q1", "q2"];
    state.step = "research";

    await assert.rejects(() => researchStep(state), /simulated transient search failure/);
    assert.equal(
      state.degradations.length,
      0,
      "a failed attempt must not leave partial degradations on the shared state object",
    );

    const finalState = await researchStep(state);

    assert.equal(
      finalState.degradations.length,
      2,
      "retry on the same state should record exactly one degradation per sub-question, not duplicates from the failed attempt",
    );
  } finally {
    (tools as any).webSearch = originalWebSearch;
    (tools as any).scrapePage = originalScrapePage;
  }
});
