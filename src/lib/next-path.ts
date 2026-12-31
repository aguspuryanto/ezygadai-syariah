export const NEXT_COOKIE = "tujuan";

/** Hanya path internal portal yang diterima, supaya tidak bisa dipakai mengalihkan ke situs lain. */
export const safePath = (value: unknown): string | null =>
  typeof value === "string" && value.length <= 200 && /^\/(org|nasabah)(\/[A-Za-z0-9_-]+)*$/.test(value) ? value : null;

export const isPortal = (path: string) => /^\/nasabah(\/|$)/.test(path);

/** Seperti safePath, tetapi hanya untuk halaman nasabah. */
export const portalPath = (value: unknown): string | null => {
  const path = safePath(value);
  return path && isPortal(path) ? path : null;
};
