import crypto from "crypto";
import { ResearchState } from "./state";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const MIN_LEVEL: LogLevel = (process.env.LOG_LEVEL as LogLevel) || "info";

// Defense in depth: even though call sites should only ever pass safe
// fields (status codes, messages), scrub anything that looks like a key
// or bearer token before it hits stdout/stderr.
const SECRET_PATTERNS: RegExp[] = [
  /tvly-[a-zA-Z0-9_-]+/gi,
  /sk-[a-zA-Z0-9_-]{16,}/gi,
  /Bearer\s+[a-zA-Z0-9._-]+/gi,
];

function redact(value: string): string {
  let out = value;
  for (const pattern of SECRET_PATTERNS) out = out.replace(pattern, "[REDACTED]");
  return out;
}

function redactDeep(value: unknown): unknown {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactDeep(v);
    return out;
  }
  return value;
}

let currentRunId = crypto.randomUUID().slice(0, 8);

export function getRunId(): string {
  return currentRunId;
}

function emit(
  level: LogLevel,
  step: string,
  message: string,
  fields?: Record<string, unknown>,
) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[MIN_LEVEL]) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    runId: currentRunId,
    step,
    message: redact(message),
    ...(fields ? (redactDeep(fields) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (step: string, message: string, fields?: Record<string, unknown>) =>
    emit("debug", step, message, fields),
  info: (step: string, message: string, fields?: Record<string, unknown>) =>
    emit("info", step, message, fields),
  warn: (step: string, message: string, fields?: Record<string, unknown>) =>
    emit("warn", step, message, fields),
  error: (step: string, message: string, fields?: Record<string, unknown>) =>
    emit("error", step, message, fields),
};

interface LLMCallLog {
  timestamp: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  step: string;
  costUsd?: number;
}

interface StepMetric {
  timestamp: string;
  step: string;
  durationMs: number;
  success: boolean;
}

let callLogs: LLMCallLog[] = [];
let stepMetrics: StepMetric[] = [];

// Best-effort, approximate USD price per 1M tokens for a few well-known
// hosted models. Local/open-weight models served via Ollama etc. are free.
// Unknown models are skipped rather than guessed, per the brief.
const LOCAL_MODEL_HINTS = ["llama", "qwen", "gemma", "deepseek", "mistral", "phi"];
const PRICE_PER_MILLION_TOKENS: Record<string, { prompt: number; completion: number }> = {
  "gpt-4o-mini": { prompt: 0.15, completion: 0.6 },
  "gpt-4o": { prompt: 2.5, completion: 10 },
  "gpt-4.1-mini": { prompt: 0.4, completion: 1.6 },
  "gpt-4.1": { prompt: 2, completion: 8 },
};

function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number | undefined {
  const lower = model.toLowerCase();
  if (LOCAL_MODEL_HINTS.some((hint) => lower.includes(hint))) return 0;
  const match = Object.entries(PRICE_PER_MILLION_TOKENS).find(([key]) =>
    lower.includes(key),
  );
  if (!match) return undefined;
  const [, price] = match;
  return (
    (promptTokens / 1_000_000) * price.prompt +
    (completionTokens / 1_000_000) * price.completion
  );
}

export function logLLMCall(
  model: string,
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  },
  step: string,
) {
  const costUsd = estimateCostUsd(model, usage.prompt_tokens, usage.completion_tokens);
  const log: LLMCallLog = {
    timestamp: new Date().toISOString(),
    model,
    promptTokens: usage.prompt_tokens,
    completionTokens: usage.completion_tokens,
    totalTokens: usage.total_tokens,
    step,
    ...(costUsd !== undefined ? { costUsd } : {}),
  };

  callLogs.push(log);
  logger.info(step, "LLM call", {
    model,
    totalTokens: usage.total_tokens,
    costUsd,
  });
}

export function recordStepMetric(step: string, durationMs: number, success: boolean) {
  stepMetrics.push({
    timestamp: new Date().toISOString(),
    step,
    durationMs,
    success,
  });
}

export function getStepMetrics() {
  return stepMetrics;
}

export function getUsageSummary() {
  const totalTokens = callLogs.reduce((sum, log) => sum + log.totalTokens, 0);
  const knownCosts = callLogs.filter((log) => log.costUsd !== undefined);
  const totalCostUsd = knownCosts.length
    ? knownCosts.reduce((sum, log) => sum + (log.costUsd || 0), 0)
    : undefined;
  return {
    totalCalls: callLogs.length,
    totalTokens,
    totalCostUsd,
    costIsPartial: knownCosts.length > 0 && knownCosts.length < callLogs.length,
    breakdown: callLogs,
  };
}

/** Starts a fresh run context: new run id, cleared call/step logs. */
export function resetLogs(): string {
  callLogs = [];
  stepMetrics = [];
  currentRunId = crypto.randomUUID().slice(0, 8);
  return currentRunId;
}

export function printFinalSummary(state: ResearchState) {
  const summary = getUsageSummary();
  const totalDurationMs = stepMetrics.reduce((sum, m) => sum + m.durationMs, 0);
  console.log("\n" + "=".repeat(50));
  console.log("FINAL USAGE SUMMARY");
  console.log("=".repeat(50));
  console.log(`Run ID: ${state.runId}`);
  console.log(`Status: ${state.step}`);
  console.log(`Total LLM Calls: ${summary.totalCalls}`);
  console.log(`Total Tokens: ${summary.totalTokens}`);
  if (summary.totalCostUsd !== undefined) {
    console.log(
      `Estimated Cost: $${summary.totalCostUsd.toFixed(4)}${summary.costIsPartial ? " (partial — some models had no known price)" : ""}`,
    );
  } else {
    console.log("Estimated Cost: unknown (no price data for configured model)");
  }
  console.log(`Total Duration: ${totalDurationMs}ms`);
  console.log(`Errors Encountered: ${state.errors.length}`);
  console.log(`Degradations: ${state.degradations.length}`);
  console.log("=".repeat(50));
}
