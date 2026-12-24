import { Cover } from "@/components/Gallery";
import { BoxCollection, FAQ, PageFooter } from "@/components/BoxStory";
import "./home.css";
import "./edition.css";
import "./guide.css";

export default function HomePage() {
  return (
    <div id="top" className="pup">
      <a className="skip" href="#editions">Skip to the gallery</a>
      <main>
        <Cover />
        <BoxCollection />
        <FAQ />
      </main>
      <PageFooter />
    </div>
  );
}
