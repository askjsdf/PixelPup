"use client";
import {Price,system} from "@/components/system/Store"


import { useRef, useState, type PointerEvent, type MouseEvent } from "react";
import Link from "next/link";
import { artUrl, looks, studioUrl, type Look } from "@/lib/looks";
import { TIER_SPECS } from "@/lib/brandData";
import { Menu, X } from "lucide-react";
import { PixelPupLogo } from "./PixelPupLogo";
import { Heart, navItems, Rays, StudioLink } from "./Ink";

export function Header({current, studio}:{current?: string; studio?:string}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className={process.env.NEXT_PUBLIC_PP_SYSTEM==="yes"?"pp-nav system-nav":"pp-nav"} onKeyDown={e => {
      if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); }
    }}>
      <Link className="pp-logo" aria-label="PixelPup home" href="/" onClick={() => setOpen(false)}>
        <PixelPupLogo variant="inline" height={35} />
      </Link>
      <nav id="pp-links" className={open ? "show" : ""} aria-label="Main">
        {navItems.map(([id,title]) => <Link prefetch={false} href={"/" + id + "/"} key={id} aria-current={current===id?"page":undefined} onClick={()=>setOpen(false)}>{title}</Link>)}
      </nav>
      <StudioLink href={studio} className="top-studio">Open studio</StudioLink>
      <button ref={toggle} aria-label={open ? "Close menu" : "Open menu"} className="pp-hamburger" aria-controls="pp-links" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {open ? <X size={28}/> : <Menu size={28}/>}
      </button>
    </header>
  );
}

const poses = [
  ["portrait","Hi, I’m Captain!", "Captain, a black-and-white Border Collie tilting his head"],
  ["ball","Wanna play?", "Captain with a ball in his mouth"],
  ["puzzled","Treats, please?", "Captain looking up, one ear pricked"],
];

export function HeroSection({dog, onCast}:{dog:Look|null; onCast:(dog:Look|null)=>void}) {
  const [pets, pet] = useState(0);
  const sample = useRef<HTMLImageElement>(null);
  const flight = useRef<Animation | null>(null);
  const pose = pets % poses.length;
  const [image, line, alt] = dog
    ? [dog.style, "Hi, I’m " + dog.name + "!", dog.name+" in a custom portrait"]
    : poses[pose];
  const url = dog ? studioUrl(dog,dog.style,"core") : "/studio/?look=captain&tier=core";
  function follow(e:PointerEvent<HTMLElement>) {
    if (e.pointerType!=="mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const area = e.currentTarget.getBoundingClientRect();
    const x = 2*(e.clientX-area.left)/area.width-1;
    const y = 2*(e.clientY-area.top)/area.height-1;
    e.currentTarget.style.setProperty("--lean", (x*3.3)+"deg");
    e.currentTarget.style.setProperty("--nod", (y*1.1)+"%");
  }
  function cast(event:MouseEvent<HTMLButtonElement>, d:Look|null) {
    onCast(d);
    pet(0);
    const frame = sample.current;
    flight.current?.cancel();
    if (!frame || !frame.animate || d===dog || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const thumb = event.currentTarget.getBoundingClientRect();
    const target = frame.getBoundingClientRect();
    const dx = thumb.x + thumb.width/2 - target.x - target.width/2;
    const dy = thumb.y + thumb.height/2 - target.y - target.height/2;
    // The chosen snapshot lifts out of the film strip and reveals the portrait.
    flight.current = frame.animate([
      {transform:"translate("+dx+"px,"+dy+"px) scale("+(thumb.width/target.width)+")", opacity:1, borderRadius:"50%"},
      {transform:"translateY(-3%) rotate(-8deg) scale(1.04)", opacity:1, borderRadius:"1%", offset:.5},
      {transform:"rotate(-6deg)", opacity:1, borderRadius:"1%", offset:.68},
      {transform:"translateY(7%) rotate(4deg) scale(.92)", opacity:0, borderRadius:"1%"},
    ],{duration:570,easing:"cubic-bezier(.23,.67,.39,1)"});
  }

  return (
    <section className="pp-hero" aria-labelledby="pp-title" onPointerMove={follow} onPointerLeave={e=>{
      e.currentTarget.style.removeProperty("--lean");
      e.currentTarget.style.removeProperty("--nod");
    }}>
      <Header studio={url}/>
      <div className="poster">
        <h1 id="pp-title" className="billboard" aria-label="Your pup has fans.">
          <span className="pp-left"><b>Your</b>{" "}<br/>pup</span>{" "}
          <span className="pp-right">has{" "}<br/>fans.
            <svg className="ink-stroke" aria-hidden="true" viewBox="0 0 462 42" fill="currentColor">
              <path d="M7 22C124 6 308-4 451 13 469 15 459 21 451 21 292 12 129 20 12 32 2 34-1 25 7 22Z"/>
              <path d="M130 30Q291 14 417 26 439 29 421 31 289 26 130 38 110 37 130 30Z"/>
            </svg>
          </span>
        </h1>
        <div className="caption-note" aria-live="polite">
          <span>{line}</span>
          <svg aria-hidden="true" className="ear-note" viewBox="0 0 180 90" stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.4">
            <path d="M174 7C162 43 108 65 106 32C104 11 150 25 122 60C105 81 53 84 9 52M15 78L6 50 35 52"/>
          </svg>
          <svg aria-hidden="true" className="ear-note-small" viewBox="0 0 144 174" stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3">
            <path d="M93 6C69 22 73 63 98 55C119 48 99 14 77 50C57 86 101 132 7 157M27 135 5 158 35 164"/>
          </svg>
          <Heart/>
        </div>
        <div className="puppy-spot">
          <Rays key={pose} className="ear-rays"/>
          <svg className="paw-shadow" viewBox="0 0 600 40" aria-hidden="true" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round">
            <path d="M7 16Q300 10 568 22M37 26Q378 16 595 25M132 33Q341 29 437 36" />
          </svg>
          <button className={"pup-actor " + image+(dog?" guest":"")} aria-label={dog?"Pet "+dog.name:"Pet Captain to change his pose"} title={"Pet "+(dog?.name || "Captain")} onClick={() => pet(n => n + 1)}>
            <img key={image} fetchPriority="high" draggable={false} src={dog ? artUrl(dog.id,dog.style) : "/captain/"+image+".webp"} alt={alt}/>
          </button>
          <img className="cover-snapshot" ref={sample} src={dog?.photo||"/captain/photo.webp"} alt="" aria-hidden="true"/>
          {pets > 0 && <span key={"pet-"+pets} className="pet-feedback" aria-hidden="true"><Heart/><Heart/></span>}
        </div>
        <div className="pitch">
          {system?<p>Turn your dog’s photo into custom gifts, portraits and stickers.</p>:<p>Turn your dog’s photo into a <span className="gift-phrase">custom gift box</span> for their biggest fan.</p>}
          <StudioLink href={url}>Preview my box</StudioLink>
          {system?<a className="price art-path" href="/skills/">Make art ↗</a>:<span className="price"><Price fallback={TIER_SPECS.core.priceUsd}/></span>}
        </div>
      </div>
      <div className="casting" role="group" aria-label="Try a different dog on the cover">
        <span>Pick a pup</span>
        <div>
          <button aria-pressed={!dog} onClick={e=>cast(e,null)} aria-label="Show Captain"><img src="/captain/photo.webp" alt=""/></button>
          {looks.map(d=><button key={d.id} onClick={e=>cast(e,d)} aria-pressed={dog?.id===d.id} aria-label={"Show "+d.name}><img src={d.photo} alt=""/></button>)}
        </div>
      </div>
    </section>
  );
}
