// S1 single-step comparison only. Neither adapter receives a tool executor.
export type Adapter = "direct" | "sdk";
export type Proposal = { name: string; args: unknown };
export type Decision = (prompt: string, transport: typeof fetch) => Promise<Proposal | null>;
export const endpoint = "https://pixelpup-fixture.invalid/v1";
export const model = "offline-fixture";
const slot = { type: "integer", minimum: 1, maximum: 6 };
export const tools = {
  askForPhoto: {},
  audition: {},
  storyboard: {},
  redraw: { slot },
  typeset: { slot, text: { type: "string", minLength: 1, maxLength: 80 } },
};
export const declarations = Object.entries(tools).map(([name, properties]) => ({
  name,
  parameters: { type: "object" as const, properties, additionalProperties: false, required: Object.keys(properties) },
}));

const direct: Decision = async (prompt, transport) => {
  const response = await transport(endpoint + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model, messages: [{ role: "user", content: prompt }], tool_choice: "required",
      tools: declarations.map(fn => ({ type: "function", function: fn })),
    }),
  });
  if (!response.ok) throw new Error("Decision status unknown");
  const { choices } = await response.json();
  const calls = choices?.[0]?.message?.tool_calls;
  if (choices?.length !== 1 || choices[0].finish_reason !== "tool_calls"
    || calls?.length !== 1 || calls[0].type !== "function") return null;
  const fn = calls[0].function;
  if (typeof fn?.arguments !== "string") return null;
  try {
    return { name: fn.name, args: JSON.parse(fn.arguments) };
  } catch {
    return null;
  }
};

export type Grant = {
  actor: string; owner: string; revision: number; currentRevision: number;
  hasPhoto: boolean; hasRole: boolean; intent: "stickers" | "fix" | "caption" | null;
  slot: number; caption: string; allowed: (keyof typeof tools)[];
  decisionsLeft: number; imagesLeft: number;
};
export const example: Grant = {
  actor: "owner", owner: "owner", revision: 8, currentRevision: 8,
  hasPhoto: true, hasRole: true, intent: "fix", slot: 3, caption: "Catch!",
  allowed: ["askForPhoto", "audition", "storyboard", "redraw", "typeset"],
  decisionsLeft: 1, imagesLeft: 1,
};

function valid(g: Grant) {
  return g.actor === g.owner && g.revision === g.currentRevision;
}

// In this lab, user approval and project state come from the host. A model
// proposal cannot widen the scope, change the revision, or raise its budget.
function permitted(g: Grant, proposal: Proposal | null) {
  if (!proposal || !valid(g)) return false;
  const expected = g.intent === null ? "askForPhoto" : g.intent === "stickers"
    ? (g.hasRole ? "storyboard" : g.hasPhoto ? "audition" : "askForPhoto")
    : g.intent === "fix" ? "redraw" : "typeset";
  const { name, args } = proposal;
  if (name !== expected || !g.allowed.includes(expected)
    || !args || typeof args !== "object" || Array.isArray(args)) return false;
  if ((name === "audition" || name === "redraw")
    && (!Number.isInteger(g.imagesLeft) || g.imagesLeft < 1)) return false;
  if (name !== "redraw" && name !== "typeset") return !Object.keys(args).length;
  if (!g.hasRole || !("slot" in args) || args.slot !== g.slot
    || !Number.isInteger(g.slot) || g.slot < 1 || g.slot > 6) return false;
  if (name === "redraw") return Object.keys(args).length === 1;
  return Object.keys(args).length === 2 && "text" in args && args.text === g.caption
    && g.caption.trim().length > 0 && g.caption.length <= 80;
}

export async function decide(
  route: Adapter, read: () => Grant, transport: typeof fetch,
  dispatch: (proposal: Proposal) => void,
) {
  const grant = read();
  if (!valid(grant) || !Number.isInteger(grant.decisionsLeft) || grant.decisionsLeft < 1) return "blocked";
  const { intent, hasPhoto, hasRole, slot, caption, actor, revision } = grant;
  const prompt = JSON.stringify({
    intent, hasPhoto, hasRole,
    slot: intent === "fix" || intent === "caption" ? slot : undefined,
    caption: intent === "caption" ? caption : undefined,
  });
  const adapter = route === "sdk" ? (await import("#sdk")).sdk : direct;
  const proposal = await adapter(prompt, transport);
  const current = read();
  if (!proposal || current.actor !== actor || current.revision !== revision
    || !permitted(current, proposal)) return "blocked";
  if (proposal.name === "askForPhoto") return "needs-photo";
  dispatch(proposal);
  return proposal.name;
}
