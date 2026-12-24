"use client";

import Link from "next/link";
import { useState } from "react";
import { TIER_SPECS } from "@/lib/brandData";
import type { Answer, GuideContext, Topic } from "@/lib/captainGuide";
import { artUrl, captainPhoto, finishes, looks, studioUrl } from "@/lib/looks";
import { Heart } from "./Ink";
import s from "./GuideShowcase.module.css";

const boxes = {
  core: { label: "Core", image: "/captain/box.webp" },
  memorial: { label: "Always By Your Side", image: "/captain/memorial.webp" },
  deluxe: { label: "Deluxe", image: "/captain/deluxe.webp" },
};
const captain = { id: "captain", name: "Captain", style: "graphic", tier: "deluxe", color: "coral" } as const;
type Props = {
  answer: Answer;
  context: GuideContext;
  ask: (question: string, topic?: Topic) => void;
  minimize: () => void;
};

function Snapshot({ framing }: { framing: boolean }) {
  return <figure className={s.snapshot}>
    <div className={s.print}>
      {framing ? <>
        <img src={captainPhoto()} alt="Captain facing the camera with both ears, eyes and nose in focus."/>
        {/* Top square of Captain’s 3:4 portrait. Trace the ear tips and nose,
            leaving the eyes and the distinctive black patch unobstructed. */}
        <svg aria-hidden="true" viewBox="0 0 390 390" className={s.pen}>
          <path d="M37 110Q57 24 145 62M184 58Q250 11 307 73M293 167L261 171M272 158L256 171L274 181"/>
          <path d="M232 234C192 206 140 233 147 273C156 325 251 319 246 260Q243 234 210 228"/>
        </svg>
      </> : <img src="/captain/park.webp" alt="Captain running through the park with his yellow disc."/>}
    </div>
    <figcaption>{framing ? ["Both ears", "Bright eyes", "Nose in view"].map(label =>
      <span key={label}>
        <svg viewBox="0 0 21 19" aria-hidden="true"><path d="M2 9Q5 11 7 17Q11 8 19 2L10 14"/></svg>
        {label}
      </span>) : <>That’s me<br/>off duty! <Heart/></>}</figcaption>
  </figure>;
}

function Proofs({ context, minimize, scenes }: Pick<Props, "context" | "minimize"> & {scenes: boolean}) {
  const [selected, select] = useState<number>();
  const dog = looks.find(d => d.id === context.look || context.path === "/gallery/" + d.id) ?? captain;
  const studio = context.path === "/studio";
  const prints = scenes ? looks.map(d => ({
    image: d.poster, name: d.name, paper: d.tint, detail: d.story, href: "/gallery/" + d.id + "/",
    title: "See " + d.name + "’s story", alt: d.alt,
  })) : finishes.map(f => ({
    image: artUrl(dog.id, f.id), name: f.name, paper: f.paper, detail: f.detail, href: studioUrl(dog, f.id, context.tier ?? dog.tier),
    title: "Preview " + f.name + " in Box Studio", alt: dog.name + " in " + f.name,
  }));
  return <>
    <div className={s.proofs} data-scenes={scenes}>
      {prints.map(({image, name, paper, href, title, alt}, index) => {
        const print = <><img src={image} alt={alt} style={{ backgroundColor: paper }}/>{name}</>;
        // Browsing samples in the editor must never replace a draft or a photo.
        return studio ?
          <button type="button" key={name} aria-label={"About " + name} aria-pressed={selected === index}
            onClick={() => select(selected === index ? undefined : index)}>{print}</button> :
          <Link key={name} href={href} prefetch={false} aria-label={title} onClick={minimize}>{print}</Link>;
      })}
    </div>
    {studio && selected !== undefined && <p className={s.detail} aria-live="polite">{prints[selected].detail}</p>}
  </>;
}

function Compare({ pair, ask }: Pick<Props, "ask"> & {pair: boolean}) {
  const ids = pair ? ["core", "deluxe"] as const : ["core", "memorial", "deluxe"] as const;
  return <div className={s.compare}>
    {ids.map(id => <button type="button" key={id} onClick={() => ask("Tell me about " + boxes[id].label, id)}
      aria-label={"Tell me about " + boxes[id].label + ", estimated $" + TIER_SPECS[id].priceUsd + " USD"}>
      <span>
        <img src={boxes[id].image} alt=""/>
        {pair && id === "deluxe" && <svg viewBox="0 0 100 100" aria-hidden="true" className={s.pen}>
          <path d="M83 36C67 33 47 37 46 52C42 79 99 78 97 55Q96 35 73 36"/>
        </svg>}
      </span>
      {id === "memorial" ? "Memorial" : boxes[id].label}
      <strong>Est. ${TIER_SPECS[id].priceUsd} USD</strong>
    </button>)}
  </div>;
}

export function GuideShowcase({answer, context, ask, minimize}: Props) {
  const kind = answer.showcase;
  if (!kind) return null;
  if (kind === "styles" || kind === "gallery") {
    return <Proofs context={context} minimize={minimize} scenes={kind === "gallery"}/>;
  }
  if (kind === "photo" || kind === "captain") return <Snapshot framing={kind === "photo"}/>;
  if (kind === "compare") return <Compare ask={ask} pair={answer.topic === "coreDeluxe"}/>;
  return <figure className={s.product}>
    <img src={boxes[kind].image} alt=""/>
    <figcaption>
      <strong>{boxes[kind].label}</strong>
      {answer.topic !== "loss" && <span>Est. ${TIER_SPECS[kind].priceUsd} USD</span>}
    </figcaption>
  </figure>;
}
