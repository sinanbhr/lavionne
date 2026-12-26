"use server";
import { adminAction, bool, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { UserError } from "@/lib/errors";

export const saveInvoiceSettings = adminAction("finance", async (fd, { staff }) => {
  const issueOn = str(fd, "issueOn");
  if (!["PAID", "SHIPPED"].includes(issueOn)) throw new UserError("Geçersiz seçim");
  const provider = str(fd, "provider") || "manual";
  if (!["manual", "mock"].includes(provider) || (provider === "mock" && process.env.APP_ENV === "production")) throw new UserError("Geçersiz fatura modu");
  await setSetting("invoice", { issueOn: issueOn as "PAID" | "SHIPPED", provider });
  await setSetting("tax", { approvedByAccountant: bool(fd, "approvedByAccountant") });
  await audit({ staffId: staff.id, action: "finance.settings", entity: "Setting", entityId: "invoice", after: { issueOn, provider } });
  return "Fatura ayarları kaydedildi";
});
