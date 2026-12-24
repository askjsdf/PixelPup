"use client";
import {Price,Extras,system} from "@/components/system/Store"


import Link from "next/link";
import { useState, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, ArrowLeft, RotateCcw, Plus, Check } from "lucide-react";
import { Header, HeroSection } from "./HeroSection";
import { PageFooter } from "./BoxStory";
import { Heart, StudioLink, Swoop, Wave, Rays } from "./Ink";
import { TIER_SPECS } from "@/lib/brandData";
import { looks, finishes, galleryFile, artUrl, captainPhoto, captainMoments, studioUrl, getLook, getFinish, type Look, type LookId, type Finish } from "@/lib/looks";

const pageFor = (dog:Look) => "/gallery/" + dog.id + "/";
const palette = (dog:Look) => ({ "--accent":dog.accent, "--tint":dog.tint } as CSSProperties);
const proof = "AI-created scenes show how the gifts could look.";
const prices = {core:"Core", deluxe:"Deluxe", memorial:"Always By Your Side"};

function Paper({current, studio, children}:{current:string;studio?:string;children:ReactNode}){
  return <div id="top" className="pup">
    <a className="skip" href="#content">Skip to content</a>
    <Header current={current} studio={studio}/>
    <main id="content">{children}{!studio&&<Extras area={current}/>}</main>
    <PageFooter/>
  </div>;
}

export function Cover() {
  const [guest, cast] = useState<Look|null>(null);
  return <>
    <HeroSection dog={guest} onCast={cast}/>
    <Extras area="home"/>
    <section className="pp-inner short-run" id="editions">
      <div className="issue-head">
        <div>
          <h2 className="headline">Off the camera roll<span>.</span></h2>
          <p>A tote for you, a bandana for them, and one very familiar face.</p>
        </div>
        <Link className="text-link" prefetch={false} href="/gallery/">See the gallery <ArrowUpRight/></Link>
      </div>
      <div className="contacts">
        {looks.map(dog=><Link key={dog.id} style={palette(dog)} prefetch={false} href={pageFor(dog)} className="proof-print">
          <img loading="lazy" width="864" height="1080" src={dog.poster} alt={dog.alt}/>
          <span>{dog.name} <ArrowUpRight/></span>
        </Link>)}
      </div>
      <p className="subtle">{proof}</p>
    </section>
    <Mixer key={guest?.id} initial={guest || looks[0]} mode="home"/>
  </>;
}

export function Gallery() {
  const [style,filter]=useState(""),[occasion,usage]=useState("")
  const matches=looks.filter(d=>(!style||d.style===style)&&(!occasion||(occasion==="out"?["otto","onyx","dot"].includes(d.id):d.id==="peach")))
  return <Paper current="gallery">
    <div className="pp-inner collection">
      <header className="issue-head">
        <h1 className="headline">Gallery<Heart/></h1>
        <div>
          <p>Where would your dog be happiest, on the court or on the couch? Pick a story to see the gifts up close.</p>
          <small className="subtle">{proof}</small>
        </div>
      </header>
      {system&&<div className="pp-filter">
       <label>Look <select value={style} onChange={e=>filter(e.target.value)}><option value="">All styles</option>{finishes.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
       <label>Occasion <select value={occasion} onChange={e=>usage(e.target.value)}><option value="">All occasions</option><option value="out">Out & about</option><option value="in">At home</option></select></label>
       {!matches.length&&<p>No matching stories.</p>}
       {(style||occasion)&&<button className="text-link" onClick={()=>{filter("");usage("")}}>Reset filters</button>}
      </div>}
      <div className="index-grid">
        {matches.map((dog,i)=><article key={dog.id} style={palette(dog)}>
          <Link prefetch={false} href={pageFor(dog)} className="index-link">
            <div className="index-frame">
              <img loading={i>1?"lazy":"eager"} width="864" height="1080" src={dog.poster} alt={dog.alt}/>
            </div>
            <div className="index-type">
              <span className="issue-no">0{i+1} / {dog.name} · {getFinish(dog.style).name}</span>
              <h2>{dog.title.join(" ")}</h2>
              <ArrowUpRight/>
            </div>
          </Link>
          <p>{dog.line}</p>
          {system&&<a className="text-link" href={"/create/?style="+dog.style}>Try {getFinish(dog.style).name} with my dog ↗</a>}
        </article>)}
      </div>
      <div className="type-outro">
        <h2 className="headline">Which suits your pup?</h2>
        <Link className="text-link" prefetch={false} href="/styles/">Compare art styles <ArrowRight/></Link>
      </div>
    </div>
  </Paper>;
}

type Spot = {x:number;y:number;pin:[number,number];name:string;detail:string};
const details:Record<LookId,Spot[]> = {
  onyx:[
    {x:72,y:70,pin:[90,73],name:"Bandana",detail:"Even in miniature, you’d know those pointed ears anywhere."},
    {x:37,y:78,pin:[24,79],name:"Bag charm",detail:"The same sharp ears, small enough to clip to a bag."},
  ],
  dot:[{x:31,y:76,pin:[54,78],name:"Bandana",detail:"Daisies, floppy ears and the same red checks as her best friend’s scarf."}],
  peach:[
    {x:79,y:53,pin:[72,36],name:"Pillow",detail:"The edge of the pillow follows the curl of Peach’s ears."},
    {x:55,y:91,pin:[37,85],name:"Blanket",detail:"Tiny portraits of Peach peek out between the flowers."},
  ],
  otto:[
    {x:73,y:58,pin:[89,42],name:"Canvas tote",detail:"One long nose, one yellow ball and Otto’s name in court green."},
    {x:37,y:55,pin:[20,59],name:"Bandana",detail:"Tiny silhouettes in cream on a court-green bandana."},
  ],
};

function CampaignPhoto({dog}:{dog:Look}){
  const [focus,setFocus] = useState<Spot|null>(null);
  const controls = useRef<(HTMLButtonElement|null)[]>([]);
  return <figure className="campaign-shot" onKeyDown={e=>{if(e.key==="Escape")setFocus(null)}}>
    <div className="campaign-crop">
      <img src={dog.poster} alt={dog.alt} width="864" height="1080" fetchPriority="high"
        style={focus?{transform:"scale(2.35)",transformOrigin:focus.x+"% "+focus.y+"%"}:undefined}/>
      {details[dog.id].map((spot,i)=><button key={spot.name}
        style={{left:spot.pin[0]+"%",top:spot.pin[1]+"%"}}
        className="print-pin" aria-label={"Zoom in on "+spot.name.toLowerCase()} hidden={!!focus}
        onClick={()=>{setFocus(spot);controls.current[i]?.focus({preventScroll:true})}}>
        <Plus aria-hidden="true"/>
      </button>)}
      {focus && <button className="reset-shot" onClick={()=>setFocus(null)}><RotateCcw size={16}/> Full photo</button>}
    </div>
    <figcaption className="shot-controls">
      {details[dog.id].map((spot,i)=><button key={spot.name} ref={el=>{controls.current[i]=el}} aria-pressed={focus===spot} onClick={()=>setFocus(focus===spot?null:spot)}>
        <Plus size={15}/>{spot.name}
      </button>)}
    </figcaption>
    <span className="subtle" aria-live="polite">{focus ? focus.detail : "Select a gift to see the print up close."}</span>
  </figure>;
}

export function LookPage({id}:{id:LookId}){
  const dog=getLook(id), i=looks.indexOf(dog);
  const next=looks[(i+1)%looks.length];
  return <Paper current="gallery" studio={studioUrl(dog)}>
    <div className="spread" style={palette(dog)}>
      <div className="pp-inner feature">
        <div className="feature-text">
          <Link prefetch={false} className="back-index" href="/gallery/"><ArrowLeft size={18}/> Gallery &nbsp; / &nbsp; 0{i+1}</Link>
          <h1 className="headline">{dog.title[0]}{" "}<br/>{dog.title[1]}</h1>
          <div className="byline"><img src={dog.photo} alt=""/><span>{dog.name} · {dog.breed}</span></div>
          <p>{dog.story}</p>
          <div className="story-action">
            <StudioLink href={studioUrl(dog)}>Preview {dog.name}’s box</StudioLink>
            {system&&<a className="text-link" href={"/create/?style="+dog.style}>Use this look ↗</a>}
            <span>{prices[dog.tier]} · <Price tier={dog.tier} fallback={TIER_SPECS[dog.tier].priceUsd}/></span>
          </div>
          <small className="subtle">AI-created scene. Price is an estimate in USD.</small>
        </div>
        <CampaignPhoto key={dog.id} dog={dog}/>
      </div>
    </div>
    <Mixer key={dog.id} mode="story" initial={dog}/>
    <Link className="pp-inner next-story" href={pageFor(next)} prefetch={false} style={palette(next)}>
      <img src={next.poster} alt=""/>
      <div><span className="issue-no">Up next · {next.name}</span>
        <h2 className="headline">{next.title.join(" ")}</h2></div>
      <ArrowRight/>
    </Link>
  </Paper>;
}

// Captain has his own album. The other four dogs each have a campaign page.
const captainStudy = {
  id:"captain", name:"Captain", photo:captainPhoto(), style:"graphic", tier:"deluxe", color:"coral",
} as const;
const samples = [captainStudy, ...looks];
type Sample = typeof samples[number];

function Tote({dog,finish}:{dog:Sample;finish:Finish}) {
  return <div className="print-tote">
    <img className="bag" loading="lazy" src={galleryFile("tote")} alt="" width="900" height="1125"/>
    <div className="screen-print" key={dog.id+finish}>
      <img src={artUrl(dog.id,finish)} alt={dog.name+" in "+getFinish(finish).name+" on a canvas tote"}/>
      <span>{dog.name}</span>
    </div>
  </div>;
}

function Mixer({initial,mode}:{initial:Sample;mode:"home"|"story"|"page"}) {
  const [dog,chooseDog]=useState(initial);
  const [style,chooseStyle]=useState<Finish>(initial.style);
  const finish=getFinish(style);
  const full=mode==="page";
  const title=full ? "Art styles" : "One pup. Four styles.";
  const Heading=full?"h1":"h2";
  const captain=dog.id==="captain";
  const photo=captain ? captainPhoto(style) : dog.photo;
  const intro=captain
    ? "Four real photos of Captain, four different portraits. Choose a style to see the photo that inspired it."
    : "Pick a dog, then switch styles to see how each portrait looks on the tote.";
  const studioFor=(id:Finish)=>studioUrl(dog,id,captain||mode==="story"?dog.tier:"core");
  const studio=studioFor(style);
  const panel=<section className={"ink-lab lab-"+mode} id="styles"
    style={{"--accent":finish.ink,"--edge":finish.paper} as CSSProperties}>
    {mode==="home" && <Wave/>}
    <div className="pp-inner lab-inside">
      <div className="lab-intro">
        <Heading className="headline">{title}</Heading>
        <p>{full ? intro : `Which one feels most like ${dog.name}? Pick a style to see it on the tote.`}</p>
      </div>
      <div className="print-desk">
        <div className="original-print" key={captain?style:dog.id}>
          <img width="400" height="400" src={photo} alt={dog.name+"’s reference photo"}/>
          <span>{dog.name} <Heart/></span>
          <Swoop/>
        </div>
        <Tote dog={dog} finish={style}/>
        <Rays className="print-rays"/>
      </div>
      <div className="lab-options">
        {full && <div className="sample-line" role="group" aria-label="Choose a sample dog">
          {samples.map(item=><button key={item.id} aria-pressed={item.id===dog.id} onClick={()=>chooseDog(item)}>
            <img src={item.photo} alt=""/>{item.name}
          </button>)}
        </div>}
        <div className="study-line" role="group" aria-label="Choose a portrait style">
          {finishes.map(item=><button key={item.id} aria-pressed={item.id===style} onClick={()=>chooseStyle(item.id)}>
            <span><img loading={full?"eager":"lazy"} src={artUrl(dog.id,item.id)} width="190" height="190" alt=""/>
            {item.id===style && <Check size={20}/>}</span>{item.name}
          </button>)}
        </div>
        <p aria-live="polite" className="finish-note"><strong>{finish.name}.</strong> {captain?captainMoments[style]:finish.detail}</p>
        <div className="story-action">
          <StudioLink href={studio}>Preview this box</StudioLink>
          {system&&<a className="text-link" href={"/create/?style="+style}>Create with my photo ↗</a>}
          {full ? <Link prefetch={false} href={captain?"/story/":pageFor(dog)} className="text-link">{dog.name}’s story <ArrowUpRight/></Link>
            : <Link prefetch={false} href="/styles/" className="text-link">Meet more pups <ArrowUpRight/></Link>}
        </div>
        <small className="subtle">These are sample AI portraits. In the studio, you can try color filters on your own photo.</small>
      </div>
    </div>
    {mode==="home" && <Wave flip/>}
  </section>;
  return full?<Paper current="styles" studio={studio}>
    {panel}
    <section className="pp-inner edition-row">
      <div className="issue-head">
        <h2 className="headline">{dog.name}’s portraits.</h2>
        {captain
          ? <p>Captain’s first portrait was <Link className="sketch-link" prefetch={false} href="/studio/?look=captain&tier=deluxe&color=coral">a black-and-white sketch</Link>. Now even that yellow disc has a place on the tote. Choose a portrait to see the full box.</p>
          : <p>Look at the ears, the eyes, the tilt of the head. Which detail gives {dog.name} away? Choose a portrait to see it on the gifts.</p>}
      </div>
      <div className={captain?"studies album-studies":"studies"}>
        {finishes.map(item=><Link prefetch={false} key={item.id} href={studioFor(item.id)} style={{"--accent":item.ink,"--tint":item.paper} as CSSProperties}>
          <div>
            {captain && <img className="album-reference" width="400" height="400" loading="lazy" alt={"Captain’s photo for "+item.name} src={captainPhoto(item.id)}/>}
            <img width="450" height="450" loading="lazy" alt={dog.name+" in "+item.name} src={artUrl(dog.id,item.id)}/>
          </div>
          <span>{item.name} <ArrowUpRight/></span>
        </Link>)}
      </div>
      <Link href="/help/#photos" prefetch={false} className="text-link">What makes a good photo? <ArrowRight/></Link>
    </section>
  </Paper>:panel;
}

export function Styles(){return <Mixer mode="page" initial={captainStudy}/> }
