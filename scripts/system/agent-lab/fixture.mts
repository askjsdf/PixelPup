import assert from "node:assert/strict";
import { declarations, endpoint, model } from "#decision";

export type Reply = { name: string; input: string };
export function call(name: string, args: unknown = {}): Reply {
  return { name, input: JSON.stringify(args) };
}
export const redraw = call("redraw", { slot: 3 });

// Single fixture transport for both wire formats. It owns no real credentials
// and cannot forward a request, even for an unmatched URL.
export function fixture(replies: Reply[], accepted: (prompt: string) => void, status = 200): typeof fetch {
  return async (url, init) => {
    assert.equal(String(url), endpoint + "/chat/completions");
    assert.equal(init?.method, "POST");
    assert.equal(typeof init?.body, "string");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, model);
    assert.equal(body.messages.length, 1);
    assert.equal(body.messages[0].role, "user");
    assert.equal(body.tool_choice, "required");
    assert.deepEqual(body.tools.map((t: {type: string; function: {name: string; parameters: object}}) => {
      assert.equal(t.type, "function");
      return { name: t.function.name, parameters: t.function.parameters };
    }), declarations);
    accepted(body.messages[0].content);
    if (status !== 200) return Response.json({ error: { message: "fixture interrupted", type: "server_error" } }, { status });
    const tool_calls = replies.map(({ name, input }, index) => ({
      id: "call-" + index, type: "function", function: { name, arguments: input },
    }));
    return Response.json({
      id: "fixture", model, created: 1700000000, object: "chat.completion",
      choices: [{ index: 0, finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls } }],
      usage: { prompt_tokens: 100, completion_tokens: 15, total_tokens: 115 },
    });
  };
}
