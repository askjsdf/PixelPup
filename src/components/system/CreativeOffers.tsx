"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { ArrowRight, ArrowLeft, Box, Images } from "lucide-react";
import { api } from "./client";

type Kind = "portrait" | "stickers";
type Offer = { kind: Kind; price: number; version: number; paused: boolean };
type Images = Record<string, string>;
const packs: Kind[] = ["portrait", "stickers"];
const title = { portrait: "Signature portrait", stickers: "Six tiny replies" };
const tip = {
  portrait: "Your dog’s face on a social avatar, a lock screen and a collectible star card.",
  stickers: "Six ways to answer a text with that face. Keep our lines, write your own or skip the words.",
};
const formats = {
  portrait: [
    ["avatar", "Avatar", "1024 × 1024"],
    ["lockscreen", "Lock screen", "1080 × 1920"],
    ["star-card", "Star card", "1080 × 1350"],
  ],
  stickers: [
    ["sticker-1", "6 with captions", "512 × 512"],
    ["clean-1", "6 without text", "512 × 512"],
    ["overview", "Full sheet", "1536 × 1024"],
  ],
};

function Examples({ kind, images }: { kind: Kind; images: Images }) {
  const [clean, toggle] = useState(false);
  return (
    <div className={"sk-board sk-" + kind}>
      <div className="sk-kicker">
        <span>Made for Otto</span>
        <span>Photo edition</span>
      </div>
      <div className="sk-print">
        {kind === "portrait" ? (
          <>
            <img className="sk-phone" src={images.lockscreen} alt="Otto’s phone wallpaper" />
            <img className="sk-card" src={images["star-card"]} alt="Otto’s star card" />
            <img className="sk-avatar" src={images.avatar} alt="Otto’s avatar" />
          </>
        ) : (
          <div className="sk-grid">
            {Array.from({ length: 6 }, (_, i) => (
              <img
                src={images[(clean ? "clean-" : "sticker-") + (i + 1)]}
                alt={"Otto’s sticker " + (i + 1) + (clean ? " without words" : " with words")}
                key={i}
              />
            ))}
          </div>
        )}
      </div>
      <div className="sk-input">
        <img src="/gallery-art/otto-photo.webp" alt="Otto’s original photo" />
        One reference photo
        {kind === "stickers" && (
          <button aria-pressed={clean} className="pp-btn small" onClick={() => toggle(!clean)}>
            {clean ? "Add captions" : "Hide captions"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function CreativeOffers({ kind, images }: { kind?: Kind; images: Images }) {
  const [offers, update] = useState<Offer[] | null>(null),
    [error, fail] = useState(false);
  useEffect(() => {
    let current = true;
    const fetchOffers = () =>
      api<Offer[]>("public.skills")
        .then((list) => {
          if (current) {
            update(list);
            fail(false);
          }
        })
        .catch(() => {
          if (current) {
            fail(true);
            update(null);
          }
        });
    void fetchOffers();
    window.addEventListener("focus", fetchOffers);
    return () => {
      current = false;
      window.removeEventListener("focus", fetchOffers);
    };
  }, []);
  const offer = (key: Kind) => offers?.find((s) => s.kind === key);
  const badge = (key: Kind) => {
    const s = offer(key);
    return (
      <span className="pp-chip">
        {s
          ? s.paused
            ? "Temporarily paused"
            : s.price + " credits · v" + s.version
          : error || offers
            ? "Offer unavailable"
            : "Checking credits…"}
      </span>
    );
  };
  const alternate = kind === "portrait" ? "stickers" : "portrait";
  return (
    <div className="sk-root pp-stack">
      <div className="sk-nav">
        {kind ? (
          <a href="/skills/">
            <ArrowLeft size={15} />
            All collections
          </a>
        ) : (
          <span className="pp-label">PixelPup / Digital collections</span>
        )}
        <a href="/create/?library=1">
          <Images size={16} />
          My work
        </a>
      </div>
      {error && (
        <p role="status" className="pp-error">
          We can’t check the current offers.{" "}
          <button className="pp-link" onClick={() => location.reload()}>
            Try again
          </button>
        </p>
      )}
      {!kind ? (
        <>
          <div className="sk-intro">
            <h1>
              One photo. A little fame<span>.</span>
            </h1>
            <p>
              Make something for your phone, the group chat or a gift box. Start with a single photo of your
              pup.
            </p>
          </div>
          <div className="sk-catalog">
            {packs.map((key) => (
              <a key={key} href={"/skills/" + key + "/"} className="pp-stack">
                <div className={"sk-board sk-" + key}>
                  <span className="sk-kicker">{key === "portrait" ? "01 / Portraits" : "02 / Stickers"}</span>
                  <img
                    className="sk-cover"
                    src={images[key === "portrait" ? "star-card" : "overview"]}
                    alt={"Example " + title[key] + " for Otto"}
                  />
                </div>
                <div className="sk-nav">
                  <h2>{title[key]}</h2>
                  {badge(key)}
                </div>
                <p>{tip[key]}</p>
                <span className="pp-link">
                  {key === "portrait" ? "See all 3 files" : "Explore the 13 files"} ↗
                </span>
              </a>
            ))}
          </div>
          <p className="pp-muted">
            Otto is a gallery sample. In this local edition, we arrange your photo with frames, lettering and
            color. No AI image generation, payment or shipping is needed to explore.
          </p>
        </>
      ) : (
        <>
          <div className="sk-product">
            <Examples kind={kind} images={images} />
            <div className="pp-stack">
              {badge(kind)}
              <h1>
                {title[kind]}
                <span>.</span>
              </h1>
              <p>{tip[kind]}</p>
              <div className="sk-specs">
                {formats[kind].map(([key, label, dims]) => (
                  <div key={key}>
                    <img src={images[key]} alt="" />
                    <strong>{label}</strong>
                    <span>{dims} PNG</span>
                  </div>
                ))}
              </div>
              <p>
                {kind === "portrait"
                  ? "Try one marked portrait per verified account. For 30 days you can unlock that exact set or use the design on an eligible box. The print master stays private."
                  : "Start with a photo or a portrait already in My work. The twelve single stickers have transparent backgrounds. Digital use only. No trial required or included."}
              </p>
              <p className="pp-muted">
                Local photo layouts usually take seconds. Full downloads stay available for 365 days. No
                credits move until you confirm in the studio.
              </p>
              {offer(kind) && !offer(kind)!.paused ? (
                <a
                  className="pp-btn primary"
                  href={"/create/?kind=" + kind + "&style=" + (kind === "portrait" ? "club" : "pop")}
                >
                  Design my {kind === "portrait" ? "portrait" : "stickers"} <ArrowRight size={17} />
                </a>
              ) : (
                offers && (
                  <div className="pp-strip pp-stack">
                    <strong>New sets are on hold.</strong>
                    <p>
                      This recipe is closed to new requests. Existing downloads keep their original dates.
                    </p>
                    <a href="/create/?library=1" className="pp-link">
                      Find my purchases
                    </a>
                    {offer(alternate) && !offer(alternate)!.paused ? (
                      <a href={"/skills/" + alternate + "/"} className="pp-link">
                        Explore {title[alternate]} ↗
                      </a>
                    ) : (
                      <a href="/boxes/" className="pp-link">
                        Browse photo boxes ↗
                      </a>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
          <div className="sk-notes">
            <div>
              <h3>Choose one clear face.</h3>
              <p>
                Use a still JPG, PNG or WebP up to 12 MiB. Look for daylight and both ears in frame. Aim for
                at least 480 pixels on the short side.
              </p>
            </div>
            <div>
              <h3>Keep it yours.</h3>
              <p>
                Choose a palette, adjust the text and check the crop. Your reference stays in the local demo
                unless you separately authorize an image provider.
              </p>
            </div>
            <div>
              <h3>Change a line.</h3>
              <p>
                Edit the words on an unlocked set for free. For a missing file or a wrong detail, open My work
                and ask for a fix. A new look needs a new quote.
              </p>
            </div>
          </div>
          <div className="sk-nav">
            <a className="pp-link" href={"/skills/" + alternate + "/"}>
              See {title[alternate]} ↗
            </a>
            <a href="/boxes/">
              <Box size={17} />
              Browse gift boxes
            </a>
          </div>
        </>
      )}
    </div>
  );
}
