import Link from "next/link";
import { Flash } from "./ui";

export function AdminHeader({ title, sp, desc }: { title: string; sp?: Record<string, string | undefined>; desc?: string }) {
  return (
    <>
      <div className="adminbar">
        <div className="eyebrow">Yönetim stüdyosu / <span>{title}</span></div>
        <Link className="textlink" href="/" target="_blank">Mağazayı aç ↗︎</Link>
      </div>
      <h2>{title}</h2>
      {desc ? <p className="muted" style={{ marginTop: 10 }}>{desc}</p> : null}
      <Flash ok={sp?.ok} err={sp?.hata} />
    </>
  );
}
