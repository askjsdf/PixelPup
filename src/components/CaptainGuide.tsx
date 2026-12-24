"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftToLine, ArrowRight, ArrowRightToLine, ArrowUpRight, ChevronDown, RotateCcw, Truck } from "lucide-react";
import {systemGuide} from "@/lib/systemGuide"
import { answerFor, localChinese, understand, type Answer, type GuideContext, type Suggestion, type Topic } from "@/lib/captainGuide";
import { caution, chatContext, chinese, maxQuestion, privateText, privateWarning } from "@/lib/captainChat";
import { guideAvailable, offline, sendQuestion } from "@/lib/captainClient";
import { mountDesk, type DeskBeat } from "@/lib/captainDesk";
import { artUrl, captainPhoto, looks } from "@/lib/looks";
import { Heart } from "./Ink";
import { CaptainAtEdge, CaptainFigure } from "./CaptainAtEdge";
import { TennisBallInk } from "./TennisCursor";
import { GuideShowcase } from "./GuideShowcase";
import s from "./CaptainGuide.module.css";

const boxes = {
  core: { label: "Core", image: "/captain/box.webp" },
  memorial: { label: "Always By Your Side", image: "/captain/memorial.webp" },
  deluxe: { label: "Deluxe", image: "/captain/deluxe.webp" },
};
type Starter = Suggestion & { image: string };
type Turn = {
  source: "ai" | "guide" | "pending" | "fallback" | "shortcut" | "private";
  issue?: string;
  question: string;
  answer: Answer;
  beat: DeskBeat;
  context: GuideContext;
};
type Ask = (question: string, topic?: Topic) => void;
type StudioOptions = Omit<GuideContext, "path">;

function PawPrint() {
  return <svg aria-hidden="true" viewBox="0 0 35 32" className={s.paw} fill="currentColor">
    <path d="M5 24Q5 21 10 18C13 15 12 12 17 12C23 12 23 18 27 19C34 26 28 33 22 30C18 28 16 28 11 30C7 31 4 28 5 24Z"/>
    <ellipse cx="4.7" cy="13" rx="3.4" ry="4.6" transform="rotate(-22 4.7 13)"/>
    <ellipse cx="12.6" cy="5.6" rx="3.7" ry="5.1" transform="rotate(-7 12.6 5.6)"/>
    <ellipse cx="22.2" cy="5.6" rx="3.6" ry="5.1" transform="rotate(10 22.2 5.6)"/>
    <ellipse cx="30" cy="13" rx="3.4" ry="4.8" transform="rotate(25 30 13)"/>
  </svg>;
}

function Ball() {
  return <svg aria-hidden="true" viewBox="-16 -16 32 32" className={s.tennis}><TennisBallInk/></svg>;
}

function Underline() {
  return <svg aria-hidden="true" viewBox="0 0 140 13" preserveAspectRatio="none" className={s.underline}>
    <path d="M3 10Q59-1 137 5Q63 4 24 12" stroke="currentColor" fill="none" strokeWidth="2.7" strokeLinecap="round"/>
  </svg>;
}

function Starters({ context, ask }: { context: GuideContext; ask: Ask }) {
  const { path, tier, uploaded } = context;
  const dog = looks.find(d => path === "/gallery/" + d.id);
  const portrait = artUrl(dog?.id ?? "captain", dog?.style ?? "pop");
  const pick: Starter = { label: "Help me pick a box", topic: "choose", image: boxes.core.image };
  const compare: Starter = { label: "Compare the three boxes", topic: "compare", image: boxes.deluxe.image };
  const style: Starter = { label: "Show me the art styles", topic: "styles", image: portrait };
  const photo: Starter = { label: uploaded ? "How do I crop my photo?" : "Which photo works best?", topic: "photo", image: captainPhoto() };
  const save: Starter = { label: "How do I save my design?", topic: "save", image: "/captain/designer.webp" };
  let questions: Starter[] = [pick, style, photo];
  let greeting = "Tell me about your dog, or ask me about a box.";
  if (tier) {
    greeting = "Let’s get the little details of your box just right.";
    questions = [photo, { label: "What’s in my box?", topic: tier, image: boxes[tier].image }, save];
  } else if (path === "/boxes") {
    questions = [compare, pick, photo];
  } else if (path === "/help") {
    greeting = "From the first photo to the finishing touches, I can help.";
    questions = [photo, save, compare];
  } else if (path === "/story") {
    questions = [{ label: "Are you a real dog?", topic: "captain", image: "/captain/smile.webp" }, pick, style];
  } else if (path === "/styles" || path.startsWith("/gallery")) {
    greeting = dog ? "Want to try " + dog.name + "’s look with your own pup?" : "Let’s find a look that feels like your dog.";
    questions = [style, photo, pick];
  }
  return <div className={s.welcome}>
    <div className={s.banner}>
      <h3>You ask. <span>I fetch.<Underline/></span></h3>
      <p>{greeting}</p>
      <svg aria-hidden="true" className={s.arc} viewBox="0 0 104 103" fill="none" strokeLinecap="round">
        <path d="M7 92C39 89 81 50 56 43C28 36 46 97 86 36" stroke="#272d37" strokeWidth="2.3" strokeDasharray="5 6"/>
        <path d="M42 22L49 24M48 9L55 16M61 4L62 11" stroke="#bf3b2e" strokeWidth="3"/>
        <g transform="translate(81 22) rotate(39) scale(1.28)"><TennisBallInk/></g>
      </svg>
    </div>
    <div className={s.starters}>
      {questions.map(q => <button key={q.topic} type="button" onClick={() => ask(q.label, q.topic)}>
        <span><img src={q.image} alt=""/></span>{q.label}<ArrowRight aria-hidden="true" size={18}/>
      </button>)}
      <button className={s.delivery} type="button" onClick={() => ask("Orders & shipping", "order")}>
        <Truck size={17} aria-hidden="true"/> Orders &amp; shipping
      </button>
    </div>
  </div>;
}

type Actions = { ask: Ask; minimize: () => void };

function Occasion({ topic }: { topic: Topic }) {
  return <svg aria-hidden="true" viewBox="0 0 86 80" fill="none" stroke="#272d37" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    {topic === "core" ? <>
      <path d="M17 40L18 62Q40 72 69 61L70 40Z" fill="#fff1b7"/>
      <path d="M17 49Q29 46 32 40L56 41Q60 50 69 48M17 55Q42 65 69 54"/>
      <path d="M16 38C19 27 65 25 70 36C74 53 64 52 60 45C56 58 45 54 43 47C38 57 28 55 27 47C19 55 14 50 16 38Z" fill="#f6a9a1"/>
      <path d="M17 37Q40 47 70 36M9 66Q46 76 77 65"/>
      <path d="M40 35L39 21L46 20L47 35Z" fill="#fff"/>
      <path d="M41 17Q35 14 44 4C49 12 50 17 41 17Z" fill="#ed5744"/>
      <path d="M18 17l5 5M28 10l2 6M63 20l6-6M75 25l5-2" stroke="#ce4135"/>
    </> : topic === "deluxe" ? <>
      <path d="M10 57L14 25Q17 19 32 23L68 25Q78 25 73 40L71 61Q72 70 58 66L19 65Q6 67 10 57Z" fill="#a9dfdb"/>
      <path d="M16 28Q12 46 18 57M28 59L63 60M63 34L67 35L66 53" strokeDasharray="4 5" strokeWidth="1.7"/>
      <path d="M46 7C20 9 16 46 43 50Q63 52 66 33C44 42 35 18 46 7Z" fill="#ffde78"/>
      <path d="M58 11L60 16L66 18L60 20L58 25L56 20L51 18L56 16ZM73 5v8M69 9h8" strokeWidth="1.7"/>
    </> : <>
      <path d="M44 5L44 18M40 17Q45 21 48 17M43 59L44 68" strokeWidth="1.9"/>
      <path d="M43 63C27 56 7 30 24 21Q37 15 43 32C49 11 70 18 67 34Q65 45 43 63Z" fill="#f4cbc8"/>
      <path d="M25 31Q24 37 29 42M42 66L39 72L44 77L48 72L42 66Z" fill="white"/>
      <path d="M11 11V23M6 17H16M73 47v14M67 54H80M24 57v8M20 61h8" stroke="#328780" strokeWidth="2"/>
    </>}
  </svg>;
}

function Conversation({ turns, ask, minimize, retry }: Actions & { turns: Turn[]; retry: () => void }) {
  return <div className={s.conversation}>
    {turns.map(({ question, answer, context, beat, source, issue }, i) => {
      const current = i === turns.length - 1;
      return <article key={i} className={s.turn} data-source={source} data-topic={answer.topic} data-gentle={beat.mood === "gentle"}>
        <h3 tabIndex={-1}>{beat.mood === "gentle" ? <Heart className={s.memory}/> : <Ball/>}{question}</h3>
        <div className={s.answer} aria-busy={source === "pending"}>
          {source === "pending" ? <div className={s.waiting}>{answer.text}</div> : <p>{answer.text}</p>}
          {answer.steps && <ol className={s.steps}>{answer.steps.map(step => <li key={step}>{step}</li>)}</ol>}
          {answer.showcase && <div className={s.illustration}><GuideShowcase {...{ answer, context, ask, minimize }}/></div>}
          {!current && answer.link && <Link prefetch={false} href={answer.link.href} onClick={minimize}>
            {answer.link.label}<ArrowUpRight size={15} aria-hidden="true"/>
          </Link>}
          {issue && <div className={s.issue}>{issue}
            {current && <button type="button" onClick={retry}><RotateCcw size={13}/>{chinese(question) ? "用 AI 重试" : "Retry with AI"}</button>}
          </div>}
          {current && answer.choices && <div className={answer.topic === "choose" ? s.occasions : s.choices}>
            {answer.choices.map(({ label, topic }) =>
              <button type="button" key={topic} onClick={() => ask(label, topic)}>
                {answer.topic === "choose" && <Occasion topic={topic}/>}{label}
              </button>)}
          </div>}
        </div>
      </article>;
    })}
  </div>;
}

// The print left on the sill is the subject of this answer. It never uses
// an uploaded photo, including when the visitor has a Studio draft open.
function Find({turn}: {turn?: Turn}) {
  const kind = turn?.answer.showcase;
  const dog = looks.find(d => d.id === turn?.context.look || turn?.context.path === "/gallery/" + d.id);
  const image = kind === "photo" ? captainPhoto() : kind === "captain" ? "/captain/park.webp" :
    kind === "styles" ? artUrl(dog?.id ?? "captain", dog?.style ?? "pop") :
    kind === "gallery" ? looks[0].poster : kind === "compare" ? boxes.deluxe.image :
    kind ? boxes[kind].image : undefined;
  return <g data-part="parcel" transform="scale(0)" stroke="#16171b" fill="white" strokeWidth="2.1" strokeLinejoin="round">
    <path d="M-23-26L23-27L24 25L-22 27Z"/>
    {image ? <image href={image} x="-19" y="-22" width="39" height="38" preserveAspectRatio="xMidYMid slice"/> :
      <path d="M-13-6L13-7M-14 1H13M-12 8L3 7" strokeLinecap="round" fill="none"/>}
    <path d="M0 24C-3 22-8 18-4 17Q-2 16 0 19C5 13 9 19 0 24Z" fill="#db4b3d" stroke="none"/>
  </g>;
}

function Desk({ turn, minimize, writing, quiet, send }: {
  turn?: Turn; minimize: () => void; writing: boolean; quiet: boolean;
  send: React.RefObject<HTMLButtonElement | null>;
}) {
  const stage = useRef<SVGSVGElement>(null);
  const control = useRef<ReturnType<typeof mountDesk> | null>(null);
  // The submit button follows the desk in the DOM. Wait for both sibling refs.
  useEffect(() => {
    if (!stage.current || !send.current) return;
    const desk = mountDesk(stage.current, send.current);
    control.current = desk;
    return () => { desk.destroy(); control.current = null; };
  }, [send]);
  useEffect(() => { control.current?.update(turn?.beat, writing, quiet); }, [turn, writing, quiet]);
  const link = turn?.answer.link;
  return <div className={s.desk}>
    <svg className={s.actor} aria-hidden="true" ref={stage} focusable="false">
      <g data-part="actor" transform="translate(56 76) scale(.59)">
        <CaptainFigure desk><Find turn={turn}/></CaptainFigure>
        <g data-part="accent" opacity="0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5">
          {turn?.beat.mood === "unsure" ?
            <path d="M-72-63C-72-79-49-75-55-64Q-63-58-64-54M-64-47V-46" stroke="#b73c2f"/> :
            turn?.beat.mood === "happy" ?
              <path d="M-61-47C-87-65-74-80-65-64C-60-88-40-72-61-47Z" stroke="#db4b3d"/> :
              <path d="M-82-50L-69-47M-76-68L-64-58M-59-78L-56-66" stroke="#1899a5"/>}
        </g>
      </g>
      <path data-part="trail" d="M0 0" stroke="#159da9" strokeWidth="2" strokeLinecap="round" strokeDasharray="5 6" fill="none"/>
      <g data-part="pitch" transform="scale(0)"><TennisBallInk/></g>
    </svg>
    {link ? <Link href={link.href} prefetch={false} className={s.action} onClick={minimize}>
      <span>{link.label}<Underline/></span><ArrowUpRight size={17} aria-hidden="true"/>
    </Link> : !turn && !quiet && <span className={s.hint} aria-hidden="true">Your turn!
      <svg viewBox="0 0 65 36" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 6Q38-7 55 31L42 25M55 31L56 17"/>
      </svg>
    </span>}
  </div>;
}

// The offline review file uses fragment routes. Only read the route when the visitor opens the guide.
function pagePath() {
  const { pathname, hash } = window.location;
  const path = hash.startsWith("#/") ? hash.slice(1).split(/[?#]/)[0] : pathname;
  return path.replace(/\/$/, "") || "/";
}

export function CaptainGuide({ studio }: { studio?: StudioOptions }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(false);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const lastSent = useRef(-Infinity);
  const active = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<"checking" | "live" | "local" | "disconnected">(offline ? "local" : "checking");
  const send = useRef<HTMLButtonElement>(null);
  const latest = turns.at(-1);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const context: GuideContext = { path: studio ? "/studio" : open ? pagePath() : "/", ...studio };
  const moveLabel = left ? "Move chat to the right" : "Move chat to the left";

  const pending = latest?.source === "pending";
  const quiet = latest?.beat.pace === "quiet" || context.tier === "memorial" || !!caution(draft);

  useEffect(() => {
    if (!open || offline) return;
    let stale = false;
    let check: AbortController | undefined;
    // Only a local availability GET. Never replay a visitor's message automatically.
    async function connect() {
      if (check || active.current || document.hidden) return;
      check = new AbortController();
      const timeout = window.setTimeout(() => check?.abort(), 3000);
      try {
        const enabled = await guideAvailable(check.signal);
        if (!stale && !active.current) setMode(enabled ? "live" : "local");
      } catch {
        if (!stale && !active.current) setMode("disconnected");
      } finally {
        clearTimeout(timeout);
        check = undefined;
      }
    }
    if (mode === "checking") void connect();
    const retry = mode === "disconnected" ? window.setInterval(connect, 12000) : undefined;
    window.addEventListener("online", connect);
    window.addEventListener("focus", connect);
    document.addEventListener("visibilitychange", connect);
    return () => {
      stale = true;
      check?.abort();
      clearInterval(retry);
      window.removeEventListener("online", connect);
      window.removeEventListener("focus", connect);
      document.removeEventListener("visibilitychange", connect);
    };
  }, [open, mode]);

  useEffect(() => {
    if (open && !offline && !active.current) setMode("checking");
  }, [open]);

  useEffect(() => () => active.current?.abort(), []);

  function reset() {
    active.current?.abort();
    active.current = null;
    lastSent.current = -Infinity;
    setTurns([]);
    setDraft("");
    input.current?.focus({ preventScroll: true });
  }

  async function ask(question: string, topic?: Topic, retry = false) {
    const text = question.trim();
    if (!text || active.current) return;
    const previous = retry ? turns.slice(0, -1) : turns;
    const last = previous.at(-1);
    const intent = topic ?? understand(text, context, last?.answer.topic);
    const selected = intent === "core" || intent === "deluxe" || intent === "memorial" ? intent : last?.context.tier;
    const here = { ...context, tier: context.tier ?? selected };
    const tone = caution(text);
    const social = ["greeting", "pup", "friend", "fetch"].includes(intent);
    const gentle = tone === "gentle" || context.tier === "memorial" || intent === "memorial" ||
      previous.slice(-3).some(t => caution(t.question) === "gentle" || t.answer.topic === "memorial");
    const plain = tone === "plain" || intent === "order" || intent === "privacy";
    const now = performance.now();
    const fast = now - lastSent.current < 1150;
    lastSent.current = now;
    const live = !topic && !offline && (mode === "live" || retry);
    const beat: DeskBeat = {
      pace: gentle || plain ? "quiet" : fast ? "quick" : intent === "thanks" || (!live && intent === "unknown") ? "nod" :
        previous.length === 0 ? "fetch" : previous.length < 3 ? "short" : "nod",
      mood: gentle ? "gentle" : plain ? "plain" : intent === "unknown" && !live ? "unsure" : intent === "thanks" || social ? "happy" : "ready",
    };
    const zh = chinese(text);
    const base = { question: text, beat, context: here };
    function show(turn: Turn) { setTurns([...previous, turn]); }
    if (privateText(text)) {
      show({ ...base, source: "private", question: zh ? "已隐藏私人信息" : "Private details hidden",
        answer: { topic: "privacy", text: privateWarning(text).text,link:process.env.NEXT_PUBLIC_PP_SYSTEM==="yes"?{href:"/account/#support",label:zh?"人工支持":"Get help"}:undefined } });
      return;
    }
    function local(): Answer {
      if(process.env.NEXT_PUBLIC_PP_SYSTEM==="yes"){
        const guide=systemGuide(intent,text,zh)
        if(guide)return guide
      }
      if (plain && (social || intent === "unknown")) {
        return { topic: intent, text: zh ? "听起来这件事让你很困扰。本地指南没法判断具体情况。"
          : "I’m sorry this has been difficult. The local guide can’t assess what happened." };
      }
      if (intent === "greeting") {
        if (gentle || previous.slice(-3).some(t => /汪|\bwoof\b/i.test(t.answer.text))) {
          return { topic: intent, text: zh ? "我在听，慢慢说。" : "I’m here. What’s on your mind?" };
        }
        return zh ? { topic: intent, text: localChinese(intent) } : answerFor(intent, here);
      }
      // Never follow a disclosure of loss with an automatic product pitch.
      if (!topic && gentle && (social || intent === "loss" || intent === "unknown" || intent === "thanks")) {
        return { topic: "loss", text: intent === "thanks" ? zh ? "我会在这里。" : "I’m here with you."
          : zh ? "我在听。想聊聊它的话，可以慢慢说。" : "I’m here. If you’d like to tell me about them, take your time." };
      }
      if (zh) return { topic: intent, text: localChinese(intent, text) };
      return answerFor(intent, here, text);
    }
    if (!live) {
      const missed = !topic && mode === "disconnected" && intent !== "greeting";
      show({ ...base, answer: local(), source: missed ? "fallback" : "shortcut",
        issue: missed ? zh ? "本地答复" : "Local reply" : undefined });
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 19000);
    const history = chatContext(previous.filter(t => t.source === "ai" || t.source === "guide")
      .map(t => ({ question: t.question, reply: t.answer.text })));
    const waiting = gentle || plain ? zh ? "我在听…" : "I’m listening…"
      : zh ? "我去找找…" : "Fetching an answer…";
    show({ ...base, source: "pending", beat: { ...beat, pending: true }, answer: { topic: intent, text: waiting } });
    try {
      if (retry && !await guideAvailable(controller.signal)) throw new Error("unreachable");
      const reply = await sendQuestion({ question: text, ...history }, controller.signal);
      if (active.current !== controller) return;
      setMode("live");
      const mood = gentle ? "gentle" : plain ? "plain" : reply.mood;
      show({ ...base, source: reply.source,
        answer: { topic: intent, text: reply.text },
        beat: { mood, pace: mood === "gentle" || mood === "plain" ? "quiet" : beat.pace } });
    } catch (error) {
      if (active.current !== controller) return;
      const cause = error instanceof Error ? error.message : "unreachable";
      const busy = cause === "busy";
      if (!busy && cause !== "provider" && cause !== "invalid") setMode("disconnected");
      const issue = busy ? zh ? "AI 繁忙 · 本地答复" : "AI busy · Local reply"
        : zh ? "AI 暂不可用 · 本地答复" : "AI unavailable · Local reply";
      show({ ...base, source: "fallback", issue, answer: local(),
        beat: { ...beat, mood: gentle ? "gentle" : plain ? "plain" : social ? "happy" : "unsure" } });
    } finally {
      clearTimeout(timer);
      if (active.current === controller) active.current = null;
    }
  }

  function minimize() {
    setOpen(false);
    // Wait for the modal to release the page and for the launcher to be visible again.
    requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }));
  }

  useEffect(() => {
    function checkAnchor() {
      if (window.location.hash === "#ask-captain") setOpen(true);
    }
    checkAnchor();
    window.addEventListener("hashchange", checkAnchor);
    return () => window.removeEventListener("hashchange", checkAnchor);
  }, []);

  useEffect(() => {
    const dialog = panel.current;
    if (!open || !dialog) return;
    const compact = matchMedia("(max-width: 600px)");
    const viewport = window.visualViewport;
    function resize() {
      if (!viewport || !dialog) return;
      // Stay above the on-screen keyboard on devices where 100dvh includes it.
      dialog.style.setProperty("--visible-height", viewport.height + "px");
      dialog.style.setProperty("--visible-bottom", Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px");
    }
    function display() {
      if (!dialog) return;
      if (dialog.open) dialog.close();
      if (compact.matches) dialog.showModal();
      else dialog.show();
      if (matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
      resize();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog:modal")) minimize();
    }
    display();
    compact.addEventListener("change", display);
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    document.addEventListener("keydown", escape);
    return () => {
      compact.removeEventListener("change", display);
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      document.removeEventListener("keydown", escape);
      dialog.close();
    };
  }, [open]);

  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !open) return;
    // Show the question and start of the newest answer on short screens.
    // No observer forcing the reader back to the bottom while browsing history.
    const id = requestAnimationFrame(() => {
      const current = el.querySelector<HTMLElement>("article:last-child");
      if (current && document.activeElement === document.body) {
        current.querySelector("h3")?.focus({preventScroll: true});
      }
      el.scrollTop = current ? Math.max(0, current.offsetTop - 17) : 0;
    });
    return () => cancelAnimationFrame(id);
  }, [open, turns.length, pending]);

  return <>
    {!studio ? <CaptainAtEdge launcher={launcher} open={open} onOpen={() => setOpen(true)}/> :
    <button type="button" ref={launcher} className={s.studioLaunch}
      aria-label="Ask Captain" title="Ask Captain" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(!open)}>
      <span className={s.face} aria-hidden="true"><img draggable={false} src="/captain/ball.webp" alt=""/></span>
      <span className={s.label}>Ask Captain</span>
      <svg className={s.bubble} viewBox="0 0 32 30" aria-hidden="true">
        <path d="M6 21C-5 13 4 1 16 1.5 36 1.8 35 26 14 24L5 28Z" fill="currentColor" stroke="var(--pp-slate)" strokeLinejoin="round" strokeWidth="2"/>
        <g fill="white"><circle cx="10" cy="13" r="1.65"/><circle cx="16" cy="13" r="1.65"/><circle cx="22" cy="13" r="1.65"/></g>
      </svg>
    </button>}
    {open && createPortal(
      <dialog ref={panel} className={s.panel} data-left={left} aria-labelledby="captain-title"
        onCancel={e => { e.preventDefault(); minimize(); }}
        onClick={e => { if (e.target === e.currentTarget && e.clientY < e.currentTarget.getBoundingClientRect().top) minimize(); }}>
        <header className={s.bar}>
          <PawPrint/>
          <h2 id="captain-title">Ask Captain</h2>
          <button type="button" className={s.move} aria-label={moveLabel} title={moveLabel} onClick={() => setLeft(!left)}>
            {left ? <ArrowRightToLine size={18}/> : <ArrowLeftToLine size={18}/>}
          </button>
          {turns.length > 0 && <button type="button" title="Start over" aria-label="Start over"
            onClick={reset}>
            <RotateCcw size={18}/>
          </button>}
          <button type="button" title="Minimize" aria-label="Minimize chat" onClick={minimize}><ChevronDown size={25}/></button>
        </header>
        <div className={s.scroll} ref={scroll}>
          {turns.length ? <Conversation {...{ turns, ask, minimize }} retry={() => latest && ask(latest.question, undefined, true)}/> : <Starters {...{ context, ask }}/>}
        </div>
        <span className={s.announce} role="status" aria-atomic="true">
          {latest && [latest.issue, latest.answer.text, ...(latest.answer.steps ?? [])].filter(Boolean).join(" ")}
        </span>
        <div className={s.compose}>
          <Desk turn={latest} minimize={minimize} writing={!!draft.trim()} quiet={quiet} send={send}/>
          <form onSubmit={event => {
            event.preventDefault();
            if (!draft.trim() || pending || mode === "checking") return;
            ask(draft);
            setDraft("");
          }}>
            <input ref={input} maxLength={maxQuestion} autoComplete="off" placeholder="Ask Captain a question…" aria-label="Message Captain"
              enterKeyHint="send" value={draft} onChange={e => setDraft(e.target.value)}/>
            <button ref={send} type="submit" aria-label="Send message" title="Send message" disabled={!draft.trim() || pending || mode === "checking"}><Ball/></button>
          </form>
          <p aria-live="polite">{mode === "disconnected" ? <>Local answers · <button type="button" className={s.reconnect}
            onClick={() => setMode("checking")}>Reconnect to DeepSeek AI</button></>
            : mode === "local" ? "Offline guide · New questions stay in this browser."
            : mode === "checking" ? "Checking chat availability…"
            : "DeepSeek AI may process your chat. Photos stay here."}</p>
        </div>
      </dialog>, document.body)}
  </>;
}
