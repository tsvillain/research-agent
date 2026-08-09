import OpenAI from "openai";
import { z } from "zod";
import { retry } from "./utils";
import dotenv from "dotenv";
import { logLLMCall } from "./logger";
dotenv.config();

const openai = new OpenAI({
  apiKey: process.env.OLLAMA_API_KEY || "ollama",
  baseURL: process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1",
});
const MODEL = process.env.OLLAMA_MODEL || "llama3.1:8b";

export const stringArray = z
  .array(z.union([z.string(), z.record(z.string(), z.unknown())]))
  .transform((xs) =>
    xs.map((x) => (typeof x === "string" ? x : String(Object.values(x)[0]))),
  );

export async function structuredLLM<T>(
  prompt: string,
  schema: z.ZodSchema<T>,
  step: string,
  temperature = 0,
): Promise<T> {
  return retry(
    async () => {
      const completion = await openai.chat.completions.create({
        model: MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature,
        response_format: { type: "json_object" },
      });

      if (completion.usage) {
        logLLMCall(completion.model, completion.usage, step);
      }

      const content = completion.choices[0].message.content;
      const parsed = JSON.parse(content || "");
      return schema.parse(parsed);
    },
    3,
    1000,
    step,
  );
}

export async function textLLM(
  prompt: string,
  step: string,
  temperature = 0.3,
): Promise<string> {
  return retry(
    async () => {
      const completion = await openai.chat.completions.create({
        model: MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature,
      });
      if (completion.usage) {
        logLLMCall(completion.model, completion.usage, step);
      }
      return completion.choices[0].message.content || "";
    },
    3,
    1000,
    step,
  );
}
