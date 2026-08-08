import { runWorkflow } from "./workflow";
import { textLLM } from "./llm";
import { getUsageSummary } from "./logger";
import fs from "fs/promises";
import path from "path";

const TEST_TOPICS = [
  "Latest advances in agentic AI and multi-agent systems in 2026",
  "Impact of AI coding agents on software engineering",
  "Global AI regulation landscape in 2026",
  "Market analysis of AI agent platforms 2026",
  "Ethical risks of autonomous AI agents",
];

interface EvalutionResult {
  topic: string;
  success: boolean;
  score: number;
  feedback: string;
  tokensUsed: number;
  errors: string[];
}

async function judgeReport(
  topic: string,
  report: string,
): Promise<{ score: number; feedback: string }> {
  const prompt = `You are an expert evaluator. Score this research report on a scale of 1-10 for the topic: "${topic}".

  Criteria:
  - Accuracy & up-to-date information (2026)
  - Depth and coverage
  - Structure and clarity
  - Quality of sources/citations
  - Actionable insights

  Report: 
  ${report}

  Return ONLY valid JSON:
  {
    "score": 8,
    "feedback": "Good depth but missing recent regulations"
  }
  `;

  try {
    const result = await textLLM(prompt, "eval", 0);
    const parsed = JSON.parse(result);
    return {
      score: Math.max(1, Math.min(10, parsed.score || 5)),
      feedback: parsed.feedback || "No feedback",
    };
  } catch {
    return { score: 5, feedback: "Judge failed to parse response" };
  }
}

export async function runEvalution() {
  console.log("🚀 Starting Evalution Harness\n");
  const results: EvalutionResult[] = [];
  for (const topic of TEST_TOPICS) {
    console.log(`\n=== Evaluating: ${topic} ===`);

    try {
      const state = await runWorkflow(topic);
      const usage = getUsageSummary();

      if (state.step === "failed" || !state.finalReport) {
        results.push({
          topic,
          success: false,
          score: 0,
          feedback: "Run failed to produce a final report",
          tokensUsed: usage.totalTokens || 0,
          errors: state.errors,
        });
        console.log("Score: 0/10 (run failed)");
        continue;
      }

      const { score, feedback } = await judgeReport(topic, state.finalReport);

      results.push({
        topic,
        success: state.errors.length === 0 && state.degradations.length === 0,
        score,
        feedback,
        tokensUsed: usage.totalTokens || 0,
        errors: state.errors,
      });

      console.log(`Score: ${score}/10`);
    } catch (error) {
      results.push({
        topic,
        success: false,
        score: 0,
        feedback: (error as Error).message,
        tokensUsed: 0,
        errors: [(error as Error).message],
      });
    }
  }

  const outputPath = path.join(process.cwd(), "evaluation-results.json");
  await fs.writeFile(outputPath, JSON.stringify(results, null, 2));
  console.log(`\n✅ Evaluation complete. Results saved to: ${outputPath}`);

  const avgScore =
    results.reduce((sum, r) => sum + r.score, 0) / results.length;
  console.log(`\nAverage Score: ${avgScore.toFixed(1)}/10`);
}

(() => runEvalution())();
