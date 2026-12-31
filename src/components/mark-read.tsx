"use client";
import { useEffect } from "react";
import { markRead } from "@/app/nasabah/actions";

/** Ditandai setelah halaman benar-benar dibuka, bukan saat dirender atau di-prefetch. */
export default function MarkRead({ customerId }: { customerId: string }) {
  useEffect(() => { markRead(customerId).catch(console.error); }, [customerId]);
  return null;
}
