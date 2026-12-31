import ActionForm from "@/components/action-form";
import { login, signup } from "@/app/auth/actions";

export function LoginForm({ next, failed }: { next: string | null; failed: boolean }) {
  return (
    <>
      {failed && (
        <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          Tautan tidak dapat diproses otomatis. Coba masuk; bila email belum aktif, buka tautan di browser tempat Anda mendaftar.
        </p>
      )}
      <ActionForm action={login} submit="Masuk">
        {next && <input type="hidden" name="tujuan" value={next} />}
        <label className="label">Email<input className="input" name="email" type="email" autoComplete="email" required /></label>
        <label className="label">Kata sandi<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
    </>
  );
}

export function SignupForm({ next }: { next: string | null }) {
  return (
    <ActionForm action={signup} submit="Daftar">
      {next && <input type="hidden" name="tujuan" value={next} />}
      <label className="label">Nama lengkap<input className="input" name="full_name" autoComplete="name" maxLength={120} required /></label>
      <label className="label">Email<input className="input" name="email" type="email" autoComplete="email" required /></label>
      <label className="label">Kata sandi (minimal 8 karakter)<input className="input" name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
    </ActionForm>
  );
}
