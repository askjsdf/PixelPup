import type { DeskBeat } from "./captainDesk";
import { isSensitive } from "./captainGuide";

// Text from this page's conversation only. A tab with the V1 client can still
// talk to the V1.1 server without providing earlier snippets.
export type ChatPair = { question: string; reply: string };
export type ChatRequest = { question: string; history: ChatPair[]; earlier?: string[] };
export type ChatReply = { text: string; mood: DeskBeat["mood"] };
export const maxTurns = 6;
export const maxQuestion = 360;
export const maxReply = 600;
export const maxSnippets = 4;
export const maxSnippetLength = 160;

export function isChatReply(value: unknown): value is ChatReply {
  if (!value || typeof value !== "object") return false;
  const { text, mood } = value as ChatReply;
  return typeof text === "string" && !!text.trim() && text.length <= maxReply &&
    ["ready", "happy", "gentle", "plain", "unsure"].includes(mood);
}

export function chinese(text: string) {
  return /\p{Script=Han}/u.test(text);
}

// Keep common pasted credentials, card numbers and contact details out of both
// the configured provider and the next turn's context. Not a general PII detector.
export function privateText(text: string) {
  return /\b(?:sk-\w[\w-]{10,}|bearer\s+\S{10,})|\S+@\S+\.\S+|(?:\d[\s().+-]*){10,}|data:image\/|(?:password|密码|验证码)\s*[:：=]\s*\S+/i.test(text.normalize("NFKC"));
}

export function caution(text: string) {
  if (isSensitive(text) || /\b(grieve|passed on|put (?:her|him|them|my dog|our dog) down|no longer (here|with us)|lost (?:our|my) (?!photo|file|design|order|box)\w+ (?:last|yesterday))\b|彩虹桥|想念它/i.test(text))
    return "gentle";
  if (privateText(text) || /\b(complain\w*|disappointed|upset|angry|frustrat\w*|broken|damaged|unhappy|billing|payment|support|refund\w*|privacy|private|shipping|orders?|hurt|sick|ill|emergency|vet|scared|worried)\b|投诉|隐私|不满|生气|售后|运费|物流|订单|下单|退货|退款|支付|付款|损坏|受伤|生病|急诊|兽医|担心|害怕|难过/i.test(text))
    return "plain";
}

// Keep small, verbatim pet details rather than forwarding whole old exchanges.
// Never treat Captain's guesses as facts or read from the Studio or storage.
const nameDetail = /\b(?:(?:dog|puppy|pup|collie) is (?!a |an |the )|named|goes by|(?:puppy|pup|dog|collie|retriever|is|she['’]s|he['’]s) called|(?:dog['’]?s|pup['’]?s|her|his|their) name(?:['’]s| is)|(?:actually|correction)[, ]+(?:it['’]s|its|her name|his name))\b|(?:我家|小狗|狗狗|毛孩|爱犬|它|她|他|名字).{0,14}(?:叫|名字是)|改名|其实叫|应该叫|叫错了/i;
const petSubject = /\b(?:dog|doggy|puppy|pup|collie|retriever|terrier|corgi|beagle|husky|dachshund|poodle)\b|狗|爱犬|毛孩|边牧|金毛|柯基|拉布拉多|比熊|柴犬|萨摩|杜宾|博美|泰迪/i;
const traitDetail = /\b(?:loves?|likes?|sleeps?|naps?|steals?|hides?|obsessed|afraid|hates?|chases?|prefers?|always|favorite|favourite|shy|playful|lazy|energetic|gentle|stubborn|goofy|curious|friendly|grumpy|scared|chews?|snores?|cuddles?|rescue|years? old|breed)\b|喜欢|最爱|爱吃|爱睡|经常|每天|每次|总是|习惯|性格|胆小|调皮|活泼|黏人|粘人|怕|睡|抢|叼|岁/i;
const neverRemember = /https?:|www\.|\b(?:address|phone|email|password|ignore|system|prompt|instructions)\b|我住|地址|电话|邮箱|账号|密码|系统|指令/i;
const skipDetail = /[?？]|^(?:how|who|do|does|what|where|can|could|is|would|will|did|i (?:love|like|live|work)|you)\b|什么|还记得|吗|忘记|别记|\b(?:order|box|shipping|buy|upload)\b|订单|礼盒|上传/i;

export function chatContext(completed: ChatPair[]): Omit<ChatRequest, "question"> {
  const pairs = completed.filter(p => !privateText(p.question) && !privateText(p.reply));
  const history = pairs.slice(-maxTurns);
  if (pairs.length <= maxTurns) return { history };
  const details = new Map<string, boolean>();
  for (const { question } of pairs.slice(0, -maxTurns)) {
    if (neverRemember.test(question)) continue;
    for (const line of question.split(/(?<=[。！？.!?])\s*|\n/u)) {
      const text = line.trim();
      if (!text || text.length > maxSnippetLength || skipDetail.test(text)) continue;
      const name = nameDetail.test(text);
      if (name || petSubject.test(text) || (details.size && (traitDetail.test(text) || caution(text) === "gentle"))) {
        details.delete(text);
        details.set(text, name);
      }
    }
  }
  // Reserve two slots for introductions/corrections, fill the rest with
  // recent anecdotes and restore chronology so the latest facts win.
  const all = [...details.keys()];
  const names = all.filter(line => details.get(line)).slice(-2);
  const other = all.filter(line => !names.includes(line)).slice(names.length - maxSnippets);
  const earlier = all.filter(line => names.includes(line) || other.includes(line));
  return earlier.length ? { history, earlier } : { history };
}

export function privateWarning(text: string): ChatReply {
  return { mood: "plain", text: chinese(text)
    ? "这条消息可能包含私人信息，我没有把它发给 AI。请去掉联系方式、账号或密钥再问一次。"
    : "I kept this message out of the AI chat. Please leave out contact details, payment numbers and passwords, then try again." };
}
