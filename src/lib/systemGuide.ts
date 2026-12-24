import type { Topic, Answer } from "./captainGuide";
// The system-mode guide has no account or order access and receives no private attachments.
export function systemGuide(topic: Topic, question: string, zh: boolean): Answer | undefined {
  const answer = (en: string, cn: string, label: string, labelZh: string, href: string): Answer => ({
    topic,
    text: zh ? cn : en,
    link: { label: zh ? labelZh : label, href },
  });
  if (
    /track|my (order|parcel|package)|where.*(box|order)|delivery status|运到|进度|物流|快递|包裹|我的订单/i.test(
      question,
    )
  )
    return answer(
      "Only you can see your order timeline. Sign in to see the latest workshop and delivery updates. This demo does not ship real parcels.",
      "我看不到你的私人订单。登录后可以查看制作和配送进度，当前是本机演练，不会真实发货。",
      "My orders",
      "我的订单",
      "/orders/",
    );
  if (
    /refund|broken|damag|missing item|wrong item|cancel order|退[换款货]|坏了|少发|破损|补发/i.test(question)
  )
    return answer(
      "Open the affected order to request help with a gift. For a top-up, open the payment under Credits. A request stays under review until confirmed.",
      "礼盒问题请从对应订单发起售后。充值问题请从积分页打开付款记录。处理结果以审核记录为准。",
      "Get help",
      "人工支持",
      "/account/#support",
    );
  if (topic === "privacy" || topic === "save")
    return answer(
      "Box Studio previews a photo on this device. Saving to My pups keeps a private copy. Creation and public gallery permission are separate choices. You can remove a photo in My pups.",
      "试摆照片只保留在浏览器。确认保存后才进入私人档案。创作处理和公开展示分别授权，可以在档案中移除照片。",
      "My pups",
      "我的档案",
      "/account/",
    );
  if (/credit|sticker|avatar|portrait|充值|积分|表情包|头像|肖像/i.test(question) || topic === "styles")
    return answer(
      "Pick a portrait for gifts or six stickers for messages. Check the current credit price and trial options before confirming. Local examples use your photo in a layout.",
      "可以为礼盒制作肖像，或做六枚聊天表情。确认前会列出当前积分和试作资格。本地演练使用照片排版。",
      "See creative options",
      "查看创作项目",
      "/skills/",
    );
  if (
    topic === "order" ||
    topic === "choose" ||
    topic === "compare" ||
    topic === "coreDeluxe" ||
    topic === "core" ||
    topic === "deluxe" ||
    topic === "memorial" ||
    /price|cost|价格|多少钱|下单/.test(question)
  )
    return answer(
      "Build a box with a photo or portrait. Check every print side before confirming delivery details. See available boxes and prices below. Checkout and shipping are simulated.",
      "照片或肖像都可以定制。先逐面核对，再确认收件信息。可选盒型和价格以礼盒页为准，结账与物流均为演练。",
      "Compare boxes",
      "查看礼盒",
      "/boxes/",
    );
}
