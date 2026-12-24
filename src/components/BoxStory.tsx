"use client";
import {Price,OrderLink,system} from "@/components/system/Store"


import Link from "next/link";
import { useState } from "react";
import { Plus, Minus, RotateCcw } from "lucide-react";
import { PixelPupLogo } from "./PixelPupLogo";
import { TennisCursor } from "./TennisCursor";
import { CaptainGuide } from "./CaptainGuide";
import { Heart, navItems, Rays, StudioLink, Swoop, Wave } from "./Ink";
import { GIFT_ITEMS_META, TIER_SPECS } from "@/lib/brandData";
import type { BoxTierId, GiftItemId } from "@/types/studio";

export function Photo({name,alt}: {name:string;alt:string}) {
  const [width,height] = name==="gift-run" ? [1180,787] : name==="portrait" ? [1024,1536] :
    name==="park" ? [900,600] : ["photo","nap","smile"].includes(name) ? [900,1200] : [1254,1254];
  return <img loading="lazy" width={width} height={height} draggable={false} src={"/captain/" + name + ".webp"} alt={alt} />;
}

function ProductShot({sheet, tile, alt}: {sheet:string;tile:number;alt:string}) {
  return <span className={"product-shot tile-" + tile}><Photo name={sheet} alt={alt}/></span>;
}

export function HowItWorks() {
  return (
    <section id="how" className="pp-how">
      <Wave/>
      <div className="pp-inner">
        <h2 className="headline">How it works</h2>
        <ol className="pp-process">
          <li>
            <div className="pp-moment">
              <div className="snapshot"><Photo name="photo" alt="A real photo of Captain leaning in toward the camera" /></div>
              <Swoop className="first-swoop"/>
            </div>
            <h3>Choose a photo</h3>
            <p>Look for the one that makes you say, “That’s so them.” A clear view of their face is all you need.</p>
          </li>
          <li>
            <div className="pp-moment">
              <div className="pp-drawing"><Photo name="portrait" alt="A line drawing of Captain with his signature head tilt" /><Heart/></div>
              <Swoop className="second-swoop"/>
            </div>
            <h3>Try a style</h3>
            <p>Explore our illustrated examples or use your own photo. Crop it, try a filter and add your dog’s name.</p>
          </li>
          <li>
            <div className="pp-moment">
              <div className="pack-photo"><ProductShot sheet="keepsakes" tile={3} alt="Coral gift box tied with a navy bow and a Captain gift tag"/><Rays/></div>
            </div>
            <h3>Preview your box</h3>
            <p>Choose a box and add a note. Open the box to explore each gift, then save a summary to share.</p>
          </li>
        </ol>
      </div>
      <Wave flip/>
    </section>
  );
}

const sets: { id: BoxTierId; label: string; intro: string; image: string }[] = [
  { id: "core", label:"Core", intro:"Five gifts to share, including a tote for you and a bandana for your dog.", image:"box" },
  { id: "memorial", label:"Always By Your Side", intro:"In memory of a dog you love. A window suncatcher takes the place of the bandana. We’ve added a translucent remembrance card, too.", image:"memorial" },
  { id: "deluxe", label:"Deluxe", intro:"All five Core gifts, plus a flannel blanket for that spot on the couch you used to call yours.", image:"deluxe" },
];

const remembrance: Partial<Record<GiftItemId, string>> = {
  pillow: "A soft outline of the face you know by heart.",
  tote: "A canvas bag to carry their portrait and name with you.",
  keychain: "A small portrait to carry with your keys or clip to a bag.",
  card: "Write a note on the back of the portrait card. The translucent remembrance card is separate.",
};

const items:Record<GiftItemId, {copy:string;sheet:string;tile:number}> = {
  pillow:{copy:"That familiar face on a soft pillow with a pair of ears of its own.", sheet:"gifts", tile:0},
  tote:{copy:"Their face and name on a bag with room for your groceries and the ball they dropped at your feet.", sheet:"gifts", tile:1},
  bandana:{copy:"A tie-on bandana printed with your dog’s own face. See who spots the resemblance at the park.", sheet:"gifts", tile:2},
  keychain:{copy:"Clip a tiny version of your dog to your keys or bag. Now they get to come along on every errand.", sheet:"gifts", tile:3},
  card:{copy:"Write a note on the back of the card. Save a sticker for the friend who always asks how your dog is doing.", sheet:"keepsakes", tile:0},
  blanket:{copy:"A 40 × 50 inch throw covered in tiny portraits. There’s room for two if they’re willing to share.", sheet:"keepsakes", tile:1},
  suncatcher:{copy:"Their portrait catches the afternoon light in the window where they used to sit.", sheet:"keepsakes", tile:2},
};

export function BoxCollection({full=false}:{full?:boolean}) {
  const [set, select] = useState(sets[0]);
  const [focus, show] = useState<GiftItemId | null>(null);
  const tier = TIER_SPECS[set.id];
  const detail = focus && { ...items[focus], label: GIFT_ITEMS_META[focus].shortLabel };
  return (
    <section id="boxes" data-tier={set.id} className="pp-boxes pp-inner">
      <div className="product-header">
        {full ? <h1 className="headline">Gift boxes</h1> : <h2 className="headline">Inside the box</h2>}
        <div className="box-chooser" role="group" aria-label="Gift box collection">
          {sets.map(option => (
            <button key={option.id} aria-pressed={option.id === set.id}
              onClick={() => { select(option); show(null); }}>
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="pp-spread">
        <figure>
          <div className="pp-product" key={focus || set.id}>
            {detail ? <ProductShot sheet={detail.sheet} tile={detail.tile} alt={detail.label+" with Captain’s portrait"}/>
            : <Photo name={set.image} alt={set.label + " box with Captain’s personalized gifts"}/>}
            {detail &&
              <button onClick={()=>show(null)}><RotateCcw size={16}/> Full box</button>}
          </div>
          <figcaption>Preview with Captain. Try your own photo in the studio.</figcaption>
        </figure>
        <div className="pp-details">
          <h3>{set.label} <span><Price tier={set.id} fallback={tier.priceUsd}/></span></h3>
          <p>{set.intro}</p>
          <div className="piece-list" aria-label="Explore each gift">
            {tier.itemIds.map(id => (
              <div key={id}>
                <button aria-expanded={id===focus} onClick={()=>show(id === focus ? null : id)}>
                  {GIFT_ITEMS_META[id].shortLabel}{id === focus ? <Minus/> : <Plus/>}
                </button>
                {id === focus && <div className="piece-info"><p>{set.id === "memorial" ? remembrance[id] ?? items[id].copy : items[id].copy}</p><div className="piece-inline"><ProductShot sheet={items[id].sheet} tile={items[id].tile} alt={GIFT_ITEMS_META[id].shortLabel + " with Captain’s portrait"}/></div></div>}
              </div>
            ))}
          </div>
          <div className="gift-actions"><StudioLink tier={set.id}>Preview this box</StudioLink><OrderLink tier={set.id}/>
            {!full && <Link prefetch={false} href="/boxes/#compare" className="text-link">Compare boxes ↗</Link>}</div>
          <small className="subtle">{system?"Test prices in USD. No charges or shipments.":"Estimated price in USD. Orders aren’t open yet."}</small>
        </div>
      </div>
    </section>
  );
}

const album = [
  ["smile", "happy", "That grin", "Captain grinning up at the camera", "Captain’s smile, drawn in ink"],
  ["park", "catch", "Frisbee time", "Captain bringing a yellow frisbee back", "Captain going full stretch for a catch"],
  ["nap", "sleep", "Off duty", "Captain curled up for a nap", "Captain fast asleep in a ball of fluff"],
];

export function CaptainStory() {
  const [scene,setScene] = useState(0);
  const [photo,sketch,note,label,drawing] = album[scene];
  return (
    <section className="pp-captain" id="captain">
      <Wave/>
      <div className="pp-inner pp-album">
        <div className="pp-words">
          <h2 className="headline">Meet{" "}<br/>Captain<span>.</span></h2>
          <p>Captain is our Border Collie. We know that lopsided grin, those ears and the yellow disc almost as big as his face.</p>
          <p>We turned a few favorite photos into portraits with the help of AI. We want you to spot your dog on a tote before you even read the name.</p>
        </div>
        <div className="album-stage">
          <div className="album-pair" key={photo}>
            <figure className="snapshot"><Photo name={photo} alt={label}/><figcaption>Captain ♥</figcaption></figure>
            <figure className="sketch-page"><Photo name={sketch} alt={drawing}/><figcaption>{note}</figcaption></figure>
            <Heart/>
          </div>
          <div className="album-switch" role="group" aria-label="Captain’s photo album">
            {album.map((entry,i)=><button key={entry[0]} aria-pressed={scene===i} onClick={()=>setScene(i)}>{entry[2]}</button>)}
          </div>
        </div>
      </div>
      <Wave flip/>
    </section>
  );
}

const questions = [
  ["Can I use my own dog’s photo?", "Yes. In Box Studio, choose “Use my photo” and add your dog’s name. Try a crop or a color filter and see their face on the gifts. Your photo stays in this browser."],
  ["Will my photo become an illustration?", system?"Box Studio previews your photo. In Create you can make a portrait or sticker set with a separate credit balance. The local demo uses artwork templates.":"Not in this preview. You’ll see your photo on the gifts, with optional filters for color and framing. We used AI to illustrate the sample dogs."],
  ["Can I make a box for someone else?", "Yes. Start with a photo of their dog. Put the dog’s name on the gifts, then use “Write a note” for the person opening the box."],
  ["Can two dogs share a box?", "Each design features one dog. If your favorite photo has two, try using Crop to frame just one face."],
  ["Is there a box in memory of a dog?", "Always By Your Side includes a window suncatcher and a remembrance card. You can write a memory on the portrait card or leave it blank."],
  ["What can I save?", "Choose “Save portrait” for the image alone. Under “Review my box,” you can also save a JPG with the portrait, gift list and estimated price. Your personal note stays off both images."],
  ["Are these customer photos?", "Captain is our dog. We created the four gallery stories, dogs and people with AI to show how the gifts could look. The product images are digital previews."],
  ["Can I order a box yet?", system?"Choose Build my box to check your print proofs and try the entire checkout. Only simulated payments and shipping are available.":"Orders aren’t open yet. Designing and saving a box is free. Prices are estimates in US dollars before shipping. Shipping rates, delivery times and return terms are still being finalized."],
];

export function FAQ() {
  return (
    <section className="pp-inner pp-faq" id="faq">
      <div>
        <h2 className="headline">FAQ</h2>
        <Photo name="designer" alt="Captain on customer service duty with his laptop"/>
      </div>
      <div className="questions">
        {questions.map(([q,a])=><details key={q} name="faq">
          <summary>{q}<Plus aria-hidden="true"/></summary>
          <p>{a}</p>
        </details>)}
      </div>
    </section>
  );
}

export function PageFooter() {
  return <>
    <TennisCursor/>
    <CaptainGuide/>
    <footer className="pp-footer">
      <Wave/>
      <div className="pp-inner">
        <div className="fetch">
          <div>
            <h2 className="headline">Who’s their <br/>#1 fan?</h2>
            <p>Yes, you count.</p>
            <StudioLink tier="core">Preview my box</StudioLink>
          </div>
          <Photo name="gift-run" alt="Captain delivering a red gift box at full speed"/>
        </div>
        <div className="foot-nav">
          <Link href="/" aria-label="PixelPup home"><PixelPupLogo variant="inline" height={30} theme="dark"/></Link>
          <nav aria-label="Footer">
            {[...navItems,["story","Our story"],["help/#faq","FAQ"]].map(([id,title]) => <Link prefetch={false} key={id} href={"/"+id+(id.includes("#")?"":"/")}>{title}</Link>)}
          </nav>
          <span>© 2026 PixelPup</span>
        </div>
      </div>
    </footer>
  </>;
}
