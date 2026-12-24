import {Extras} from "@/components/system/Store"
import type { Metadata } from "next";
import Link from "next/link";
import { CaptainStory, PageFooter } from "@/components/BoxStory";
import { Header } from "@/components/HeroSection";
import { Heart, Swoop } from "@/components/Ink";
import { looks } from "@/lib/looks";

export const metadata: Metadata = {
  title: "How Captain inspired PixelPup · Our story",
  description: "A Border Collie, a head tilt and a phone full of photos. Meet Captain, the dog behind our custom gift boxes.",
};

export default function StoryPage() {
  return (
    <div id="top" className="pup guide-story">
      <a className="skip" href="#content">Skip to content</a>
      <Header current="story"/>
      <main id="content">
        <section className="pp-inner guide-origin">
          <div>
            <h1 className="headline">It started <br/>with a tilt.</h1>
            <p>Black-and-white patches say “Border Collie.” But tilt that head just a little to one side and there he is. <em>Our</em> Captain.</p>
          </div>
          <figure>
            <img src="/captain/portrait.webp" alt="An ink portrait of Captain with his head tipped to one side."/>
            <Heart/>
            <figcaption>That’s the one. <Swoop/></figcaption>
          </figure>
        </section>
        <CaptainStory/>
        <section className="pp-inner guide-pack">
          <div className="guide-pair">
            <h2 className="headline">What’s your<br/>dog’s thing?</h2>
            <div>
              <p>For Onyx, it’s those ears. For Dot, a whole constellation of spots. What’s the one thing you’d recognize about your dog from across the park?</p>
              <Link href="/gallery/" className="text-link">Explore the gallery ↗</Link>
            </div>
          </div>
          <ul>
            {looks.map(dog => (
              <li key={dog.id}>
                <Link href={"/gallery/" + dog.id + "/"} prefetch={false}>
                  <img loading="lazy" src={dog.poster} alt={dog.alt}/>
                  <span>{dog.name} ↗</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="subtle">We imagined these four dogs and their stories with AI.</p>
        </section>
      <Extras area="story"/>
      </main>
      <PageFooter/>
    </div>
  );
}
