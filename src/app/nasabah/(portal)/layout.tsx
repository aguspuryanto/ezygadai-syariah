import type { ReactNode } from "react";
import PortalNav from "@/components/portal-nav";
import { requireProfiles } from "@/lib/customer";

export default async function PortalLayout({ children }: { children: ReactNode }) {
  await requireProfiles();
  return <div className="mx-auto min-h-screen max-w-xl bg-[#f6f8f7] pb-24 shadow-sm">{children}<PortalNav /></div>;
}
