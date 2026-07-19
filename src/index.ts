import { Command } from "commander";
import { runWorkflow } from "./workflow";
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
    console.log("\n✅ Final Report:\n");
    console.log(result.finalReport || "No report generated");
    if (result.errors.length > 0) {
      console.log("\n⚠️ Error:", result.errors);
    }
  });

program.parse();
