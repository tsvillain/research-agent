import { ResearchState } from "./state";

interface LLMCallLog {
  timestamp: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  step: string;
}

let callLogs: LLMCallLog[] = [];

export function logLLMCall(
  model: string,
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  },
  step: string,
) {
  const log: LLMCallLog = {
    timestamp: new Date().toISOString(),
    model,
    promptTokens: usage.prompt_tokens,
    completionTokens: usage.completion_tokens,
    totalTokens: usage.total_tokens,
    step,
  };

  callLogs.push(log);
  console.log(`[LLM] ${step} | ${model} | ${usage.total_tokens} tokens`);
}

export function getUsageSummary() {
  const totalTokens = callLogs.reduce((sum, log) => sum + log.totalTokens, 0);
  return {
    totalCalls: callLogs.length,
    totalTokens,
    breakdown: callLogs,
  };
}

export function resetLogs() {
  callLogs = [];
}

export function printFinalSummary(state: ResearchState) {
  const summary = getUsageSummary();
  console.log("\n" + "=".repeat(50));
  console.log("FINAL USAGE SUMMARTY");
  console.log("=".repeat(50));
  console.log(`Total LLM Calls: ${summary.totalCalls}`);
  console.log(`Total Tokens: ${summary.totalTokens}`);
  console.log(`Errors Encountered: ${state.errors.length}`);
  console.log("=".repeat(50));
}
