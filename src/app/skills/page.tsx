import { sampleSet } from "./samples";
import CreativeOffers from "@/components/system/CreativeOffers";
export const metadata = { title: "Digital collections · PixelPup" };
export default async function Skills() {
  const [portrait, stickers] = await Promise.all([sampleSet("portrait", true), sampleSet("stickers", true)]);
  return <CreativeOffers images={{ ...portrait, ...stickers }} />;
}
