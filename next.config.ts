import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["pg","sharp","@aws-sdk/client-s3"],
  ...(process.env.PP_BUILD==="system" ? {distDir:".next-system"} : {}),
  // Keep a running standalone Next preview intact when building the paired API.
  ...(process.env.PIXELPUP_COMPANION === "1" ? { distDir: ".next-companion" } : {}),
  trailingSlash: true,
  ...(process.env.PIXELPUP_EXPORT === "1" ? {output: "export" as const} : {}),
  env: {
    NEXT_PUBLIC_PP_SYSTEM: process.env.PP_BUILD==="system"?"yes":"no",
    NEXT_PUBLIC_CAPTAIN_VERSION: "1.1",
    NEXT_PUBLIC_CAPTAIN_MODE: process.env.PIXELPUP_EXPORT !== "1" ? "server" :
      process.env.PIXELPUP_LOCAL_PREVIEW === "1" ? "loopback" : "offline",
  },
  transpilePackages: ["three", "@react-three/fiber", "@react-three/drei", "maath"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
