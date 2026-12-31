"use client";
import { useEffect } from "react";
export default function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(console.error);
    } else {
      // Nama chunk mode dev tidak unik, jadi cache membuat kode lama terus tampil.
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(console.error);
    }
  }, []);
  return null;
}
