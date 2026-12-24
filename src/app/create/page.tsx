import CreativeStudio from "@/components/system/CreativeStudio";
import { SystemShell } from "@/components/system/SystemShell";
import "./creative.css";

export const metadata = { title: "Star Studio · PixelPup", robots: { index: false, follow: false } };
export default function Create() {
  return (
    <SystemShell>
      <CreativeStudio />
    </SystemShell>
  );
}
