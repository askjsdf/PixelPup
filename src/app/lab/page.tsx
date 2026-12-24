import { SystemShell } from "@/components/system/SystemShell";
import Lab from "@/components/lab/Lab";

export const metadata = {
  title: "Bandana Lab · PixelPup",
  robots: { index: false, follow: false },
};
export default function LabPage() {
  return <SystemShell><Lab /></SystemShell>;
}
