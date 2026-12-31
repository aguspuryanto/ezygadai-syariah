"use client";
export default function PrintButton() {
  return <button type="button" className="btn-primary print:hidden" onClick={() => window.print()}>Cetak</button>;
}
