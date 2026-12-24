import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./home.css";
import "./edition.css";
import "./guide.css";

const display = localFont({ src: "../../public/fonts/spacegrotesk.woff2", variable: "--font-display", weight: "500 700" });
const sans = localFont({ src: "../../public/fonts/plusjakartasans.woff2", variable: "--font-sans", weight: "400 800" });
const mono = localFont({ src: [
    { path: "../../public/fonts/dmmono.woff2", weight: "400" },
    { path: "../../public/fonts/dmmono-medium.woff2", weight: "500" },
  ], variable: "--font-mono", preload: false });
const poster = localFont({ src: "../../public/fonts/anton.woff2", variable: "--font-poster", weight: "400", adjustFontFallback: false });
const hand = localFont({ src: "../../public/fonts/caveat.woff2", variable: "--font-hand", weight: "700", adjustFontFallback: false });

export const metadata: Metadata = {
  title: "Custom gift boxes starring your dog · PixelPup",
  description: "Turn your dog’s photo into a custom gift box for their biggest fan. Compare three boxes and preview your photo on a tote, pillow and more.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={[display, sans, mono, poster, hand].map(f => f.variable).join(" ")}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
