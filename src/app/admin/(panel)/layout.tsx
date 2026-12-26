import Link from "next/link";
import { requireStaffPage } from "@/lib/admin-auth";
import { ADMIN_MODULES, can } from "@/lib/rbac";
import { getSetting } from "@/lib/settings";
import { db } from "@/lib/db";
import { staffLogout } from "../actions-auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { MobileNav } from "@/components/admin/MobileNav";
import { appEnv } from "@/lib/env";
import { OrderAlerts } from "@/components/admin/OrderAlerts";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaffPage();
  const [brand, newOrders, lastPaid] = await Promise.all([getSetting("brand"), db.order.count({ where: { status: "PAID", isTest: false } }), db.order.findFirst({ where: { paidAt: { not: null }, isTest: false }, orderBy: { paidAt: "desc" }, select: { paidAt: true } })]);
  const canOrders = can(ctx.staff.role, ctx.staff.permissions, "orders");
  const modules = ADMIN_MODULES.filter((m) => can(ctx.staff.role, ctx.staff.permissions, m.perm)).map((m) => ({ key: m.key, label: m.label, group: m.group }));
  return (
    <div className="admin show real">
      <aside className="sidebar">
        <div className="wordmark" aria-label={brand.logoAlt}><img className="v7-brand-img" src={brand.logoAdmin} alt={brand.logoAlt} /></div>
        <AdminNav modules={modules} newOrders={newOrders} />
        <Link className="sidebar-link" href="/">← Mağazaya dön</Link>
        <form action={staffLogout}><button type="submit">Çıkış yap ({ctx.staff.name})</button></form>
      </aside>
      <MobileNav modules={modules} newOrders={newOrders} logo={brand.logoAdmin} logoAlt={brand.logoAlt} footer={<><Link href="/">← Mağazaya dön</Link><form action={staffLogout}><button type="submit">Çıkış yap ({ctx.staff.name})</button></form></>} />
      <main className="adminmain">
        {appEnv() !== "production" ? <p className="demoNote" style={{ marginTop: 0 }}><strong>{appEnv().toUpperCase()}</strong> ortamı · Ödeme, fatura ve mesaj sağlayıcıları test/sandbox modunda olabilir.</p> : null}
        {canOrders ? <OrderAlerts since={(lastPaid?.paidAt ?? new Date(0)).toISOString()} /> : null}
        {children}
      </main>
    </div>
  );
}
