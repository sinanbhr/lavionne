"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ modules, newOrders }: { modules: { key: string; label: string; group: string }[]; newOrders: number }) {
  const path = usePathname();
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
              {m.label}{m.key === "siparisler" ? <span className="newCount">{newOrders || ""}</span> : null}
            </Link>
          </span>
        );
      })}
    </div>
  );
}
