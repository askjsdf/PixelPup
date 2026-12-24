import type { BoxTierId } from "@/types/studio";
import { TIER_SPECS } from "./brandData";
import { finishes, looks, studioUrl } from "./looks";

export type Topic = BoxTierId | "choose" | "compare" | "coreDeluxe" | "loss" | "photo" | "styles" | "order" | "privacy"
  | "save" | "note" | "captain" | "gallery" | "greeting" | "start" | "unknown" | "multiple" | "thanks"
  | "pup" | "friend" | "fetch" | "recall";
export type Suggestion = { label: string; topic: Topic };
export type Answer = {
  topic: Topic;
  text: string;
  steps?: string[];
  choices?: Suggestion[];
  link?: { label: string; href: string };
  showcase?: BoxTierId | "compare" | "styles" | "photo" | "gallery" | "captain";
};
export type GuideContext = {
  path: string;
  tier?: BoxTierId;
  style?: string;
  look?: string;
  uploaded?: boolean;
};

const choose: Suggestion = { label: "Help me choose", topic: "choose" };
const compare: Suggestion = { label: "Compare boxes", topic: "compare" };
const photo: Suggestion = { label: "Photo tips", topic: "photo" };
const styles: Suggestion = { label: "Art styles", topic: "styles" };
const save: Suggestion = { label: "Save my design", topic: "save" };
const note: Suggestion = { label: "Add a note", topic: "note" };
const order: Suggestion = { label: "Can I order?", topic: "order" };
const memory: Suggestion = { label: "Write a memory", topic: "note" };
const occasions: Suggestion[] = [
  { label: "A birthday", topic: "core" },
  { label: "Cozy nights in", topic: "deluxe" },
  { label: "In memory", topic: "memorial" },
];

const price = (id: BoxTierId) => TIER_SPECS[id].priceUsd;
const tierNames = { core: "Core", memorial: "Always By Your Side", deluxe: "Deluxe" };
const details = {
  core: "A bandana for your pup, a tote for you. Core also includes a shaped pillow, a bag charm and a portrait card with stickers.",
  deluxe: "Deluxe includes a bandana, tote, shaped pillow, bag charm, portrait card with stickers and a 40 × 50 inch flannel blanket. Save me a spot on the couch!",
  memorial: "Always By Your Side includes a window suncatcher, pillow, tote, bag charm, remembrance card and a portrait card with room for a favorite memory.",
};

// Only react to details in this message. The offline guide has no chat memory.
function pupReply(question: string, zh: boolean) {
  const q = normalized(question);
  if (/\bpillows?\b|枕头/.test(q)) return zh
    ? "论睡觉，你家这位很懂。枕头最舒服的地方，当然是正中间。"
    : "Your pup has excellent taste. The best part of a pillow is right in the middle.";
  if (/\bsocks?\b|袜子?/.test(q)) return zh
    ? "袜子嘛，在我们狗狗眼里，那是有你味道的宝贝。"
    : "Socks smell like a dog’s favorite human. That makes them treasure in my book.";
  if (/\b(tennis balls?|fetch)\b|网球|藏球|把球/.test(q)) return zh
    ? "说到球，我跟你家这位肯定有得聊。我连睡觉都想给网球留个位置。"
    : "Your pup and I could talk tennis balls all day. I’d even make room for one on my pillow.";
  return zh ? "很高兴认识你家这位！我是 Captain，那只海盗脸边牧。"
    : "A big hello to your pup from Captain, the Border Collie with the pirate patch!";
}

// Quick replies and the offline guide never leave the browser.
export function answerFor(topic: Topic, context: GuideContext, question = ""): Answer {
  const path = context.path.split("?")[0].replace(/^#/, "").replace(/\/$/, "");
  const studio = path === "/studio";
  const look = looks.find(dog => dog.id === context.look || path === "/gallery/" + dog.id);
  const finish = finishes.find(style => style.id === context.style);
  const preview = (tier = context.tier ?? look?.tier ?? "core") => look
    ? studioUrl(look, finish?.id ?? look.style, tier)
    : "/studio/?tier=" + tier + (finish ? "&look=captain&style=" + finish.id : "");
  const link = (label: string, href: string) => studio || path === href.replace(/\/$/, "")
    ? undefined : { label, href };
  const open = link("Open Box Studio", preview());
  switch (topic) {
    case "greeting":
      return { topic, text: "Woof! Hi, I’m Captain. I’m all ears." };
    case "pup":
      return { topic, text: pupReply(question, false) };
    case "friend":
      return { topic, text: "Absolutely! I’d even share my tennis ball. The good one." };
    case "fetch":
      return { topic, text: "Fetch is my specialty. Catching the ball is easy. Letting go takes practice." };
    case "recall":
      return { topic, text: "I’m using the offline guide right now. I can’t look back at earlier messages, so I won’t guess." };
    case "choose":
      return { topic, text: "What’s the occasion? I’ll help you find a box that fits.", choices: occasions };
    case "compare":
      return { topic, showcase: topic,
        text: "Core has five gifts. Deluxe adds a blanket. Always By Your Side swaps the bandana for a suncatcher and adds a remembrance card. Estimates exclude shipping.",
        link: link("See every gift", "/boxes/#compare"), choices: [choose, order] };
    case "coreDeluxe":
      return { topic, showcase: "compare",
        text: `The blanket! Deluxe adds a 40 × 50 inch flannel throw to Core’s five gifts for about $${price("deluxe") - price("core")} more before shipping.`,
        link: link("See every gift", "/boxes/#compare"), choices: [choose, order] };
    case "loss":
      return { topic, text: "I’m so sorry. I’m here if you’d like to tell me about them." };
    case "core":
    case "deluxe":
    case "memorial":
      return { topic, showcase: topic, text: details[topic],
        link: link("Preview " + tierNames[topic], preview(topic)), choices: topic === "memorial" ? [memory, photo] : [note, compare] };
    case "photo":
      return { topic, showcase: topic, text: context.uploaded
        ? "Choose “Crop,” then drag the photo to center one face. Leave room for both ears and the chin. Select “Use crop” to finish."
        : "Pick a clear photo in soft daylight. Leave a little space around the ears and chin. In Box Studio, choose “Use my photo” for a JPG, PNG or WebP up to 12 MB.",
        link: open, choices: [styles, { label: "Is my photo private?", topic: "privacy" }] };
    case "styles":
      return { topic, showcase: "styles",
        text: context.uploaded
          ? "Try a color filter on your photo. If you’ve applied one, “Back to photo” removes it. The AI portraits are samples only."
          : "Try Night Ink for bold outlines or Watercolor for soft curls. AI portraits are for sample dogs only. You can try color filters on your own photo.",
        link: path === "/styles" ? open : link("Compare styles", "/styles/"), choices: [photo, choose] };
    case "multiple":
      return { topic, text: "Each design features one dog. If two pups share a photo, use “Crop” to frame one face at a time.",
        link: open, choices: [photo, save] };
    case "order":
      return { topic, text: "Orders aren’t open yet. You can design and save a box for free. Shipping costs, delivery dates and return terms are still being finalized.",
        choices: [compare, save] };
    case "privacy":
      return { topic, text: "Your photo stays in this browser. If you want to keep your design, save a JPG before you leave.",
        choices: [save, photo] };
    case "save":
      return { topic, text: "For the picture alone, choose “Save portrait.” To save your gift list and estimated price too, follow these steps.",
        steps: ["Open “Review my box” in Box Studio.", "Check your gifts and choose “Save box summary.”", "Keep a separate copy of your note. Neither JPG includes it."],
        link: open, choices: [note, order] };
    case "note":
      return { topic, text: "In Box Studio, select “Write a note.” You have 140 characters on the back of the portrait card. A nickname or a favorite memory can be enough.",
        link: open, choices: [save, photo] };
    case "captain":
      return { topic, showcase: topic, text: "I’m Captain, PixelPup’s virtual guide. A real black-and-white Border Collie inspired me, pirate patch and all. I take fetch very seriously.",
        link: link("Meet Captain", "/story/") };
    case "gallery":
      return { topic, showcase: topic, text: "Look for Onyx on the bag charm and Peach on the blanket. The four gallery stories are AI-created examples of how the gifts could look.",
        link: link("Explore the gallery", "/gallery/"), choices: [styles, compare] };
    case "start":
      return { topic, text: "You can preview the whole gift box for free.",
        steps: ["In Box Studio, choose “Use my photo” and add a picture of one dog.", "Enter your pup’s name and pick a box.", "Add a note if you like, then choose “Review my box.”"],
        link: open, choices: [choose, photo, styles] };
    case "thanks":
      return { topic, text: "Anytime. I’ll be right here if you need me." };
    case "unknown":
      return { topic, text: "I don’t have an answer for that in this preview. I can help with photos, gift boxes or shipping.", choices: [choose, photo, { label: "Orders & shipping", topic: "order" }] };
  }
}

const normalized = (input: string) => input.normalize("NFKC").toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();

// A hello on its own gets a hello back. Leave "Hello, how do I upload?"
// to the usual intent rules, even when Captain is addressed by name.
function isGreeting(q: string) {
  const words = q.replace(/[\p{P}\p{S}\p{M}\s]+/gu, " ").trim()
    .replace(/^(?:captain|船长)\s*|\s*(?:captain|船长)$/g, "").trim();
  return /^(?:(?:hi+|hey+|hello+|hiya|howdy)(?: there)?|good (?:morning|afternoon|evening)|are you there|(?:woof ?){1,3})$/.test(words)
    || /^(?:(?:汪{1,3}\s*)?(?:你好|您好|嗨|哈喽|哈啰|早上好|晚上好|在吗|在不在)[呀啊哇嘛]?|汪{1,3})$/.test(words);
}

// Asking Captain to recall a name is different from remembering a lost dog.
function isRecall(q: string) {
  return /\b((do|did|can|could|will|would|dont|cant) you (still )?(remember|recall)|what did i (say|tell|name|call)|what(s| is| was) (my|our|his|her|its|their) ((dog|pup|puppy|pet)s? )?(name|favou?rite)|what (does|did) (he|she|my dog) (like|love))\b/.test(q)
    || /还记得|你.{0,3}(记得|记住|忘了)|刚才.{0,6}(说了什么|说过什么)|(?:它|他|她|狗狗?|我家.{1,6})(?:的名字是|叫|最?喜欢|最?爱)(?:什么|啥|哪)/.test(q);
}

function dogChat(q: string): Topic | undefined {
  if (isRecall(q)) return "recall";
  if (/\b(sick|hurt|ill|worried|scared)\b|生病|受伤|担心|叫不醒/.test(q)) return;
  if (/\b(be|become|make) (?:[\w-]+ ){0,3}(friends?|buddies|pals?)\b|(?:做|当|成为|交)(?:.{0,5}的)?个?好?朋友/.test(q)
    && !/\b(dont|doesnt|wont|not|never)\b|(?<!想)不想|(?<!愿)不愿|(?<!要)不要/.test(q)) return "friend";
  if (/\b(i|we) (have|got|adopted|own) (?:[\w-]+ ){0,4}(dog|pup|puppy)\b/.test(q)
    || /\b((my|our) (dog|pup|puppy|pet)s? (name|is|named|called)|(his|her|its) name is|meet my (dog|pup|puppy))\b/.test(q)
    || /(?:我家|我的|我有|我养|这是|咱家).{0,12}(?:叫|名字是)|(?:它|他|她)(?:叫|的名字是)|我(?:家)?(?:有|养了)一?只.{0,5}(?:狗|犬|边牧)/.test(q)
    || /(?:我家|狗狗?|毛孩|它|他|她).{0,10}(?:喜欢|最爱|总是|经常|会把|叼|藏|睡在|抢球)/.test(q)) return "pup";
  if (/\b(fetch|tennis balls?|play ball|catch this|(?:returns?|catch|throw|chase) (?:the |a |my |your |his |her )?ball)\b|[网玩接扔抛捡]球/.test(q)) return "fetch";
  if (/\b(he|she|it|(?:my|our) (?:\w+ ){0,2}\w+) (loves?|likes?|hides?|sleeps?|steals?|plays?|enjoys?|chases?|barks?)\b/.test(q)) return "pup";
}

// A keepsake inquiry should feel quiet without presuming a personal loss.
// Keep this signal independent of routing so a shipping question can also be quiet.
const keepsake = /\b(memorials?|remembrance|in memory|write a memory|tribute|rainbow bridge|suncatcher|always by your side|keepsake box)\b|纪念|缅怀|悼念|追思|窗挂|彩虹桥|汪星/;
const bereavement = /\b(passed away|died|deceased|bereavement|grieving|grief|put (her|him|them|my dog|our dog) to sleep|crossed (the )?rainbow bridge)\b|离世|去世|过世|病逝|已故|丧宠|永别|安乐死/;
const goodbye = /\b(lost|said goodbye to) (my|our|a) (beloved |little |sweet )?(dog|pup|puppy|pet|best friend|girl|boy)\b(?! (photo|picture|image|file|portrait|name|design|order|box))/;
const gone = /\b(my|our) (dog|pup|puppy|pet) (is gone|passed|is no longer with us)\b|失去(了)?(我的|我家)?(狗|宠物|爱犬)|(?:我家|狗狗?|爱犬|毛孩|宠物|它|他|她)[^叼带抢拿偷抱咬跑]{0,9}(走了|不在了|离开了)|(?:昨天|今天|上周|上个月|去年|刚刚)(?:就)?走了/;
const miss = /\b(miss|missing) (my|our) (dog|pup|puppy|pet|best friend)\b|想念(我的|我家)?(狗|爱犬|宠物)/;

function memoryTopic(q: string) {
  if (goodbye.test(q) || gone.test(q)) return "loss";
  if (!keepsake.test(q) && (bereavement.test(q) || miss.test(q))) return "loss";
  if (keepsake.test(q) || (/\bremember (her|him|them|my|our)\b/.test(q) && !isRecall(q))) return "memorial";
}

export function isSensitive(question: string): boolean {
  return !!memoryTopic(normalized(question));
}

export function understand(question: string, context: GuideContext, previous?: Topic): Topic {
  const q = normalized(question);
  if (isGreeting(q)) return "greeting";
  if (/\b(private|privacy|safe|secure|stored|store|delete|servers?|keep my photo|upload(ed)? to (a |your |the )?(cloud|server)|where.*photo.*go)\b|隐私|保存照片吗|保存我的照片|安全|服务器|删除|存储|云端/.test(q)) return "privacy";
  if (/\b(discounts?(?! my| her| his| their)|coupons?|promo code|ship\w*|deliver\w*(?! (?:guy|man|driver|person)\b)|refund\w*|orders?|buy|checkout|purchase|pay\w*|tracking|arriv\w*|how long does it take)\b|^how long\??$/.test(q)
    || /\breturns?\b(?! (?:the |a |his |her |my |your |this |that )?(?:tennis )?(?:ball|toy|frisbee|stick|home|to)\b)/.test(q)
    || /物流|下单|购买|买到|发货|到货|送达|快递(?!员|小哥)|运费|退换|退款|退货|订单|配送|支付|付款|包邮|免邮|折扣|优惠/.test(q)) return "order";
  const tribute = memoryTopic(q);
  if (tribute === "loss") return tribute;

  if (/\b(save|download|export|jpg summary|summary|print out|share (my|the) (design|box|portrait))\b|保存|下载|分享|导出/.test(q)) return "save";
  if (/\b(two|three|[2-9]|both|multiple|more than one|several|how many)\b.{0,22}\b(dog|pet|pup)\w*|[二两三几多2-9]只|多犬|双宠|多宠/.test(q)) return "multiple";
  if (/\b(note|message|write|greeting|inscription|card text|personalize (my |the )?card)\b|写卡|贺卡|留言|寄语|祝福语/.test(q)) return "note";
  if (/\b(who are you|what are you|your name|real person|are you (a |an )?(ai|bot|human|dog|real))\b|你是谁|你叫什么|真人吗|真狗/.test(q)) return "captain";

  const core = /\bcore\b|基础款?|标准款/.test(q);
  const deluxe = /\bdeluxe\b|豪华款?|尊享款/.test(q);
  if (core && deluxe) return tribute || /\ball three\b|三款|全部/.test(q) ? "compare" : "coreDeluxe";
  if (tribute) return core || deluxe ? "compare" : tribute;

  if (/\b(crop\w*|upload|uploading|jpeg|jpg|png|webp|which photo|what (kind of )?photo)\b|上传|裁剪|裁切/.test(q)) return "photo";
  if (/\b(styles?|art|illustrat\w*|draw\w*|paint\w*|ai|filters?|watercolou?r|varsity|night ink|pop check|portraits?)\b|画风|风格|插画|绘画|滤镜|画像|水彩/.test(q)) return "styles";
  // FAQ requests still win. A name shared with a gallery dog or a sofa in a
  // story is only a shopping hint when there is no explicit dog chat.
  const chat = dogChat(q);
  if (/\b(gallery|examples?|inspiration|customer photos)\b|画廊|案例|灵感/.test(q)
    || (!chat && /\b(onyx|peach|dot|otto)\b/.test(q))) return "gallery";
  if (/\b(photos?|pictures?|images?|pics?|uploaded|my own dog)\b|照片|相片|拍照|图片/.test(q)) return "photo";
  if (/\b(compare|differences?|vs|versus|each box|all three)\b|比较|区别|对比|差异/.test(q)) return "compare";
  if (deluxe || (!chat && /\b(blanket|cozy|couch|sofa|snuggle\w*)\b|毯子|毛毯|沙发/.test(q))) return "deluxe";
  if (core || (!chat && /\b(birthday|adoption|everyday|bandana|budget|cheapest|cheaper)\b|生日|领养|领巾|便宜/.test(q))) return "core";
  if (/\b(prices?|pricing|costs?|how much(?! (?:\w+ ){1,3}(?:loves?|likes?|enjoys?)\b)|include\w*|inside|contents|whats in|comes (in|with)|items)\b|价格|多少钱|价钱|售价|多贵|包含|里面/.test(q)) {
    if (context.tier && /\b(my|this|current|selected) box\b|当前|我选|我的礼盒/.test(q)) return context.tier;
    if (previous === "loss") return "memorial";
    if (previous === "core" || previous === "deluxe" || previous === "memorial" || previous === "coreDeluxe") return previous;
    return context.tier ?? "compare";
  }
  if (!chat && previous === "choose" && /\b(me|myself|friend|family|just because|gift)\b|自己|朋友|家人/.test(q)) return "core";
  if (/\b(get started|start(?! a friendship)|design|customi[sz](e|ing|ation)|how (does|do) (it|this|you|pixelpup|the studio|the boxes) work|for someone else)\b|怎么开始|如何开始|定制|送给别人/.test(q)) return "start";
  if (/\b(choose|pick|recommend\w*|which|gifts?|box(es)?)\b|推荐|怎么选|礼盒|送礼/.test(q)) return "choose";
  if (chat) return chat;
  if (/\b(thanks|thank you|thx)\b|谢谢|感谢/.test(q)) return "thanks";
  if (/\b(captain|your story)\b|船长/.test(q)) return "captain";
  if (/^((?:box )?studio|开始)[?!.。]*$/.test(q)) return "start";
  return "unknown";
}

// Short text fallback for Chinese queries. The storefront and quick chips are English.
export function localChinese(topic: Topic, question = ""): string {
  switch (topic) {
    case "greeting": return "汪！我是 Captain，两只耳朵都在听呢。";
    case "pup": return pupReply(question, true);
    case "friend": return "当然愿意！朋友可以跟我轮流玩网球，连我最宝贝的那颗也行。";
    case "fetch": return "接球是我的强项。至于松口嘛，还得练练。";
    case "recall": return "我现在用的是本地指南，读不到前面的聊天内容，就不乱猜啦。";
    case "loss": return "听到这个消息，我很难过。想念它的时候，哪怕只是坐一会儿也好。";
    case "order": return "还没有开放下单或支付。预览和保存是免费的，运费、送达时间与退换政策仍在确认。";
    case "privacy": return "工作台里的照片只在当前浏览器中处理。请不要在对话里输入联系方式、地址或支付信息。";
    case "multiple": return "一份设计只放一只狗狗。合照可以用 Crop 裁出其中一张小脸。";
    case "photo": return "选一张自然光下的清晰照片，给耳朵和下巴留点空间。在 Box Studio 点 Use my photo，支持 12 MB 以内的 JPG、PNG 或 WebP。";
    case "styles": return "四种插画是样例。自己的照片可以在工作台裁切、试滤镜、预览礼盒，目前不能生成新插画。";
    case "save": return "用 Save portrait 保存肖像，或在 Review my box 中点 Save box summary 保存含礼品和预估价的图片。贺卡文字请另外保存。";
    case "note": return "在 Box Studio 中点 Write a note，可以在肖像卡背面写下最多 140 个字符。";
    case "captain": return "我是 Captain，PixelPup 的虚拟向导。我的原型是一只黑白海盗脸边牧，最爱接网球。";
    case "gallery": return "画廊中的四组场景都是 AI 创作的示例。Captain 相册里是我的真实照片。";
    case "core": return `Core 预估 ${price("core")} 美元，含抱枕、帆布包、狗狗领巾、挂件和肖像卡贴纸套组，未含运费。`;
    case "deluxe": return `Deluxe 预估 ${price("deluxe")} 美元，未含运费。比 Core 多一条 40 × 50 英寸的法兰绒毯。`;
    case "memorial": return "Always By Your Side 是一份纪念礼盒，里面有捕光窗挂和纪念卡。你也可以在肖像卡背面写下和它的回忆。";
    case "compare": case "coreDeluxe": case "choose":
      return `预估价（美元，不含运费）为 Core ${price("core")}、纪念款 ${price("memorial")}、Deluxe ${price("deluxe")}。Deluxe 比 Core 多一条毯子。`;
    case "thanks": return "不用客气，我就在这儿。";
    case "start": return "可以在 Box Studio 里选一张狗狗的照片，输入名字，再免费预览、保存礼盒。";
    default: return "本地指南可以解答照片、礼盒和保存预览等常见问题。";
  }
}
