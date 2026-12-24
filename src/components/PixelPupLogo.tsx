import { PIXELPUP_VI as vi } from "@/lib/brandData";

interface PixelPupLogoProps {
  theme?: "light" | "dark";
  variant?: "stacked" | "inline";
  className?: string;
  height?: number;
}

export function PixelCrossMark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" className={className} aria-hidden="true">
      <path fill={vi.coral} d="M0 0h10v10H0zm20 20h10v10H20z" />
      <path fill={vi.teal} d="M20 0h10v10H20zM10 10h10v10H10zM0 20h10v10H0z" />
    </svg>
  );
}

export function PixelPupLogo({ theme = "light", variant = "stacked", className = "", height = 36 }: PixelPupLogoProps) {
  const inline = variant === "inline";
  const ink = theme === "dark" ? "#fff" : vi.slate;
  return (
    <svg viewBox={inline ? "0 0 247 54" : "0 0 174 80"} height={height}
      className={className} role="img" aria-label="pixelpup" fill={ink} fillRule="evenodd">
      <path d="M0 13h36v31H10v10H0zm10 9v13h16V22zM43 0h10v10H43zM43 13h10v31H43z" />
      <g transform="translate(60 13)"><PixelCrossMark size={31} /></g>
      <path d="M98 13h35v19h-25v4h25v8H98zm10 8v4h15v-4zM140 13h10v21h24v10h-34z" />
      <g transform={inline ? "translate(180 20)" : "translate(0 56)"}>
        <rect width="67" height="24" />
        <path fill={theme === "dark" ? vi.slate : "#fff"}
          d="M7 4h15v13H11v4H7zm4 4v5h7V8zM26 4h4v9h7V4h4v13H26zM45 4h15v13H49v4h-4zm4 4v5h7V8z" />
      </g>
    </svg>
  );
}
