import type { ReactNode } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import "./skills.css";
export default function Layout({ children }: { children: ReactNode }) {
  return <SystemShell>{children}</SystemShell>;
}
