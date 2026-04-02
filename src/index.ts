import { createAnthropicProvider } from "./providers/anthropic";
import { createOpenAIProvider } from "./providers/openai";
import { createGeminiProvider } from "./providers/gemini";
import type { Provider, Message } from "./providers/types";
import { ToolRegistry } from "./tools/registry";
import { calculatorTool } from "./tools/calculator";
import { weatherTool } from "./tools/weather";
import { runAgent } from "./agent";
import * as readline from "readline";

function createProvider(): Provider {
  const providerName = process.env.PROVIDER || "anthropic";

  if (providerName === "anthropic") {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
    return createAnthropicProvider(key);
  }

  if (providerName === "openai") {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error("OPENAI_API_KEY is not set");
    return createOpenAIProvider(key);
  }

  if (providerName === "gemini") {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error("GEMINI_API_KEY is not set");
    return createGeminiProvider(key);
  }

  throw new Error(`Unknown provider: ${providerName}. Use "anthropic", "openai", or "gemini".`);
}

async function main() {
  const provider = createProvider();

  const registry = new ToolRegistry();
  registry.register(calculatorTool);
  registry.register(weatherTool);

  const conversationHistory: Message[] = [];

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log("AI Agent ready. Type your message (Ctrl+C to quit).\n");

  const askQuestion = () => {
    rl.question("you> ", async (input) => {
      const trimmed = input.trim();
      if (!trimmed) {
        askQuestion();
        return;
      }

      try {
        const response = await runAgent(trimmed, provider, registry, conversationHistory);
        console.log(`\nassistant> ${response}\n`);
      } catch (err) {
        console.error(`\nError: ${err}\n`);
      }

      askQuestion();
    });
  };

  askQuestion();
}

main();
