import {Extras} from "@/components/system/Store"
import type { Metadata } from "next";
import Link from "next/link";
import { FAQ, HowItWorks, PageFooter } from "@/components/BoxStory";
import { Header } from "@/components/HeroSection";
import { Rays, StudioLink } from "@/components/Ink";

export const metadata: Metadata = {
  title: "How it works, photo tips and FAQ · PixelPup",
  description: "Find a great photo of your dog, learn how the gift box preview works and get answers to common questions.",
};

export default function HelpPage() {
  return (
    <div id="top" className="pup guide-help">
      <a className="skip" href="#content">Skip to content</a>
      <Header current="help"/>
      <main id="content">
        <section id="photos" className="pp-inner guide-photos" aria-labelledby="photo-title">
          <h1 className="headline" id="photo-title">Pick a photo.</h1>
          <figure className="guide-camera">
            <img src="/captain/photo.webp" alt="Captain looking right into the camera with both ears and his whole muzzle in frame."/>
            <Rays/>
            <figcaption>Both ears in!</figcaption>
          </figure>
          <div className="guide-tips">
            <p>Your favorite phone photo may be just right. Here’s what to look for.</p>
            <ol>
              <li><strong>Clear eyes.</strong> Zoom in. Can you see both eyes and the markings around them?</li>
              <li><strong>Soft light.</strong> A photo near a window often shows the colors in their coat best.</li>
              <li><strong>Room to crop.</strong> Pick one dog and leave a little space above the ears and below the chin.</li>
            </ol>
            <StudioLink>Preview my photo</StudioLink>
            <p className="subtle">JPG, PNG or WebP · Up to 12 MB</p>
          </div>
        </section>
        <HowItWorks/>
        <section className="pp-inner guide-preview guide-pair">
          <h2>Where does my photo go?</h2>
          <div>
            <p>{process.env.NEXT_PUBLIC_PP_SYSTEM==='yes'?'Box Studio keeps your photo in the browser until you choose to save it to a profile.':'Your photo stays in this browser.'} You can crop it, try color filters and see it on the gifts. Save a JPG before you close the tab.</p>
            <p>Curious about the illustrations? We made the sample portraits with AI. The studio uses your photo directly.</p>
            <Link className="text-link" href="/styles/">Explore the art styles ↗</Link>
          </div>
        </section>
        {process.env.NEXT_PUBLIC_PP_SYSTEM==="yes"&&<section className="pp-inner pp-filter">
        <a className="text-link" href="/skills/">Portraits &amp; stickers ↗</a>
        <a className="text-link" href="/orders/">Track a practice order ↗</a>
        <a className="text-link" href="/account/#support">Talk to the team ↗</a>
        </section>}
        <FAQ/>
      <Extras area="help"/>
      </main>
      <PageFooter/>
    </div>
  );
}
