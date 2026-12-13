"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useStore } from "./StoreProvider";

export type ExchangeOption = { id: string; label: string; priceKurus: number; same: boolean };
type Item = { id: string; name: string; variant: string; image: string | null; unitKurus: number; max: number; returnable: boolean; options: ExchangeOption[] };
const tl = (k: number) => (k / 100).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });

export function ReturnForm({ number, items, reasons, usages, exchangeEnabled, withinWindow, photoRequired }: {
  number: string; items: Item[]; reasons: { key: string; label: string; defect: boolean }[]; usages: { key: string; label: string }[];
  exchangeEnabled: boolean; withinWindow: boolean; photoRequired: boolean;
}) {
  const router = useRouter();
  const { toast } = useStore();
  const [type, setType] = useState<"RETURN" | "EXCHANGE">("RETURN");
  const [reason, setReason] = useState("");
  const [usage, setUsage] = useState("UNUSED");
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.id, items.length === 1 ? 1 : 0])));
  const [ex, setEx] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = reasons.find((x) => x.key === reason);
  const defect = !!r?.defect;
  const blockedByWindow = !!r && !defect && !withinWindow;
  const selected = items.filter((i) => (qty[i.id] ?? 0) > 0);
  const nonReturnable = selected.filter((i) => !i.returnable && !defect);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null);
    const fd = new FormData();
    fd.set("data", JSON.stringify({ number, type, reason, usage, note: note || undefined, lines: items.map((i) => ({ orderItemId: i.id, qty: qty[i.id] ?? 0, exchangeVariantId: type === "EXCHANGE" ? ex[i.id] ?? null : null })) }));
    files.forEach((f) => fd.append("photos", f));
    setBusy(true);
    try {
      const res = await fetch("/api/account/returns", { method: "POST", body: fd, credentials: "same-origin" });
      const data = (await res.json().catch(() => ({}))) as { message?: string; redirect?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Talep gönderilemedi");
      toast(data.message ?? "Talebiniz alındı", "success");
      router.push(data.redirect ?? "/hesabim/siparisler");
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <form className="vform lv-ret-form" onSubmit={submit} aria-busy={busy}>
      {exchangeEnabled ? (
        <fieldset className="lv-ret-type"><legend>Ne yapmak istiyorsunuz?</legend>
          <label className={type === "RETURN" ? "on" : ""}><input type="radio" name="type" checked={type === "RETURN"} onChange={() => setType("RETURN")} /> <span><b>İade</b><small>Ürünü gönderin, ödemeniz kartınıza iade edilsin.</small></span></label>
          <label className={type === "EXCHANGE" ? "on" : ""}><input type="radio" name="type" checked={type === "EXCHANGE"} onChange={() => setType("EXCHANGE")} /> <span><b>Değişim</b><small>Başka bir seçenek ya da ürünle değiştirin.</small></span></label>
        </fieldset>
      ) : null}

      <fieldset><legend>Ürünler ve adet</legend>
        {items.map((i) => (
          <div className="lv-ret-item" key={i.id}>
            {i.image ? <img src={i.image} alt="" /> : <span className="lv-ret-noimg" />}
            <div className="lv-ret-info"><b>{i.name}</b><small>{i.variant !== "Standart" ? `${i.variant} · ` : ""}{tl(i.unitKurus)}{!i.returnable ? " · Kişiye özel" : ""}</small>
              {type === "EXCHANGE" && (qty[i.id] ?? 0) > 0 ? (
                <label className="lv-ret-ex">Yerine istediğiniz ürün
                  <select value={ex[i.id] ?? ""} onChange={(e) => setEx({ ...ex, [i.id]: e.target.value })} required>
                    <option value="">Seçin…</option>
                    {i.options.map((o) => <option key={o.id} value={o.id}>{o.label} · {tl(o.priceKurus)}{o.priceKurus < i.unitKurus ? ` (fark ${tl(i.unitKurus - o.priceKurus)} iade)` : ""}</option>)}
                  </select>
                  {!i.options.length ? <small>Şu an stokta uygun değişim seçeneği yok; iade talebi oluşturabilirsiniz.</small> : null}
                </label>
              ) : null}
            </div>
            <div className="lv-ret-qty" aria-label={`${i.name} adedi`}>
              <button type="button" onClick={() => setQty({ ...qty, [i.id]: Math.max(0, (qty[i.id] ?? 0) - 1) })} aria-label="Azalt">−</button>
              <span>{qty[i.id] ?? 0}</span>
              <button type="button" onClick={() => setQty({ ...qty, [i.id]: Math.min(i.max, (qty[i.id] ?? 0) + 1) })} aria-label="Artır">+</button>
            </div>
          </div>
        ))}
      </fieldset>

      <label>Sebep
        <select value={reason} onChange={(e) => setReason(e.target.value)} required>
          <option value="">Seçin…</option>
          {reasons.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
        </select>
      </label>
      {blockedByWindow ? <p className="lv-error" role="alert">Koşulsuz iade süresi doldu. Ürün kusurlu veya hasarlıysa sebep olarak bunu seçin.</p> : null}
      {nonReturnable.length ? <p className="lv-error" role="alert">{nonReturnable.map((i) => i.name).join(", ")} kişiye özel üretildiği için yalnızca kusur veya hasar durumunda iade edilebilir.</p> : null}

      <fieldset><legend>Ürün kullanıldı mı?</legend>
        {usages.map((u) => <label className="check" key={u.key}><input type="radio" name="usage" checked={usage === u.key} onChange={() => setUsage(u.key)} /> {u.label}</label>)}
        {usage === "USED" && !defect ? <p className="lv-warn">Kullanılmış veya yakılmış ürünler genellikle iade alınamaz. Talebinizi yine de gönderebilirsiniz; ürün kontrolünden sonra karar verilir.</p> : null}
      </fieldset>

      <label>Fotoğraf {defect && photoRequired ? "(zorunlu)" : "(isteğe bağlı)"}
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 6))} />
      </label>
      {previews.length ? <div className="lv-ret-thumbs">{previews.map((u, k) => <img key={k} src={u} alt={`Fotoğraf ${k + 1}`} />)}</div> : null}

      <label>Açıklama (isteğe bağlı)<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Yaşadığınız sorunu kısaca anlatın" /></label>

      {error ? <p className="lv-error" role="alert">{error}</p> : null}
      <button className="btn" disabled={busy || !selected.length || !reason || blockedByWindow || nonReturnable.length > 0}>{busy ? "Gönderiliyor…" : type === "EXCHANGE" ? "Değişim talebi gönder" : "İade talebi gönder"}</button>
    </form>
  );
}
