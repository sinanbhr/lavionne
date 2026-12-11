"use server";
import { adminAction, bool, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { UserError } from "@/lib/errors";

export const saveInvoiceSettings = adminAction("finance", async (fd, { staff }) => {
  const issueOn = str(fd, "issueOn");
  if (!["PAID", "SHIPPED"].includes(issueOn)) throw new UserError("Geçersiz seçim");
  await setSetting("invoice", { issueOn: issueOn as "PAID" | "SHIPPED" });
  await setSetting("tax", { approvedByAccountant: bool(fd, "approvedByAccountant") });
  await audit({ staffId: staff.id, action: "finance.settings", entity: "Setting", entityId: "invoice", after: { issueOn } });
  return "Fatura ayarları kaydedildi";
});
