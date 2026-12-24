"use client";

import { useEffect, type RefObject } from "react";
import { nearEar, farEar, fur, nose } from "@/lib/captainInk";
import { attachFetch } from "@/lib/captainMotion";
import { pawOutline } from "@/lib/captainPose";
import { TennisBallInk } from "./TennisCursor";
import s from "./CaptainAtEdge.module.css";

function Eye({ patch = false }: { patch?: boolean }) {
  return <g transform={patch ? "translate(340 501)" : "translate(541 503)"}>
    {/* The ink below the left eye continues across the original pupil when he blinks. */}
    {patch && <circle r="41.5" fill="#080808"/>}
    <g data-part="lids">
      <path d="M-40 0C-40-24-21-42 0-41C26-42 41-19 40 1C40 24 21 41-1 40C-25 40-41 24-40 0Z"
        fill="white" stroke="#080808" strokeWidth="10"/>
      <g data-part="pupil">
        <path fill="#070707" d="M-20 2C-21-9-13-20 1-20C12-20 20-10 20 0C20 12 11 20-2 20Q-18 19-20 2Z"/>
        <circle r="5.8" cx="2" cy="-4" fill="white"/>
      </g>
      <path className={s.spiral} d="M0 0C5-12 19 3 6 11C-10 22-27-6-7-19C15-32 39-5 21 21"
        fill="none" stroke="#080808" strokeWidth="8" strokeLinecap="round"/>
    </g>
    <g data-part="closed" opacity="0" stroke={patch ? "white" : "#080808"} strokeWidth="10" strokeLinecap="round" fill="none">
      <path d="M-31 1Q-3 29 32 0"/>
    </g>
  </g>;
}

function CaptainHead() {
  return <g fill="#080808" fillRule="evenodd" strokeLinejoin="round" strokeLinecap="round">
    <g data-part="ear">
      <path fill="white" d="M315 306L193 260Q73 256 128 237L116 219L128 208Q111 169 155 180Q180 191 205 176L252 183L291 176Q323 189 338 262Z"/>
      <path d={nearEar}/>
      <path fill="#ec8390" d="M185 263L236 268L210 260L249 264L219 253L262 267L282 278L247 275L261 282Z"/>
    </g>
    <g data-part="otherEar">
      <path fill="white" d="M583 301L638 245Q767 221 776 316L788 334L772 348L781 369L753 383L764 398L698 413Z"/>
      <path d={farEar}/>
      <path fill="#ef9299" d="M601 304L625 324L609 321L652 357L632 350L687 396L637 378Z"/>
    </g>
    {/* A short chin rests between the feet, leaving the traced cheek fur intact. */}
    <path fill="#fff" d="M164 265L283 269L364 294L390 316Q448 300 516 319L568 267L540 332L601 296
      L716 412L748 434L705 433L725 461L678 448L723 511L671 490L702 544L683 539
      Q703 584 720 619L695 610L712 660L675 635L683 677L663 675L679 726L645 695L649 747L633 742
      L601 765L490 790L327 776L242 734L218 742L227 704L199 723L216 675L176 684L213 637
      L161 611L196 539L164 555L194 491L147 506L212 410L149 407L199 373L164 362L175 345L164 331L167 304L157 297Z"/>
    <path fill="white" stroke="#070707" strokeWidth="10.5"
      d="M229 709L221 743L242 733L222 778L274 756L263 791L304 774L312 794L338 779
        Q361 807 445 807Q510 808 548 781L573 795L570 775L614 794L600 762L652 779L638 740"/>
    <path d={fur}/>
    <Eye patch/>
    <Eye/>
    <g data-part="snout">
      <g data-part="jaw" transform="translate(445 666) scale(1 0)">
        <path d="M-88-12C-93 69-45 144 11 140C85 133 99 27 91-14Z"/>
        <path fill="#f28595" stroke="#070707" strokeWidth="10"
          d="M-61 86C-42 60-4 72 4 85C27 64 61 74 68 99C76 146 35 173 0 170C-43 169-77 124-61 86Z"/>
        <path d="M4 83Q-3 116 4 131" stroke="#b84d63" strokeWidth="6" fill="none"/>
        <path d="M-68 7L-50 47L-35 18M46 19L65 47L78 6" fill="#fff"/>
      </g>
      <g className={s.ball} data-part="hold" transform="translate(447 738) scale(7.05) rotate(-14)"><TennisBallInk/></g>
      <path fill="#fff" stroke="#080808" strokeWidth="10.5"
        d="M339 619C331 679 421 705 446 673C476 705 544 677 546 624"/>
      <path fill="none" stroke="#080808" strokeWidth="10" d="M446 645L446 674"/>
      <path d={nose}/>
    </g>
  </g>;
}

// A single silhouette rolls from curled toes to an open paw.
function Paw({ side }: { side: -1 | 1 }) {
  return <g data-part={side < 0 ? "leftPaw" : "rightPaw"} transform={`translate(${side * 46} -5)`}>
    <g transform={`scale(${side} 1)`} stroke="#080808" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" fill="#fff">
      <path data-part={side < 0 ? "leftFoot" : "rightFoot"} d={pawOutline(0)}/>
      <path data-part={side < 0 ? "leftToes" : "rightToes"} d="M-1 12C-3 10-4 5-1 1M11 10Q13 5 9 1" fill="none"/>
      <g data-part={side < 0 ? "leftPads" : "rightPads"} transform="scale(1 0)">
        <g fill="#101010" stroke="none">
          <path d="M-10 7C-10 3-6 3-5-1C-2-7 4-6 6-2C8 2 13 3 10 8C8 12 3 9 0 9C-3 9-9 13-10 7Z"/>
          <ellipse cx="-14" cy="-3" rx="3" ry="4" transform="rotate(-29 -14 -3)"/>
          <ellipse cx="-7" cy="-10" rx="3.5" ry="4.4" transform="rotate(-14 -7 -10)"/>
          <ellipse cx="4" cy="-12" rx="3.6" ry="4.6" transform="rotate(9 4 -12)"/>
          <ellipse cx="13" cy="-6" rx="3" ry="4.4" transform="rotate(22 13 -6)"/>
        </g>
      </g>
    </g>
  </g>;
}

function Tail() {
  return <g data-part="tail" transform="translate(33 -9)" stroke="#080808" fill="white" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round">
    {/* The white brush bends a little later than the black base. */}
    <g data-part="tip">
      <path d="M23-38Q31-47 32-56L35-50Q41-61 38-76Q50-71 55-56L57-63Q65-50 61-37L66-42Q66-26 52-19L57-19Q45-8 29-9Z"/>
      <path d="M25-33L38-46L26-29L42-43L30-26L48-42L33-20L51-35L36-17L49-26L40-16L47-19" fill="none" strokeWidth="2.7"/>
    </g>
    <path d="M-5-12Q9-15 17-32L17-26L27-40L25-34L32-39L41-28L44-18L37-11L43-12Q25 2 8 2L13 5L-5 5" stroke="none"/>
    <path d="M-5-12Q9-15 17-32L17-26L27-40L25-34L32-39M39-14L37-11L43-12Q25 2 8 2L13 5L-5 5" fill="none"/>
    <path d="M0-6L12-20L4-4L21-22L8-2L29-33L13-2L35-36L17-4L39-34L22-5L42-30L25-7L43-24L31-9L42-18
      M2-11L25-20L5-8L30-23L6-5L34-19L8-2L37-18L14-2L34-12L19-2L29-8" strokeWidth="2.85" fill="none"/>
  </g>;
}

function Body() {
  return <g stroke="#080808" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="white">
    <g data-part="chest" transform="translate(0 -17)">
      <path d="M-24-18Q-40-13-47 4L-41 0L-48 19L-42 16L-43 48Q-49 81-35 118L-41 115Q-31 135-39 180L38 180Q31 148 40 117L35 122Q40 111 41 81L47 86L42 58L47 64L42 24L48 29L44 5L50 11Q46-10 22-19Z"/>
      {[-1, 1].map(side => <g key={side} transform={`scale(${side} 1)`} fill="none">
        <path d="M22-8L36-1L25-6L41 7L21-1L41 15L26 4L42 22L23 11L39 28L26 18L40 37L21 24L41 46L25 35L41 54L27 47L42 65L29 56L40 72L27 66L39 78L26 73L39 88L27 84L37 94L30 91" strokeWidth="3.15"/>
        <path d="M34-4L25 8L38-2L29 17L41 6L31 23L38 16L29 32L38 22L30 38L36 33L29 44L38 41L33 56L38 51L32 66L39 63L31 77L38 73L33 88" strokeWidth="2.65"/>
      </g>)}
      <path d="M-23 10L-24 27L-19 21L-13 39L-10 31L0 46L3 37L9 42L13 29L17 35L23 15" strokeWidth="1.75"/>
    </g>
    <path data-part="leftLeg" d="M-43-19L-54-3L-33-2L-25-16"/>
    <path data-part="rightLeg" d="M43-19L54-3L33-2L25-16"/>
  </g>;
}

// Both the storefront and the chat use this exact drawing, with independent rigs.
export function CaptainFigure({ desk = false, children }: { desk?: boolean; children?: React.ReactNode }) {
  const id = desk ? "captain-desk" : "captain-sill";
  return <>
    <defs><clipPath id={id}><rect x="-220" y="-320" width="440" height="320"/></clipPath></defs>
    <g clipPath={`url(#${id})`}>
      <g data-part="dip"><g data-part="rise">
        <Tail/>
        <Body/>
        <g className={desk ? undefined : s.ink} data-part="head" transform="translate(0 -44) scale(.166 .148) translate(-445 -501)"><CaptainHead/></g>
      </g></g>
      {children}
    </g>
    <g strokeLinecap="round" fill="none" stroke="#101010">
      {!desk && <path data-part="sill" d="M-91 1Q-64-1-13 0T82 .2M-84 4L-68 3M76 3L90 2" strokeWidth="2"/>}
      <path data-part="shadow" d="M-67 3L-45 1L-62 5L-39 2L-54 6L-24 3M24 3L50 2L36 6L61 2L49 5L68 3" strokeWidth="2.3" opacity=".38"/>
      <path data-part="impact" opacity="0" d="M-75-5l-8-4M-71-11l-4-7M74-7l9-5M70-12l3-8" strokeWidth="2.5"/>
    </g>
    <g className={desk ? undefined : s.ink}>
      <Paw side={-1}/>
      <g data-part="deliver"><Paw side={1}/></g>
    </g>
  </>;
}

function Sketch() {
  return <svg viewBox="-220 -320 440 336" className={s.sketch} aria-hidden="true" focusable="false">
    <CaptainFigure/>
    <g className={s.ball} data-part="toss" opacity="0"><TennisBallInk/></g>
    <g data-part="marks" transform="translate(-80 -50)" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path className={s.rays} d="M-26-4Q-13-3-8 0M-18-23L-5-9M2-29L4-15" stroke="#179ca9" strokeWidth="3.4"/>
      <path className={s.speed} d="M-19-15L0-9M-9-23L7-14M12-29L15-16" stroke="#db4b3d" strokeWidth="3.1"/>
      <path className={s.heart} d="M-7 1C-37-15-22-36-12-15C-12-35 15-29-7 1L-9-2" stroke="#db4b3d" strokeWidth="3.4"/>
      <path className={s.miss} d="M-19-19C-19-30 3-30-3-18Q-13-10-10-6M-10 0L-10 1" stroke="#db4b3d" strokeWidth="3.7"/>
      <path className={s.sleep} d="M-6 1L6 0L-3 12L8 10M-20-11L-9-12L-15-3L-6-3M-30-25L-21-26L-27-19L-20-20" stroke="#278b9a" strokeWidth="2.8"/>
    </g>
  </svg>;
}

export function CaptainAtEdge({ launcher, open, onOpen }: {
  launcher: RefObject<HTMLButtonElement | null>; open: boolean; onOpen: () => void;
}) {
  useEffect(() => {
    const button = launcher.current;
    if (!button || open) return;
    return attachFetch(button);
  }, [launcher, open]);
  return <button type="button" ref={launcher} className={s.edge}
    aria-label="Ask Captain" aria-haspopup="dialog" aria-expanded={open}
    onClick={onOpen}>
    <Sketch/>
    <span className={s.note} aria-hidden="true">
      <span className={s.ask}>Ask Captain</span>
      <span className={s.win}>Got it!</span>
      <svg viewBox="0 0 106 14"><path d="M3 10Q37 2 102 5Q64 5 27 12" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"/></svg>
    </span>
  </button>;
}
