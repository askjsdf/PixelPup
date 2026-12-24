import { sampleSet } from "../samples";
import CreativeOffers from "@/components/system/CreativeOffers";
export const metadata = { title: "Signature portrait set · PixelPup" };
export default async function Collection() {
  return <CreativeOffers kind="portrait" images={await sampleSet("portrait")} />;
}
