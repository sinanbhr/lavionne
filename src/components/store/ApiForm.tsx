"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "./api";
import { useStore } from "./StoreProvider";

/** Formu JSON olarak API'ye gönderir; checkbox'lar boolean, sayı alanları number olur. */
export function ApiForm({ action, children, success, redirect, className = "vform", method = "POST", onDone, extra }: {
  action: string; children: ReactNode; success?: string; redirect?: string; className?: string; method?: string;
  onDone?: (data: unknown) => void; extra?: Record<string, unknown>;
}) {
  const router = useRouter();
  const { toast, refreshCart } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body: Record<string, unknown> = { ...(extra ?? {}) };
    for (const el of Array.from(form.elements) as HTMLInputElement[]) {
      if (!el.name) continue;
      if (el.type === "checkbox") body[el.name] = el.checked;
      else if (el.type === "radio") { if (el.checked) body[el.name] = el.value; }
      else if (el.type === "number") body[el.name] = el.value === "" ? null : Number(el.value);
      else body[el.name] = el.value;
    }
    setBusy(true); setError(null);
    try {
      const data = await api<{ message?: string; redirect?: string }>(action, { method, body });
      if (success || data.message) toast(data.message ?? success!, "success");
      onDone?.(data);
      await refreshCart();
      if (data.redirect ?? redirect) router.push((data.redirect ?? redirect)!);
      else router.refresh();
    } catch (err) {
      setError((err as Error).message); toast((err as Error).message, "warning");
    } finally { setBusy(false); }
  }
  return (
    <form className={className} onSubmit={submit} aria-busy={busy} noValidate={false}>
      {children}
      {error ? <p className="lv-error" role="alert">{error}</p> : null}
    </form>
  );
}

export function ApiButton({ action, body, label, confirm, className = "mini", success }: { action: string; body?: unknown; label: string; confirm?: string; className?: string; success?: string }) {
  const router = useRouter();
  const { toast } = useStore();
  const [ask, setAsk] = useState(false);
  async function run() {
    try {
      const r = await api<{ message?: string; redirect?: string }>(action, { body: body ?? {} });
      toast(r.message ?? success ?? "İşlem tamamlandı", "success");
      if (r.redirect) { if (/^https?:/.test(r.redirect)) window.location.assign(r.redirect); else router.push(r.redirect); }
      else router.refresh();
    } catch (e) { toast((e as Error).message, "warning"); } finally { setAsk(false); }
  }
  if (confirm && ask) return (
    <span role="alertdialog" aria-label={confirm} style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <span className="small">{confirm}</span>
      <button className="mini primary" onClick={run}>Onayla</button>
      <button className="mini" onClick={() => setAsk(false)}>Vazgeç</button>
    </span>
  );
  return <button className={className} onClick={() => (confirm ? setAsk(true) : run())}>{label}</button>;
}
