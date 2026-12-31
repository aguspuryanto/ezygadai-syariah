import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// Manifest tersendiri: aplikasi nasabah langsung membuka /nasabah.
export const metadata: Metadata = {
  title: "EzyGadai Syariah – Nasabah",
  description: "Pantau pinjaman, tagihan, dan jatuh tempo gadai syariah Anda.",
  manifest: "/nasabah.webmanifest",
  icons: { icon: "/icons/nasabah-192.png", apple: "/icons/nasabah-192.png" },
};
export const viewport: Viewport = { themeColor: "#0b6545" };

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return children;
}
