"use client";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import type { FormState } from "@/lib/form";

type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  children?: ReactNode;
  className?: string;
  buttonClass?: string;
  confirm?: string;
  /** Kosongkan isian setelah berhasil. */
  reset?: boolean;
};

export default function ActionForm({ action, submit, children, className = "space-y-4", buttonClass = "btn-primary", confirm, reset }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (reset && state.success) ref.current?.reset(); }, [reset, state]);
  return (
    <form ref={ref} action={formAction} className={className}
      onSubmit={(e) => {
        // Dikirim manual agar React tidak mengosongkan isian ketika server menolak.
        e.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}>
      {children}
      <button className={buttonClass} disabled={pending}>{pending ? "Memproses…" : submit}</button>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.success && <p role="status" className="text-sm text-brand-700">{state.success}</p>}
    </form>
  );
}
