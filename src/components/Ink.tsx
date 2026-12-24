import Link from "next/link";
import type { ReactNode } from "react";

export const navItems = [
  ["gallery", "Gallery"], ["styles", "Art styles"], ["boxes", "Gift boxes"], ["help", "How it works"],
  ...(process.env.NEXT_PUBLIC_PP_SYSTEM==="yes"?[["create","Create"],["account","My pups"]]:[]),
];

export function StudioLink({ children, tier, className = "", href }: {
  children: ReactNode; tier?: string; className?: string; href?: string;
}) {
  return (
    <Link className={"studio-cta " + className} href={href ?? (tier ? "/studio/?tier=" + tier : "/studio/")} prefetch={false}>
      <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.4 16.1 5.6 29l21.5-1.1.4-12.7M2.7 10.8 29 9.3l.5 6-26.7 1zM15.8 10.5l.7 17.4M16 10C6.3 10 4.7 5.2 7.3 3.4 10.6.9 14.8 7 16 10ZM16 10c.4-2.2 3.3-9.4 7.5-7.7 4.7 2-1.9 7.6-7.5 7.7Z" />
      </svg>
      {children}
    </Link>
  );
}

export function Heart({className = ""}: {className?:string}) {
  return <svg aria-hidden="true" viewBox="0 0 70 66" className={"ink-heart " + className} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M38 60C31 51 4 33 5 17 6 2 25 1 34 29 34 13 51-3 61 9 72 23 53 44 38 60L33 54" />
  </svg>
}

export function Swoop({className = ""}: {className?:string}) {
  return <svg className={className} aria-hidden="true" viewBox="0 0 180 88" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 74C34 68 83 37 81 15 79-6 50 13 57 40 67 80 134 66 170 37M145 40Q157 39 173 34 170 47 163 60" />
  </svg>
}

export function Rays({className = ""}: {className?:string}) {
  return <svg aria-hidden="true" className={className} viewBox="0 0 80 66" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
    <path d="M7 42Q19 43 37 53M26 14Q39 29 50 41M58 4l5 25"/>
  </svg>
}

export function Wave({flip = false}: {flip?:boolean}) {
  return <svg aria-hidden="true" className={"pup-wave" + (flip ? " flip" : "")} viewBox="0 0 1450 72" preserveAspectRatio="none">
    <path d="M0 32 Q130 1 289 23 T650 35 T1064 28 T1450 13 V72H0Z" fill="currentColor" />
  </svg>
}
