import {Price} from "@/components/system/Store"
import {Extras} from "@/components/system/Store"
import type { Metadata } from "next";
import Link from "next/link";
import { BoxCollection, PageFooter, Photo } from "@/components/BoxStory";
import { Header } from "@/components/HeroSection";
import { TIER_SPECS } from "@/lib/brandData";

export const metadata: Metadata = {
  title: "Compare custom dog gift boxes · PixelPup",
  description: "See every piece in the Core, Always By Your Side and Deluxe boxes, then try your favorite with a photo of your dog.",
};

const choices = [
  { id: "core", title: "Core", occasion: "Birthdays & adoption days", sheet: "gifts", tile: 2,
    detail: "A bandana with your dog’s face on it brings the total to five." },
  { id: "memorial", title: "Always By Your Side", occasion: "In memory of a beloved dog", sheet: "keepsakes", tile: 2,
    detail: "Includes a window suncatcher in place of the bandana, plus a separate remembrance card." },
  { id: "deluxe", title: "Deluxe", occasion: "For the ones who share a couch", sheet: "keepsakes", tile: 1,
    detail: "All five Core gifts and a 40 × 50 inch flannel blanket printed with your dog’s portrait." },
] as const;

export default function BoxesPage() {
  return (
    <div id="top" className="pup guide-boxes">
      <a className="skip" href="#content">Skip to content</a>
      <Header current="boxes"/>
      <main id="content">
        <BoxCollection full/>
        <section className="pp-inner guide-compare" id="compare" aria-labelledby="compare-title">
          <div className="guide-pair">
            <h2 className="headline" id="compare-title">Which box?</h2>
            <p>Every box starts with a shaped pillow, a canvas tote, an acrylic charm and a card with stickers, all featuring your dog.</p>
          </div>
          <ul>
            {choices.map(({id, title, occasion, sheet, tile, detail}) => (
              <li key={id}>
                <span className={"product-shot tile-" + tile}><Photo name={sheet} alt=""/></span>
                <div className="guide-choice">
                  <h3>{title}</h3>
                  <p>{occasion}</p>
                </div>
                <p>{detail}</p>
                <div className="guide-pick">
                  <strong><Price tier={id} fallback={TIER_SPECS[id].priceUsd}/></strong>
                  <Link className="text-link" href={"/studio/?tier=" + id} prefetch={false}
                    aria-label={"Preview the " + title + " box in the studio"}>Preview box ↗</Link>
                </div>
              </li>
            ))}
          </ul>
          <div className="guide-fineprint">
            <p className="subtle">{process.env.NEXT_PUBLIC_PP_SYSTEM==="yes"?"Local preview prices in USD, before shipping.":"Estimated prices in USD, before shipping. Orders aren’t open yet."}</p>
            <Link href="/help/#faq" className="text-link">Read the FAQ ↗</Link>
          </div>
        </section>
      <Extras area="boxes"/>
      </main>
      <PageFooter/>
    </div>
  );
}
