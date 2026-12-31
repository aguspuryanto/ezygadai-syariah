import type { ReactNode } from "react";
import PrintButton from "@/components/print-button";

export default function Receipt({ org, title, rows, left, right, children }: {
  org: string; title: string; rows: [string, string][]; left: [string, string]; right: [string, string]; children?: ReactNode;
}) {
  return (
    <>
      <PrintButton />
      <article className="mt-5 max-w-2xl bg-white p-8 text-sm print:mt-0 print:p-0">
        <h1 className="text-lg font-bold">{org}</h1>
        <h2 className="mb-5 font-bold">{title}</h2>
        <dl>{rows.map(([k, v]) => <div key={k} className="flex border-b border-slate-200 py-2"><dt className="w-40 shrink-0 text-slate-500">{k}</dt><dd>{v}</dd></div>)}</dl>
        {children}
        <div className="mt-10 grid grid-cols-2 text-center">
          {[left, right].map(([role, name]) => <div key={role}>{role}<div className="mt-16">{name}</div></div>)}
        </div>
      </article>
    </>
  );
}
