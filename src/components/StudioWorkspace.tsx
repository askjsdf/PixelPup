"use client";
import {system,Price,useStore} from "@/components/system/Store"

import {StudioSave} from "./system/StudioSave"

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUp, Box, Check, ChevronDown, Crop, Download, FlipHorizontal2, Image as ImageIcon,
  Images, Mail, PackageOpen, Rotate3D, RotateCcw, Upload, X,
} from "lucide-react";
import { BOX_COLORS, BREED_PRESETS, GIFT_ITEMS_META, TIER_SPECS } from "@/lib/brandData";
import { renderBoxSummary } from "@/lib/boxSummary";
import { validatePhoto } from "@/lib/validatePhoto";
import { analyzeUploadedPhoto } from "@/lib/photoQualityCheck";
import { useStudioStore } from "@/store/useStudioStore";
import { artUrl, captainMoments, captainPhoto, finishes, getFinish, getLook, looks, type Finish, type PortraitId } from "@/lib/looks";
import { drawProof, printFinish } from "@/lib/studioPrint";
import type { BoxColorId, BoxTierId, GiftItemId, PhotoCrop, PhotoQualityReport } from "@/types/studio";
import { PixelPupLogo } from "./PixelPupLogo";
import { CaptainGuide } from "./CaptainGuide";
import { UnboxingStageLoader, type PreviewMode } from "./three/UnboxingStageLoader";
import s from "@/app/studio/studio.module.css";

const labels: Record<GiftItemId, string> = {
  tote: "Tote", pillow: "Pillow", card: "Card & stickers", keychain: "Charm",
  blanket: "Blanket", suncatcher: "Suncatcher", bandana: "Bandana",
};
const tiers: Record<BoxTierId, [string, string]> = {
  core: ["Core", "Five gifts, including a dog bandana"],
  memorial: ["Always By Your Side", "A suncatcher and remembrance card in place of the bandana"],
  deluxe: ["Deluxe", "All five Core gifts plus a flannel blanket"],
};
const captain = BREED_PRESETS["border-collie"];
const memorialNote = "Tell me your favorite story again. I’ll always want to hear it.";

// Keep only public design choices in links. Photos, names and messages stay in memory.
function studioQuery() {
  const { search, hash } = window.location;
  return new URLSearchParams(hash.startsWith("#/studio") ? hash.split("?")[1] : search);
}

function syncChoices() {
  const { tierId, boxColor, petProfile, activePaletteId } = useStudioStore.getState();
  const params = new URLSearchParams({ tier: tierId, color: boxColor });
  const style = printFinish(activePaletteId);
  if (petProfile.lookId || style) params.set("look", petProfile.lookId || "captain");
  if (style) params.set("style", style);
  const offline = window.location.hash.startsWith("#/studio");
  const address = (offline ? "#/studio/?" : "?") + params;
  try {
    window.history.replaceState(window.history.state, "", address);
  } catch {
    if (offline) window.location.replace(address);
  }
}

function openDesign() {
  const params = studioQuery();
  const state = useStudioStore.getState();
  const tier = params.get("tier");
  const color = params.get("color");
  const style = printFinish(params.get("style"));
  const sample = params.get("look");
  const look = sample ? looks.find(dog => dog.id === sample)
    : style ? looks.find(dog => dog.style === style) : undefined;
  if (tier === "core" || tier === "memorial" || tier === "deluxe") state.setTier(tier);
  else if (look) state.setTier(look.tier);
  if (color && Object.hasOwn(BOX_COLORS, color)) state.setBoxColor(color as BoxColorId);
  else if (look) state.setBoxColor(look.color);
  if (look || style || sample === "captain") {
    void state.choosePrint(look?.id, style);
  } else if (!state.currentAsset && !state.isGenerating) {
    if (state.petProfile.isDemoPet && !state.petProfile.lookId) void state.initDemoDog("border-collie");
    else void state.regenerateDesign();
  }
}

// Only visitor uploads use a local color proof.
function ProofThumb({ src, finish }: { src: string; finish: Finish }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    canvas.current?.getContext("2d")?.clearRect(0, 0, 144, 144);
    const image = new Image();
    image.onload = () => {
      const ctx = canvas.current?.getContext("2d");
      if (ctx) drawProof(ctx, image, finish);
    };
    image.src = src;
    return () => { image.onload = null; };
  }, [src, finish]);
  return <canvas ref={canvas} width={144} height={144} aria-hidden="true"/>;
}

function StyleOptions({ dog, source, finish, onPick }: {
  dog?: PortraitId; source: string; finish?: Finish; onPick: (style?: Finish) => void;
}) {
  return <div className={s.options} data-captain={dog === "captain"}>
    {dog === "captain" && <button aria-label="Original sketch" aria-pressed={!finish} onClick={() => onPick()}>
      <span className={s.sketch}>
        <img alt="" src="/captain/portrait.webp"/>
        {!finish && <i><Check size={13} strokeWidth={3}/></i>}
      </span>
      Sketch
    </button>}
    {finishes.map(({id, name, ink, paper}) => (
      <button key={id} aria-pressed={id === finish} onClick={() => onPick(id)}>
        <span style={{backgroundColor: paper, borderColor: id === finish ? ink : undefined}}>
          {dog ? <img alt="" src={artUrl(dog, id)}/> : <ProofThumb src={source} finish={id}/>}
          {id === finish && <i style={{backgroundColor: ink}}><Check size={13} strokeWidth={3}/></i>}
        </span>
        {name}
      </button>
    ))}
  </div>;
}

const centered: PhotoCrop = { x: .5, y: .5, zoom: 1 };

function PhotoFraming({ photo, onApply }: { photo: PhotoQualityReport; onApply: () => void }) {
  const saved = useStudioStore(state => state.petProfile.crop);
  const applyPhotoCrop = useStudioStore(state => state.applyPhotoCrop);
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{x: number; y: number; origin: PhotoCrop} | null>(null);
  const [crop, setCrop] = useState(centered);
  // Keep the centre in original-image coordinates. Re-opening the cropper
  // always starts from the original local photo, never a recompressed crop.
  const { width, height } = photo;
  const side = Math.min(width, height) / crop.zoom;
  function place(x: number, y: number, zoom = crop.zoom) {
    const radius = Math.min(width, height) / (zoom * 2);
    const clamp = (v: number, limit: number) => Math.max(limit, Math.min(1 - limit, v));
    setCrop({ x: clamp(x, radius / width), y: clamp(y, radius / height), zoom });
  }
  function apply() {
    const img = image.current;
    if (!img?.naturalWidth) return;
    const canvas = document.createElement("canvas");
    const size = Math.min(img.naturalWidth, img.naturalHeight) / crop.zoom;
    canvas.width = canvas.height = Math.max(1, Math.round(size));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(img, crop.x * img.naturalWidth - size / 2, crop.y * img.naturalHeight - size / 2,
      size, size, 0, 0, canvas.width, canvas.height);
    void applyPhotoCrop(canvas.toDataURL("image/jpeg", .96), crop);
    onApply();
    dialog.current?.close();
  }

  return <>
    <button onClick={() => {setCrop(saved ?? centered); dialog.current?.showModal();}}><Crop size={14}/>Crop</button>
    <dialog ref={dialog} className={s.framing} aria-labelledby="crop-title">
      <div>
        <h2 id="crop-title">Frame your pup</h2>
        <button aria-label="Cancel crop" onClick={() => dialog.current?.close()}><X size={21}/></button>
      </div>
      <p id="crop-help">Drag the photo or use the arrow keys. Leave room for both ears and the tip of that nose.</p>
      <div className={s.cropWindow} tabIndex={0} role="group" aria-label="Photo position" aria-describedby="crop-help"
        onPointerDown={event => {
          if (!event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, origin: crop };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={event => {
          if (!event.isPrimary || !drag.current) return;
          const { x, y, origin } = drag.current;
          const ratio = side / event.currentTarget.clientWidth;
          place(origin.x - (event.clientX - x) * ratio / width, origin.y - (event.clientY - y) * ratio / height);
        }}
        onKeyDown={event => {
          const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
          const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
          if (!dx && !dy) return;
          event.preventDefault();
          place(crop.x - dx * side / width / 24, crop.y - dy * side / height / 24);
        }}>
        <img ref={image} src={photo.normalizedDataUrl} alt="Your original photo" draggable={false} style={{
          width: 100 * width / side + "%", height: 100 * height / side + "%",
          left: 50 - 100 * crop.x * width / side + "%", top: 50 - 100 * crop.y * height / side + "%",
        }}/>
      </div>
      <label>Zoom <input type="range" min="1" max="3" step=".05" value={crop.zoom}
        onChange={e => place(crop.x, crop.y, e.currentTarget.valueAsNumber)}/>{crop.zoom.toFixed(2)}×</label>
      <div>
        <button onClick={() => setCrop(centered)}><RotateCcw size={15}/>Reset crop</button>
        <button className={s.applyCrop} onClick={apply}><Check size={16}/>Use crop</button>
      </div>
    </dialog>
  </>;
}

function Stage() {
  const { petProfile, tierId, unboxingPhase, inspectedItem, inspectItem, closeBox3D, openBox3D, toggleCardFlip, cardFlipped } = useStudioStore();
  const [mode, setMode] = useState<PreviewMode>("loading");
  const finish = printFinish(useStudioStore(s => s.activePaletteId));
  const is3D = mode === "3d";
  const closed = unboxingPhase === "closed";
  const name = petProfile.petName.trim() || "My Pup";
  return (
    <section id="box-preview" className={s.stage} aria-label="Gift box preview"
      style={finish ? { backgroundColor: getFinish(finish).paper } : undefined}>
      <div className={s.tools}>
        <div className={s.signature}>
          {inspectedItem ? GIFT_ITEMS_META[inspectedItem].shortLabel : (tierId === "memorial" ? "For " : "Starring ") + name}
          <svg width="102" height="9" viewBox="0 0 102 9" aria-hidden="true">
            <path d="M2 7Q40 -1 100 3Q52 4 26 7" fill="none" stroke="#db4b3d" strokeLinecap="round" strokeWidth="2.5"/>
          </svg>
        </div>
        {mode === "unsupported" ? <span className={s.micro}>2D preview</span> :
          <div className={s.switcher} aria-label="Preview mode">
            <button onClick={() => setMode("3d")} aria-pressed={is3D}><Box size={15}/>3D</button>
            <button onClick={() => setMode("paper")} aria-pressed={!is3D}><ImageIcon size={15}/>2D</button>
          </div>}
      </div>
      <div className={s.viewer}><UnboxingStageLoader mode={mode} setMode={setMode}/></div>
      <div className={s.stageControls}>
        <div className={s.actions}>
          {inspectedItem && <button onClick={() => inspectItem(null)}><ArrowLeft size={16}/>Full box</button>}
          {inspectedItem === "card" && <button onClick={toggleCardFlip}><FlipHorizontal2 size={16}/>{cardFlipped ? "Show front" : "Read note"}</button>}
          {!inspectedItem && <button className={closed ? s.open : ""} onClick={closed ? openBox3D : closeBox3D}>
            {closed ? <PackageOpen size={18}/> : <Box size={16}/>}{closed ? "Open box" : "Close box"}
          </button>}
          {is3D && inspectedItem !== "card" && <span className={s.hint}><Rotate3D size={17}/>Drag to rotate</span>}
        </div>
        {!closed && <div className={s.dock} aria-label="Inspect a gift">
          {TIER_SPECS[tierId].itemIds.map((id) => (
            <button key={id} aria-pressed={inspectedItem === id} onClick={() => inspectItem(inspectedItem === id ? null : id)}>
              {labels[id]}
            </button>
          ))}
        </div>}
      </div>
    </section>
  );
}

export function StudioWorkspace() {
  const {
    petProfile, currentAsset, tierId, boxColor, setTier, setBoxColor, updatePetMeta, choosePrint, activePaletteId,
    setUploadedPhoto, regenerateDesign, isGenerating, generationProgressText, inspectItem, toggleCardFlip,
  } = useStudioStore();
  const [showSamples, setShowSamples] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [previewAbove, setPreviewAbove] = useState(false);
  const summary = useRef<HTMLDialogElement>(null);
  const album = useRef<HTMLDialogElement>(null);
  const [largeCard, setLargeCard] = useState(false);
  const summaryRequest = useRef(0);
  const [summaryUrl, setSummaryUrl] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [photoError, setPhotoError] = useState("");
  // Keep the full-resolution original in this tab's memory, separate from the 3D texture.
  const [original, keepOriginal] = useState<{ file: File; report: PhotoQualityReport; token: number }>();
  const [reading, setReading] = useState(false);
  const [namePending, setNamePending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const editTimer = useRef<number | undefined>(undefined);
  const uploadRequest = useRef(0);
  const name = petProfile.petName.trim() || "My Pup";
  const ready = currentAsset && !reading && !isGenerating && !namePending;
  const color = BOX_COLORS[boxColor];
  const catalog=useStore()
  const offer=catalog?.boxes.find((b:any)=>b.tier===tierId)
  const tier = {...TIER_SPECS[tierId],...(offer?{priceUsd:offer.price/100}:{})};
  const sample = petProfile.lookId ? getLook(petProfile.lookId) : undefined;
  const originalName = sample?.name || captain.demoDogName;
  const finish = printFinish(activePaletteId);
  const demo = petProfile.isDemoPet ? sample?.id ?? "captain" : undefined;
  const source = petProfile.uploadedImageUrl || sample?.photo || captainPhoto(finish);
  const styleName = finish ? getFinish(finish).name + (demo ? "" : " filter") : demo ? "Captain’s sketch" : "Photo print";
  const caption = demo === "captain"
    ? finish ? captainMoments[finish] : "The head tilt that started it all."
    : finish ? getFinish(finish).detail : "";
  const saveName = "PixelPup-" + name.replace(/[^\p{L}\p{N}_-]/gu, "-") + ".jpg";

  useEffect(() => {
    openDesign();
    setInitialized(true);
    const preview = document.getElementById("box-preview");
    const observer = new IntersectionObserver(([entry]) => {
      setPreviewAbove(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    if (preview) observer.observe(preview);
    return () => {
      observer.disconnect();
      uploadRequest.current++;
      if (editTimer.current) {
        window.clearTimeout(editTimer.current);
        void useStudioStore.getState().regenerateDesign();
        editTimer.current = undefined;
      }
    };
  }, []);

  useEffect(() => {
    const message = useStudioStore.getState().petProfile.customCardMessage;
    if (tierId === "memorial" && message === captain.defaultCardMessage) {
      updatePetMeta({ customCardMessage: memorialNote });
    } else if (tierId !== "memorial" && message === memorialNote) {
      updatePetMeta({ customCardMessage: captain.defaultCardMessage });
    }
  }, [tierId, petProfile.isDemoPet, petProfile.customCardMessage, updatePetMeta]);

  function rename(petName: string) {
    updatePetMeta({ petName });
    setNamePending(true);
    window.clearTimeout(editTimer.current);
    editTimer.current = window.setTimeout(() => {
      editTimer.current = undefined;
      setNamePending(false);
      void regenerateDesign();
    }, 280);
  }

  async function usePhoto(file?: File) {
    if (!file) return;
    const request = ++uploadRequest.current;
    setPhotoError("");
    setReading(true);
    try {
      await validatePhoto(file);
      if (request !== uploadRequest.current) return;
      const report = await analyzeUploadedPhoto(file);
      if (request !== uploadRequest.current) return;
      const previous = useStudioStore.getState().petProfile;
      const customName = previous.isDemoPet && previous.petName === originalName ? "" : previous.petName;
      setShowSamples(false);
      setNoteOpen(false);
      keepOriginal({ file, report, token: request });
      await setUploadedPhoto(report, customName);
      if (request === uploadRequest.current) nameField.current?.select();
    } catch (err) {
      if (request === uploadRequest.current) setPhotoError(err instanceof Error ? err.message : "We couldn’t open that photo. Try another JPG, PNG or WebP.");
    } finally {
      if (request === uploadRequest.current) setReading(false);
    }
  }

  function pickTier(tier: BoxTierId) {
    setTier(tier);
    inspectItem(null);
    setNoteOpen(false);
    syncChoices();
  }

  function pickPrint(style?: Finish) {
    if (finish === style) return;
    setNoteOpen(false);
    void choosePrint(sample?.id, style);
    syncChoices();
  }

  function reset(dog: typeof sample, switchSample = false) {
    uploadRequest.current++;
    keepOriginal(undefined);
    setReading(false);
    setPhotoError("");
    setNoteOpen(false);
    setShowSamples(false);
    if (switchSample) setBoxColor(dog?.color ?? "coral");
    void choosePrint(dog?.id, switchSample ? dog?.style : finish, true);
    syncChoices();
  }

  function showNote() {
    setNoteOpen(!noteOpen);
    if (!noteOpen) {
      inspectItem("card");
      toggleCardFlip();
    } else {
      inspectItem(null);
    }
  }

  const boxItems = tier.itemIds.map(id => GIFT_ITEMS_META[id].shortLabel);
  if (tierId === "memorial") boxItems.push("Remembrance card");

  async function reviewBox() {
    const dialog = summary.current;
    if (!dialog || !currentAsset || !ready) return;
    const request = ++summaryRequest.current;
    setSummaryUrl(null);
    if (!dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
    }
    // Prepare before the tap so the JPG download remains a native link on mobile.
    const url = await renderBoxSummary({
      artwork: currentAsset.transparentArtworkUrl, name, tier: tiers[tierId][0],
      priceUsd: tier.priceUsd, finish, styleName, color, items: boxItems,
    }).catch(() => "");
    if (request === summaryRequest.current && dialog.open) setSummaryUrl(url);
  }

  return (
    <main className={s.studio}>
      <header className={s.header}>
        <div className={s.topbar}>
          <Link href="/" aria-label="PixelPup home" className={s.brand}><PixelPupLogo variant="inline" height={32}/></Link>
          <span className={s.studioLabel}>Box Studio</span>
          <Link href="/" className={s.back}><ArrowLeft size={16}/>Back home</Link>
          <Link href="/gallery/" className={s.gallery}>Gallery</Link>
          <CaptainGuide studio={{ tier: tierId, uploaded: !demo, look: demo, style: finish ?? undefined }}/>
          <a className={s.download} aria-disabled={!ready} href={ready ? currentAsset.posterPreviewUrl : undefined}
            download={saveName}>
            <Download size={17}/>Save portrait
          </a>
        </div>
      </header>
      {!initialized && <div role="status" className={s.preparing}><PackageOpen size={35}/>Preparing your box…</div>}
      <div className={s.body} style={{visibility: initialized ? "visible" : "hidden"}}>
        <Stage/>
        <section className={s.editor} aria-label="Customize your box">
          <h1>Design your box<span>.</span></h1>
          <p className={s.intro}>{demo
            ? "Try " + originalName + "’s portraits or preview your dog’s photo with color filters."
            : "Add your dog’s name to the gifts. Your photo stays in this browser."}</p>
          <div className={s.photo} data-dragging={dragging}
            onDragOver={(event) => {event.preventDefault(); setDragging(true);}}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {event.preventDefault(); setDragging(false); void usePhoto(event.dataTransfer.files[0]);}}>
            <button type="button" className={s.polaroid} onClick={() => input.current?.click()} aria-label="Choose a new photo">
              <img key={demo === "captain" ? finish ?? "sketch" : demo ?? "upload"} src={source} alt={demo ? originalName + "’s reference photo" : "Selected photo"}/>
            </button>
            <div className={s.profile}>
              <label className={s.micro} htmlFor="pet-name">Dog’s name</label>
              <input id="pet-name" ref={nameField} maxLength={16} value={petProfile.petName} autoComplete="off"
                placeholder="My Pup" onChange={(event) => rename(event.currentTarget.value)}/>
              <div className={s.photoActions}>
                <button onClick={() => input.current?.click()}><Upload size={15}/>{reading ? "Opening photo…" : petProfile.isDemoPet ? "Use my photo" : "Change photo"}</button>
                {petProfile.qualityReport && !reading && <PhotoFraming photo={petProfile.qualityReport} onApply={() => setNoteOpen(false)}/>}
                {(!petProfile.isDemoPet || petProfile.petName !== originalName || photoError)
                  ? <button title={"Restore " + originalName + " and reset the note"} onClick={() => reset(sample)}><RotateCcw size={13}/>Reset</button>
                  : <button aria-expanded={showSamples} onClick={() => setShowSamples(!showSamples)}>Switch dog<ChevronDown size={13}/></button>}
                <input hidden type="file" aria-label="Select photo" ref={input} accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {void usePhoto(event.target.files?.[0]); event.target.value = "";}}/>
              </div>
            </div>
          </div>
          {(photoError || (!isGenerating && generationProgressText)) && <p className={s.warning} role="alert">{photoError || generationProgressText}</p>}
          {petProfile.qualityReport?.status === "warn" && <p className={s.warning}>{petProfile.qualityReport.messages[0]}</p>}
          {showSamples && petProfile.isDemoPet && <div className={s.samples} role="group" aria-label="Try a sample dog">
            {[undefined, ...looks].map(dog => <button key={dog?.id ?? "captain"} aria-pressed={sample?.id === dog?.id}
              onClick={() => reset(dog, true)}><img src={dog?.photo ?? captain.photoRefUrl} alt=""/>{dog?.name ?? "Captain"}</button>)}
          </div>}
          <section className={s.prints} aria-label={demo ? "Art styles" : "Photo filters"}>
            <div className={s.printHeading}>
              <h2 className={s.micro}>{demo ? "Art style" : "Photo filter"}</h2>
              {demo ? <button onClick={() => album.current?.showModal()}><Images size={15}/>Photo &amp; art</button>
                : finish ? <button onClick={() => pickPrint()}><RotateCcw size={13}/>Back to photo</button>
                : <span>{styleName}</span>}
            </div>
            <StyleOptions dog={demo} source={source} finish={finish} onPick={pickPrint}/>
            <p aria-live="polite">{demo === "captain" && !finish ? "Try the original sketch or one of four AI portraits."
              : demo ? <>Sample AI portrait. {caption}</>
              : <>Filters change the colors and frame of your photo. <Link href="/styles/">See sample AI portraits.</Link></>}</p>
          </section>
          <fieldset className={s.tiers}>
            <legend className={s.micro}>Choose your box</legend>
            {Object.values(TIER_SPECS).map(({id, priceUsd}) => (
              <button key={id} aria-pressed={tierId === id} onClick={() => pickTier(id)}>
                <span className={s.radio}>{tierId === id && <Check size={14} strokeWidth={3}/>}</span>
                <span><strong>{tiers[id][0]}</strong><small>{tiers[id][1]}</small></span>
                <b><Price tier={id} fallback={priceUsd}/></b>
              </button>
            ))}
          </fieldset>
          <div className={s.colors}>
            <div><h2 className={s.micro}>Box color</h2><strong>{color.name}</strong></div>
            <div className={s.swatches}>
              {Object.values(BOX_COLORS).map(({id, name, hex, textOnLid}) => (
                <button key={id} title={name} aria-label={name} aria-pressed={id === boxColor}
                  style={{backgroundColor: hex, color: textOnLid}} onClick={() => {
                    setBoxColor(id);
                    syncChoices();
                    setNoteOpen(false);
                    useStudioStore.getState().closeBox3D();
                  }}>
                  {boxColor === id && <Check size={17} strokeWidth={3}/>}
                </button>
              ))}
            </div>
          </div>
          <div className={s.note}>
            <button onClick={showNote} aria-expanded={noteOpen}><Mail size={18}/>Write a note{noteOpen ? <X size={18}/> : <ChevronDown size={18}/>}</button>
            {noteOpen && <textarea maxLength={140} rows={4} aria-label="Note on the back of the card, up to 140 characters"
              placeholder={tierId === "memorial" ? "Share a favorite memory…" : "What’s one thing only their biggest fan would know?"}
              value={petProfile.customCardMessage} onChange={(event) => updatePetMeta({customCardMessage: event.currentTarget.value})}/>}
          </div>
          <button className={s.review} disabled={!ready} onClick={reviewBox}>
            Review my box <strong><Price tier={tierId} fallback={tier.priceUsd}/></strong><ArrowRight size={17}/>
          </button>
          <p className={s.disclaimer}>{system?"Review to save your photo and build a practice order.":"Save your design for free. Orders aren’t open yet."}</p>
        </section>
      </div>
      {previewAbove && <button type="button" className={s.jump} onClick={() => document.getElementById("box-preview")?.scrollIntoView({ block:"center" })}>
        {currentAsset && <img alt="" src={currentAsset.transparentArtworkUrl}/>} View box <ArrowUp size={16}/>
      </button>}
      {demo && <dialog ref={album} className={s.summary} aria-labelledby="album-heading"
        onClick={e => {if (e.target === e.currentTarget) album.current?.close();}}>
        <div className={s.album}>
          <button aria-label="Close comparison" onClick={() => album.current?.close()}><X size={21}/></button>
          <h2 id="album-heading">{originalName}’s album<span>.</span></h2>
          <div className={s.pair}>
            <figure><img src={source} alt={originalName + "’s reference photo"}/><figcaption>Photo</figcaption></figure>
            <figure style={{backgroundColor:finish ? getFinish(finish).paper : "#e2efeb"}}>
              <img src={finish ? artUrl(demo, finish) : "/captain/portrait.webp"} alt={finish ? originalName + " · " + styleName : styleName}/>
              <figcaption>{finish ? styleName : "Original sketch"}</figcaption>
            </figure>
          </div>
          <p aria-live="polite">{caption}</p>
          <StyleOptions dog={demo} source={source} finish={finish} onPick={pickPrint}/>
          <div className={s.albumFooter}>
            <small>AI portraits are available for sample dogs only. Try four color filters on your own photo.</small>
            <button onClick={() => album.current?.close()}>View box <ArrowRight size={16}/></button>
          </div>
        </div>
      </dialog>}
      <dialog ref={summary} className={s.summary} aria-labelledby="review-heading"
        onClose={() => {setSummaryUrl(null); setLargeCard(false)}}
        onCancel={e=>{if(largeCard){e.preventDefault(); setLargeCard(false)}}}
        onClick={e => {if (e.target === e.currentTarget) summary.current?.close();}}>
        <div className={s.reviewSpread} data-enlarged={largeCard}>
          <button aria-label="Close review" onClick={() => summary.current?.close()}><X size={22}/></button>
          <figure>{currentAsset && <button type="button" disabled={!summaryUrl} aria-expanded={largeCard}
              aria-label={largeCard ? "Back to box review" : "Enlarge box summary"}
              onClick={()=>{setLargeCard(!largeCard);if (summary.current) summary.current.scrollTop=0;}}>
            <img alt={styleName + " design for " + name} src={summaryUrl || currentAsset.posterPreviewUrl}/>
            {summaryUrl && <span>{largeCard ? "Back to review" : "Enlarge"}</span>}
          </button>}</figure>
          <div>
            <span className={s.micro}>Your box preview</span>
            <h2 id="review-heading">{tierId === "memorial" ? "For " : "Starring "}{name}<span>.</span></h2>
            <p>{styleName} · {color.name}</p>
            <h3>{tiers[tierId][0]} <span><Price tier={tierId} fallback={tier.priceUsd}/> USD</span></h3>
            <p>{boxItems.join(" · ")}</p>
            {petProfile.customCardMessage.trim() && <blockquote>“{petProfile.customCardMessage.trim()}”</blockquote>}
            <div className={s.reviewSaves}>
              {summaryUrl === "" ? <button className={s.download} onClick={reviewBox}><RotateCcw size={17}/>Try again</button> :
                <a className={s.download} aria-disabled={!summaryUrl} href={summaryUrl || undefined}
                  download={saveName.replace(".jpg", "-box.jpg")} aria-describedby="summary-note">
                  <Download size={17}/>{summaryUrl ? "Save box summary" : "Preparing summary…"}
                </a>}
              <a href={currentAsset?.posterPreviewUrl} download={saveName}>Save portrait</a>
            </div>
            <p className={s.disclaimer} id="summary-note" role="status">
              {summaryUrl === "" ? "We couldn’t create the box summary. You can still save the portrait." : "The summary shows the portrait, gifts and price. Neither download includes your note."}
            </p>
            {system?(offer?.enabled?<StudioSave
              key={JSON.stringify([tierId, name, original?.token, petProfile.crop])}
              name={name} tier={tierId} color={boxColor} crop={petProfile.crop}
              image={demo ? null : original && original.report === petProfile.qualityReport ? original.file : undefined}
            />:<p>This box is paused. <a href="/boxes/">Browse boxes</a></p>):<p className={s.disclaimer}>Estimated price before shipping. Orders aren’t open yet.</p>}
          </div>
        </div>
      </dialog>
    </main>
  );
}
