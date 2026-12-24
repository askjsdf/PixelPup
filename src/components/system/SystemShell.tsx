"use client";
import { type ReactNode, useEffect } from "react";
import { ResumeBuyer } from "./SignIn";
import { localPageId, staffPage } from "./client";
import { usePathname } from "next/navigation";
import { PixelPupLogo } from "../PixelPupLogo";
import "./shell.css";
export function SystemShell({
  title,
  eyebrow,
  children,
}: {
  title?: string;
  eyebrow?: string;
  children: ReactNode;
}) {
  const path = usePathname();
  useEffect(() => {
    const staff = staffPage();
    const bus = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(staff ? "pp-staff-auth" : "pp-local-auth");
    const reload = (event: MessageEvent) => {
      if (event.data !== localPageId) location.replace(staff ? "/admin/" : "/account/");
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    bus?.addEventListener("message", reload);
    window.addEventListener("pageshow", restore);
    return () => {
      bus?.close();
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  return (
    <div className="pp-shell">
      {!path?.startsWith("/admin") && <ResumeBuyer />}
      <header>
        <div className="pp-topnav">
          <a href="/" aria-label="PixelPup home">
            <PixelPupLogo variant="inline" height={23} />
          </a>
          <nav aria-label="My PixelPup">
            {[
              ["create", "Create"],
              ...(process.env.NEXT_PUBLIC_PP_SYSTEM === "yes" ? [["lab", "Bandana Lab"]] : []),
              ["checkout", "Build a box"],
              ["orders", "Orders"],
              ["wallet", "Credits"],
              ["account", "My pups"],
            ].map(([k, v]) => (
              <a key={k} href={"/" + k + "/"} aria-current={path?.startsWith("/" + k) ? "page" : undefined}>
                {v}
              </a>
            ))}
          </nav>
          <span className="pp-chip" title="Only use fictional details. No real charges or shipments.">
            Local demo
          </span>
        </div>
      </header>
      <main className="pp-stack">
        {(title || eyebrow) && (
          <div className="pp-mast">
            {eyebrow && <div className="pp-label">{eyebrow}</div>}
            {title && <h1>{title}</h1>}
          </div>
        )}
        {children}
      </main>
      <footer>
        <span>PixelPup &nbsp; / &nbsp; Local rehearsal · No real charges or shipments</span>
        <a href="/account/#support">Get help ↗</a>
      </footer>
    </div>
  );
}
