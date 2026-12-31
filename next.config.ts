import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Kunci root ke folder proyek ini; tanpa ini Next.js memilih folder induk yang punya lockfile lain.
  outputFileTracingRoot: __dirname,
  // Mode demo memakai folder terpisah agar tidak bentrok dengan `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
