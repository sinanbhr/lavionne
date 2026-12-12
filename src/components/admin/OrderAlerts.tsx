"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type Live = { id: string; number: string; totalKurus: number; paidAt: string; isTest: boolean; customer: string; items: number };
const money = (k: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 }).format(k / 100);
const SOUND_KEY = "lv_admin_ses";

/** Kısa, yumuşak iki tonlu çan sesi (dosya gerektirmez). Tarayıcılar sesi ilk kullanıcı etkileşiminden sonra çalar. */
function chime(ctx: AudioContext) {
  const now = ctx.currentTime;
  ([[880, 0], [1320, 0.16]] as const).forEach(([f, d]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, now + d); g.gain.exponentialRampToValueAtTime(0.25, now + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.6);
    o.connect(g).connect(ctx.destination); o.start(now + d); o.stop(now + d + 0.65);
  });
}

/**
 * Panel açıkken yeni (ödemesi onaylanmış) siparişleri bildirir: ses, ekran bildirimi, sekme başlığı, menü sayacı
 * ve izin verilirse masaüstü bildirimi. Sekme görünürken 15 sn, arka plandayken 45 sn'de bir kontrol eder.
 */
export function OrderAlerts({ since }: { since: string }) {
  const router = useRouter();
  const path = usePathname();
  const [alerts, setAlerts] = useState<Live[]>([]);
  const [sound, setSound] = useState(true);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const last = useRef(since);
  const unseen = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const baseTitle = useRef("");

  useEffect(() => {
    baseTitle.current = document.title.replace(/^\(\d+\)\s*/, "");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSound(localStorage.getItem(SOUND_KEY) !== "0");
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    const unlock = () => { try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* ses yok */ } };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    const focus = () => { unseen.current = 0; document.title = baseTitle.current; };
    window.addEventListener("focus", focus);
    return () => { window.removeEventListener("focus", focus); window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/admin/api/siparis-akisi?son=${encodeURIComponent(last.current)}`, { cache: "no-store" });
      if (!r.ok) return;
      const d = (await r.json()) as { newCount: number; orders: Live[] };
      window.dispatchEvent(new CustomEvent("lv:new-orders", { detail: d.newCount }));
      if (!d.orders.length) return;
      last.current = d.orders[d.orders.length - 1]!.paidAt;
      setAlerts((a) => [...d.orders.slice().reverse(), ...a].slice(0, 4));
      if (localStorage.getItem(SOUND_KEY) !== "0" && audio.current) { try { chime(audio.current); } catch { /* yok say */ } }
      if (!document.hasFocus()) { unseen.current += d.orders.length; document.title = `(${unseen.current}) ${baseTitle.current}`; }
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
        for (const o of d.orders) {
          const n = new Notification(`Yeni sipariş ${o.number}${o.isTest ? " (TEST)" : ""}`, { body: `${o.customer} · ${money(o.totalKurus)} · ${o.items} kalem`, tag: o.id, icon: "/media/brand/favicon.png" });
          n.onclick = () => { window.focus(); window.location.href = `/admin/siparisler/${o.id}`; };
        }
      }
      if (path.startsWith("/admin/siparisler") || path === "/admin") router.refresh();
    } catch { /* ağ hatası: sonraki turda tekrar denenir */ }
  }, [path, router]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => { t = setTimeout(async () => { await poll(); loop(); }, document.visibilityState === "visible" ? 15000 : 45000); };
    loop();
    const vis = () => { if (document.visibilityState === "visible") { clearTimeout(t); void poll().then(loop); } };
    document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", vis); };
  }, [poll]);

  const toggleSound = () => { const v = !sound; setSound(v); localStorage.setItem(SOUND_KEY, v ? "1" : "0"); if (v) { try { audio.current ??= new AudioContext(); void audio.current.resume().then(() => chime(audio.current!)); } catch { /* yok */ } } };
  const askPerm = async () => { if (typeof Notification === "undefined") return; setPerm(await Notification.requestPermission()); };

  return (
    <>
      {path.startsWith("/admin/siparisler") ? <div className="lv-alertbar" aria-label="Sipariş bildirim ayarları">
        <button type="button" className="mini" onClick={toggleSound} aria-pressed={sound}>{sound ? "🔔 Sesli bildirim açık" : "🔕 Sesli bildirim kapalı"}</button>
        {perm === "default" ? <button type="button" className="mini" onClick={askPerm}>Masaüstü bildirimlerini aç</button> : null}
        {perm === "denied" ? <small className="muted">Masaüstü bildirimleri tarayıcıda engelli</small> : null}
      </div> : null}
      <div className="lv-alerts" aria-live="assertive" role="status">
        {alerts.map((o) => (
          <div key={o.id} className="lv-alert">
            <button type="button" aria-label="Bildirimi kapat" onClick={() => setAlerts((a) => a.filter((x) => x.id !== o.id))}>×</button>
            <Link href={`/admin/siparisler/${o.id}`} style={{ color: "inherit", textDecoration: "none" }} onClick={() => setAlerts((a) => a.filter((x) => x.id !== o.id))}>
              <strong>Yeni sipariş · {o.number}{o.isTest ? " (TEST)" : ""}</strong>
              <small>{o.customer} · {money(o.totalKurus)} · {o.items} kalem — açmak için dokunun</small>
            </Link>
          </div>
        ))}
      </div>
    </>
  );
}
