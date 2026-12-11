"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import { useStore } from "./StoreProvider";

export function NewsletterForm() {
  const { toast } = useStore();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    try {
      const r = await api<{ message: string }>("/api/newsletter", { body: { email: f.get("email"), consent: f.get("consent") === "on" } });
      setMsg(r.message); toast(r.message, "success"); form.reset();
    } catch (err) { setMsg((err as Error).message); toast((err as Error).message, "warning"); } finally { setBusy(false); }
  }
  return (
    <form id="newsletter" onSubmit={submit}>
      <div className="emailrow">
        <input aria-label="E-posta adresiniz" name="email" placeholder="E-posta adresiniz" required type="email" autoComplete="email" />
        <button type="submit" disabled={busy}>Bültene katıl ↗</button>
      </div>
      <label className="consent"><input name="consent" required type="checkbox" /> Bülten ve kampanya e-postaları almak istiyorum. <Link href="/sayfa/kvkk-aydinlatma-metni">Kişisel verilerle ilgili bilgilendirmeyi</Link> okudum.</label>
      <p id="newsletterMsg" role="status" style={{ fontSize: 12 }}>{msg}</p>
    </form>
  );
}
