import type { Metadata } from "next";
import { StudioWorkspace } from "@/components/StudioWorkspace";

export const metadata: Metadata = {
  title: "Design a dog gift box | PixelPup Box Studio",
  description: "See your dog’s photo on each gift, add their name and write a note. Save a portrait or a summary of the whole box. Orders aren’t open yet.",
};

export default function StudioPage() {
  return <StudioWorkspace />;
}
