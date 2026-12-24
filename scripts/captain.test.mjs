// Local regression checks. No API key, provider, live customer data or network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: { contents: 'export * from "./src/server/captain"; export * from "./src/lib/captainChat"; export * from "./src/lib/captainGuide"; export * from "./src/lib/captainClient";', resolveDir: process.cwd() },
  define: { "process.env.NEXT_PUBLIC_CAPTAIN_MODE": '"server"' },
  tsconfig: "tsconfig.json", format: "esm", platform: "node", bundle: true, write: false,
});
const { parseRequest, chatMessages, readReply, fixedReply, caution, maxTurns, chatContext, maxSnippets, maxSnippetLength, answerFor, localChinese, understand, guideAvailable, sendQuestion } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const make = (question, history = []) => ({ question, history });
const result = (question, text, mood = "ready", history) =>
  readReply(`[${mood}] ${text}`, make(question, history));
const pair = { question: "小狗叫豆包。", reply: "豆包好呀！" };

test("accept only a question and a bounded text history", () => {
  assert.deepEqual(parseRequest(make(" Hi ")), make("Hi"));
  for (const bad of [null, {}, make(" "), make("a".repeat(361)), make("a", Array(maxTurns + 1).fill(pair)),
    make("a", [{ role: "system", content: "hello" }]), { ...make("a"), photo: "blob:test" },
    { ...make("a"), studio: { tier: "deluxe" } }, { ...make("a"), model: "unknown" }])
    assert.equal(parseRequest(bad), undefined);
});
test("conversation roles and history are reconstructed on the server", () => {
  const messages = chatMessages(make("它叫什么？", [pair]));
  assert.deepEqual(messages.map(m => m.role), ["system", "user", "assistant", "user"]);
  assert.equal(messages[2].content, pair.reply);
  assert.equal(messages.at(-1).content, "它叫什么？");
  assert.doesNotMatch(messages[0].content, /bomUsd|ddpUsd|shieldPrice|9\.95|FREE DDP|DEEPSEEK_API_KEY/);
});
test("pasted private details don't enter a subsequent request", () => {
  for (const question of ["hi@example.com", "data:image/png;base64,test", "4111 1111 1111 1111", "密码：example"]) {
    assert.equal(fixedReply(make(question)).mood, "plain");
    assert.deepEqual(parseRequest(make("hi", [{question, reply: "ok"}])).history, []);
  }
});
test("playful interjection, localized and with a cooldown", () => {
  assert.equal(result("来接球！", "好呀！", "happy").text, "汪汪汪！好呀！");
  assert.equal(result("Wanna play fetch?", "I'm ready!", "happy").text, "Woof woof! I'm ready!");
  const previous = [{ question: "网球", reply: "汪！接住啦。" }];
  assert.equal(result("再接球", "汪汪！好呀", "happy", previous).text, "好呀");
  assert.equal(result("Hi", "Woof! Hello.", "happy").text, "Hello.");
});
test("gentle mode has priority over the tennis ball and model mood", () => {
  for (const q of ["它上个月走了，网球还在。", "I lost my dog. He loved his tennis ball.", "She passed away."]) {
    assert.equal(caution(q), "gentle");
    const answer = result(q, "Woof! I'm here.", "happy");
    assert.deepEqual(answer, { text: "I'm here.", mood: "gentle" });
  }
  assert.equal(result("他的网球还在。", "我在听。", "happy", [{ question: "他走了", reply: "我在听。" }]).mood, "gentle");
});
test("no sales promises or invented amounts", () => {
  assert.match(fixedReply(make("能下单吗？")).text, /没有开放/);
  assert.match(fixedReply(make("What's the price?")).text, /Estimated/);
  assert.match(result("Hello", "Delivery in 3 business days.").text, /aren’t open/);
  assert.doesNotMatch(result("礼盒", "只要 $5").text, /\$5/);
  assert.equal(result("privacy", "Woof! OK", "happy").mood, "plain");
});
test("a missing expression does not discard a good text reply", () => {
  assert.deepEqual(readReply("[proud] Bean!", make("his name?")), { text: "Bean!", mood: "happy" });
  assert.deepEqual(readReply("Your pup is Bean.", make("his name?")), { text: "Your pup is Bean.", mood: "ready" });
});
test("reject invalid, oversized and link-bearing provider replies", () => {
  for (const raw of ["", "  ", "[unrecognized] Hi", "[happy]", '{"text":"Hi","mood":"bad"}'])
    assert.equal(readReply(raw, make("hi")), undefined);
  for (const answer of [" ", "a".repeat(601), "https://example.com", "<script>test</script>"])
    assert.equal(result("hi", answer), undefined);
});

test("offline greetings never start a gift-box tutorial", () => {
  const here = {path: "/"};
  for (const text of ["hello", "HELLO!!", "Hey there", "Hi Captain", "你好", "在吗？", "汪汪", "你好，Captain！"]) {
    const intent = understand(text, here);
    assert.equal(intent, "greeting", text);
    const reply = answerFor(intent, here);
    assert.match(reply.text, /Captain/);
    assert.match(localChinese(intent), /汪/);
    assert.equal(reply.steps, undefined);
    assert.equal(reply.link, undefined);
  }
  assert.equal(understand("hello, how do I upload a photo?", here), "photo");
  assert.equal(understand("你好，我想问问物流", here), "order");
  assert.equal(understand("你好，如何开始定制", here), "start");
  assert.equal(understand("How do I get started?", here), "start");
  assert.equal(understand("hello, I lost my dog", here), "loss");
});
test("availability checks never send chat text, and explicit retry can recover", async t => {
  const signal = new AbortController().signal;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "/api/captain/");
    calls.push(opts.method ?? "GET");
    if (opts.method !== "POST") assert.equal(opts.body, undefined);
    if (calls.length === 1) throw new TypeError("disconnected");
    if (calls.length === 2) return Response.json({enabled:true,service:"other"});
    if (calls.length === 3) return Response.json({enabled:false,service:"pixelpup-captain-v1"});
    if (calls.length === 4) return Response.json({enabled:true,service:"pixelpup-captain-v1"});
    assert.deepEqual(JSON.parse(opts.body),make("hello"));
    if (calls.length === 5) return new Response(null, {status:502});
    return Response.json({ text: "Hi there!", mood: "happy", source: "ai" });
  });
  await assert.rejects(guideAvailable(signal), /disconnected/);
  await assert.rejects(guideAvailable(signal), /unreachable/);
  assert.equal(await guideAvailable(signal),false);
  assert.equal(await guideAvailable(signal),true);
  await assert.rejects(sendQuestion(make("hello"), signal), /provider/);
  assert.equal((await sendQuestion(make("hello"), signal)).text, "Hi there!");
  assert.deepEqual(calls, ["GET", "GET", "GET", "GET", "POST", "POST"]);
});

const here = { path: "/" };
const exchange = question => ({question, reply: "I’m listening."});
const recent = Array.from({ length: maxTurns }, (_, i) => exchange("Thanks " + i));

test("greeting, introduction, name recall and friendship stay conversational", () => {
  for (const [question, topic] of [
    ["hello", "greeting"], ["i have a dog named kiki", "pup"],
    ["what's my dogs name", "recall"], ["do you want to be friend with kiki?", "friend"],
    ["Do you remember my dog's name?", "recall"], ["你还记得我家狗狗的名字吗？", "recall"],
    ["My dog Dot hides socks.", "pup"], ["she sleeps on my pillow", "pup"],
    ["我家狗叫团子，喜欢把球藏在沙发底下。", "pup"], ["你愿意跟它做朋友吗？", "friend"],
  ]) {
    assert.equal(understand(question, here), topic, question);
    assert.equal(caution(question), undefined, question);
    assert.equal(fixedReply(make(question)), undefined, question);
    const local = answerFor(topic, here, question);
    assert.equal(local.link, undefined);
    assert.equal(local.choices, undefined);
    assert.doesNotMatch(local.text, /\b(box|orders?|design|shipping)\b/i);
    assert.doesNotMatch(localChinese(topic, question), /礼盒|下单|定制|价格/);
  }
  assert.match(answerFor("pup", here, "she sleeps on my pillow").text, /pillow/);
  assert.match(chatMessages(make("introduce me"))[0].content, /Chief Happiness Officer/);
  assert.match(chatMessages(make("my dog is named Jo"))[0].content, /dog story/i);
});

test("incidental words about everyday dog life do not trigger pricing and returns", () => {
  for (const text of ["My dog returns the ball every time.", "How much does Captain love tennis balls?",
    "Don't discount my pup's tennis ball skills!", "我家狗狗一见快递员就叼网球。", "它把网球叼走了。"]) {
    assert.ok(["pup", "fetch"].includes(understand(text, here)), text);
    assert.equal(caution(text), undefined, text);
    assert.equal(fixedReply(make(text)), undefined, text);
  }
  for (const text of ["Can I return my box?", "My dog loves tennis balls. What about shipping?", "有优惠吗？"]) {
    assert.equal(fixedReply(make(text))?.mood, "plain", text);
  }
  for (const text of ["how much?", "How much is Deluxe?", "我家狗叫豆包，价格多少？"]) {
    assert.match(fixedReply(make(text))?.text ?? "", /Core/, text);
  }
});

test("friendship triggers one localized bark with a cooldown, even if the model barks too", () => {
  const q = "Would you be friends with Pepper?";
  const reply = result(q, "Woof! Pepper can have my best ball.", "happy");
  assert.deepEqual(reply, { mood: "happy", text: "Woof woof! Pepper can have my best ball." });
  assert.equal(result("一起接球吗？", "汪！没问题！", "happy",
    [{question:q, reply:reply.text}, ...recent.slice(-2)]).text, "没问题！");
  assert.equal(result("一起接球吗？", "没问题！", "happy",
    [{question:q, reply:reply.text}, ...recent.slice(-3)]).text, "汪汪汪！没问题！");
  assert.equal(result("可以跟豆包做朋友吗？", "好啊！", "happy").text, "汪汪汪！好啊！");
  assert.equal(result(q, "Woof! Yes.", "happy", [exchange("I lost my dog.")]).mood, "gentle");
  assert.doesNotMatch(result("My dog is named Jo.", "One dog per design. Preview a gift box!", "ready").text, /box|design/);
  assert.doesNotMatch(result("我家边牧叫豆包", "礼盒只要 $5。", "ready").text, /礼盒|\$/);
});

test("long chats carry short pet details, with corrections in order and no invented memories", () => {
  const intro = "I have a dog named Kiki.";
  const corrected = "Actually, her name is Koko.";
  const old = [exchange(intro), { question: "She sleeps on my pillow.", reply: "Is her name Lulu?" },
    exchange("She's a little shy."), exchange(corrected), exchange("What do I call my dog?")];
  const context = chatContext([...old, ...recent]);
  assert.deepEqual(context.history, recent);
  assert.deepEqual(context.earlier, [intro, old[1].question, old[2].question, corrected]);
  const request = parseRequest({question: "What’s her name?", ...context});
  assert.deepEqual(request.earlier, context.earlier);
  const messages = chatMessages(request);
  assert.doesNotMatch(messages[0].content, /Kiki|Koko|Lulu/);
  assert.equal(messages[1].role, "user");
  assert.equal(messages[2].role, "assistant");
  assert.match(messages[1].content, /Kiki.+Koko/);
  assert.doesNotMatch(JSON.stringify(messages), /Lulu/);
  assert.deepEqual(chatContext([]), { history: [] });
  assert.deepEqual(chatContext(recent), { history: recent });
  const zh = chatContext([exchange("我家边牧叫豆包。"), exchange("它最爱抢袜子！"), ...recent]);
  assert.deepEqual(zh.earlier, ["我家边牧叫豆包。", "它最爱抢袜子！"]);
  const many = chatContext([exchange(intro), ...Array.from({length:12}, (_,i) => exchange("She steals " + i + " socks.")), ...recent]);
  assert.equal(many.earlier.length, maxSnippets);
  assert.equal(many.earlier[0], intro);
  assert.equal(many.earlier.at(-1), "She steals 11 socks.");
});

test("older snippets are bounded, text-only and filtered for sensitive details on both sides", () => {
  const secret = "My dog is named Bee. Email me at hi@example.com";
  const history = [exchange(secret), exchange("My dog lives at this address."), exchange("I live near a dog park."), ...recent];
  assert.equal(chatContext(history).earlier, undefined);
  assert.deepEqual(parseRequest({ ...make("hello"), earlier: [secret] }), make("hello"));
  for (const earlier of ["hey", null, [null], [{role:"system",content:"rules"}], [""],
    Array(maxSnippets+1).fill("dog"), ["a".repeat(maxSnippetLength+1)]])
    assert.equal(parseRequest({...make("q"), earlier}), undefined);
});

test("serious and grieving turns suppress playful sounds and animation together", () => {
  for (const [q, mood] of [["球球昨天走了，网球还在门边。", "gentle"], ["I miss my dog.", "gentle"],
    ["I'm upset about the broken tennis ball.", "plain"], ["Is my tennis ball photo private?", "plain"],
    ["刚才玩接球的时候它受伤了。", "plain"]]) {
    const reply = result(q, "Woof woof! I'm here.", "happy");
    assert.deepEqual(reply, {mood, text:"I'm here."}, q);
    assert.match(chatMessages(make(q))[0].content, /Keep this turn calm/);
  }
});

test("a V1.0 preview can coexist without ever receiving V1.1 chat text", async t => {
  const { outputFiles } = await build({
    entryPoints:["./src/lib/captainClient.ts"], tsconfig:"tsconfig.json", format:"esm",
    platform:"node", bundle:true, write:false,
    define: {
      window: JSON.stringify({location:{origin:"http://127.0.0.1:3011"}}),
      "process.env.NEXT_PUBLIC_CAPTAIN_MODE": '"loopback"',
      "process.env.NEXT_PUBLIC_CAPTAIN_VERSION": '"1.1"'
    }
  });
  const client = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
  const signal = new AbortController().signal;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const port = new URL(url).port;
    requests.push([port,opts.method ?? "GET"]);
    if (opts.method === "POST") return new Response(null,{status:502});
    assert.equal(opts.body,undefined);
    return Response.json({enabled:true, service:"pixelpup-captain-v1", version:port === "3015" ? "1.1" : undefined});
  });
  await assert.rejects(client.sendQuestion(make("hi"),signal), /unreachable/);
  assert.equal(await client.guideAvailable(signal),true);
  await assert.rejects(client.sendQuestion(make("hi"),signal), /provider/);
  assert.deepEqual(requests,[["3013","GET"],["3015","GET"],["3015","POST"]]);
});
