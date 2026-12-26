import Link from "next/link";
import type { ReactNode } from "react";

export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel vpanel">
      <div className="phead"><h3>{title}</h3>{actions ? <div className="btnrow">{actions}</div> : null}</div>
      {children}
    </section>
  );
}

/** Masaüstünde tablo; telefonda her satır, sütun adları etiket olacak şekilde karta dönüşür (app.css → "telefon düzeni"). */
export function Table({ head, rows, empty = "Henüz kayıt yok.", compact }: { head: string[]; rows: ReactNode[][]; empty?: string; /** Telefonda etiketsiz, tek-iki satırlık kart */ compact?: boolean }) {
  if (!rows.length) return <div className="empty">{empty}</div>;
  return (
    <div className="tablewrap">
      <table className={`vtable lv-cards${compact ? " lv-compact" : ""}`}>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={head[j] && !/^İşlem(ler)?$/.test(head[j]) ? head[j] : undefined}>{c === null || c === undefined || c === "" || c === false ? null : <div className="lv-v">{c}</div>}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Pill({ children, tone }: { children: ReactNode; tone?: "ok" | "bad" }) {
  return <span className={`pill${tone ? ` ${tone}` : ""}`}>{children}</span>;
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong></div>;
}

export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return <div className={`admin-flash ${err ? "err" : "ok"}`} role={err ? "alert" : "status"}>{err ?? ok}</div>;
}

export function Pager({ base, page, pages, params }: { base: string; page: number; pages: number; params?: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const u = new URLSearchParams(Object.entries(params ?? {}).filter(([, v]) => v) as [string, string][]);
    u.set("sayfa", String(p));
    return `${base}?${u}`;
  };
  return (
    <div className="btnrow" style={{ marginTop: 14 }}>
      {page > 1 ? <Link className="mini" href={href(page - 1)}>‹ Önceki</Link> : null}
      <span className="small muted">Sayfa {page} / {pages}</span>
      {page < pages ? <Link className="mini" href={href(page + 1)}>Sonraki ›</Link> : null}
    </div>
  );
}

export type SP = Promise<Record<string, string | undefined>>;
