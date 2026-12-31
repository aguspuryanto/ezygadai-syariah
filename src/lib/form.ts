export type FormState = { error?: string; success?: string };

export const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

// Kode yang sengaja dilempar fungsi RPC kita dengan pesan berbahasa Indonesia.
const OWN_CODES = new Set(["22023", "23505", "23514", "42501", "P0002"]);

export function rpcError(error: { code?: string; message: string }): string {
  if (error.code && OWN_CODES.has(error.code)) return error.message;
  console.error("RPC gagal:", error.code, error.message);
  return "Terjadi kesalahan. Silakan coba lagi.";
}
