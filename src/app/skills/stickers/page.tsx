import { sampleSet } from "../samples";
import CreativeOffers from "@/components/system/CreativeOffers";
export const metadata = { title: "Six tiny replies · PixelPup" };
export default async function Collection() {
  return <CreativeOffers kind="stickers" images={await sampleSet("stickers")} />;
}
