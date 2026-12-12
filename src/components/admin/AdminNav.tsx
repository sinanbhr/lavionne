"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function AdminNav({ modules, newOrders }: { modules: { key: string; label: string; group: string }[]; newOrders: number }) {
  const path = usePathname();
  const [count, setCount] = useState(newOrders);
  useEffect(() => {
    const on = (e: Event) => setCount(Number((e as CustomEvent<number>).detail) || 0);
    window.addEventListener("lv:new-orders", on);
    return () => window.removeEventListener("lv:new-orders", on);
  }, []);
  // Sunucudan gelen değer değişirse (sayfa yenilendiğinde) onu esas al
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setCount(newOrders), [newOrders]);
  return (
    <div id="adminNav">
      {modules.map((m, i) => {
        const href = m.key === "genel-bakis" ? "/admin" : `/admin/${m.key}`;
        const active = m.key === "genel-bakis" ? path === "/admin" : path.startsWith(href);
        const group = i === 0 || modules[i - 1]!.group !== m.group ? <div className="navgroup">{m.group}</div> : null;
        return (
          <span key={m.key} style={{ display: "contents" }}>
            {group}
            <Link href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
              {m.label}{m.key === "siparisler" ? <span className="newCount">{count || ""}</span> : null}
            </Link>
          </span>
        );
      })}
    </div>
  );
}
