import type { Metadata } from "next";
import "./globals.css";
import PwaRegister from "./pwa-register";

export const metadata: Metadata = {
  title: "EzyGadai Syariah",
  description: "Platform manajemen pergadaian syariah",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "EzyGadai" },
};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="id"><body><PwaRegister />{children}</body></html>;
}
