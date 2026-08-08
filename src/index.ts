import { Command } from "commander";
import { runWorkflow } from "./workflow";
import { printFinalSummary } from "./logger";
import dotenv from "dotenv";
dotenv.config();

const program = new Command();

program
  .name("research-agent")
  .description("Multi-Agent Research Report Generator")
  .argument("<topic>", "Research topic")
  .action(async (topic) => {
    console.log(`\n🚀 Starting research on: ${topic}\n`);
    const result = await runWorkflow(topic);

    if (result.step === "failed") {
      console.error("\n❌ Run failed — no final report was produced.\n");
      if (result.errors.length > 0) {
        console.error("Errors:", result.errors);
      }
      printFinalSummary(result);
      process.exitCode = 1;
      return;
    }

    console.log("\n✅ Final Report:\n");
    console.log(result.finalReport || "No report generated");

    if (result.degradations.length > 0) {
      console.log("\n⚠️  Degradations (report may be incomplete or unverified):");
      for (const d of result.degradations) console.log(`  - ${d}`);
    }
    if (result.errors.length > 0) {
      console.log("\n⚠️  Errors encountered during run:", result.errors);
    }

    printFinalSummary(result);
  });

program.parse();
