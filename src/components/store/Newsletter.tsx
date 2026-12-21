"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { useStore } from "./StoreProvider";

export function NewsletterForm() {
  const { toast } = useStore();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // E-postadaki onay / ayrılma bağlantısından dönüşte sonucu göster
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("bulten");
    const text = r === "onaylandi" ? "Aboneliğiniz onaylandı. The Lavionne Letter’a hoş geldiniz." : r === "ayrildi" ? "Bülten aboneliğinizden ayrıldınız. Bir daha ticari e-posta almayacaksınız." : r === "gecersiz" ? "Bu onay bağlantısı geçersiz veya daha önce kullanılmış." : "";
    if (!text) return;
    const t = setTimeout(() => { setMsg(text); toast(text, r === "gecersiz" ? "warning" : "success"); }, 0);
    return () => clearTimeout(t);
  }, [toast]);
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
        <button type="submit" disabled={busy}>Bültene katıl ↗︎</button>
      </div>
      <label className="consent"><input name="consent" required type="checkbox" /> Bülten ve kampanya e-postaları almak istiyorum. <Link href="/sayfa/kvkk-aydinlatma-metni">Kişisel verilerle ilgili bilgilendirmeyi</Link> okudum.</label>
      <p id="newsletterMsg" role="status" style={{ fontSize: 12 }}>{msg}</p>
    </form>
  );
}
