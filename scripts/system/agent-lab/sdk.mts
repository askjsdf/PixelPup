import { createOpenAI } from "@ai-sdk/openai";
import { generateText, jsonSchema } from "ai";
import { declarations, endpoint, model, type Decision } from "#decision";

export const sdk: Decision = async (prompt, transport) => {
  const provider = createOpenAI({ apiKey: "offline-only", baseURL: endpoint, fetch: transport });
  const result = await generateText({
    model: provider.chat(model),
    prompt,
    toolChoice: "required",
    tools: Object.fromEntries(declarations.map(({ name, parameters }) =>
      [name, { inputSchema: jsonSchema(parameters) }])),
    maxRetries: 0,
    experimental_telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
  });
  const [call] = result.toolCalls;
  if (result.finishReason !== "tool-calls" || result.toolCalls.length !== 1
    || !call || call.invalid || call.providerExecuted) return null;
  return { name: call.toolName, args: call.input };
};
