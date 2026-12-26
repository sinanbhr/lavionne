"use server";
import { adminAction, bool, kurus, str } from "@/lib/admin-action";
import { UserError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { saveUpload } from "@/lib/storage";
import { getSetting, setSetting } from "@/lib/settings";
import { approveReturn, decideReturn, receiveReturn, rejectReturn, replyObjection } from "@/lib/services/returns";
import { markRefundDone, retryRefund } from "@/lib/services/refunds";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const approve = adminAction("orders", async (fd, { staff }) => {
  await approveReturn(str(fd, "id"), staff.id, str(fd, "note"));
  return "Talep onaylandı; müşteriye gönderim talimatı e-postayla iletildi";
});

export const reject = adminAction("orders", async (fd, { staff }) => {
  const reason = str(fd, "reason");
  if (!reason) throw new UserError("Ret gerekçesi zorunlu");
  await rejectReturn(str(fd, "id"), staff.id, reason);
  return "Talep reddedildi; müşteriye gerekçe iletildi";
});

export const receive = adminAction("orders", async (fd, { staff }) => {
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 8);
  const photos: string[] = [];
  for (const f of files) {
    if (!PHOTO_TYPES.includes(f.type)) throw new UserError("Fotoğraflar JPG, PNG veya WebP olmalı");
    photos.push((await saveUpload(f, { alt: "İade kontrol fotoğrafı" })).url);
  }
  await receiveReturn(str(fd, "id"), staff.id, { complete: bool(fd, "complete"), used: bool(fd, "used"), damaged: bool(fd, "damaged"), resellable: bool(fd, "resellable"), note: str(fd, "note").slice(0, 2000), photos });
  return "Ürün teslim alındı ve kontrol kaydedildi; şimdi karar verin";
});

export const decide = adminAction("orders", async (fd, { staff }) => {
  const decision = str(fd, "decision") as "FULL_REFUND" | "PARTIAL_REFUND" | "REJECT" | "EXCHANGE";
  if (!["FULL_REFUND", "PARTIAL_REFUND", "REJECT", "EXCHANGE"].includes(decision)) throw new UserError("Karar seçin");
  const r = await decideReturn(str(fd, "id"), staff.id, { decision, deductionKurus: kurus(fd, "deduction") ?? 0, note: str(fd, "note").slice(0, 2000), restock: bool(fd, "restock") });
  return decision === "REJECT" ? "Karar kaydedildi: iade kabul edilmedi" : decision === "EXCHANGE" ? "Değişim siparişi oluşturuldu" : `Karar kaydedildi; ${(r.refundKurus / 100).toFixed(2).replace(".", ",")} ₺ para iadesi başlatıldı`;
});

export const objectionReply = adminAction("orders", async (fd, { staff }) => {
  await replyObjection(str(fd, "id"), staff.id, str(fd, "text").slice(0, 2000));
  return "Yanıt müşteriye iletildi";
});

export const refundRetry = adminAction("finance", async (fd, { staff }) => {
  const id = str(fd, "refundId");
  if (!(await retryRefund(id))) throw new UserError("Yalnızca başarısız iadeler tekrar denenebilir");
  await audit({ staffId: staff.id, action: "refund.retry", entity: "Refund", entityId: id });
  return "İade tekrar kuyruğa alındı";
});

export const refundDone = adminAction("finance", async (fd, { staff }) => {
  const id = str(fd, "refundId");
  if (!bool(fd, "confirm")) throw new UserError("PayTR panelinde iadenin yapıldığını doğrulayıp kutuyu işaretleyin");
  if (!(await markRefundDone(id, staff.id))) throw new UserError("Bu iade zaten tamamlanmış veya işleniyor");
  await audit({ staffId: staff.id, action: "refund.manual_done", entity: "Refund", entityId: id });
  return "İade tamamlandı olarak işaretlendi; müşteriye bilgi verildi";
});

export const saveRules = adminAction("settings", async (fd, { staff }) => {
  const before = await getSetting("returns");
  const windowDays = Math.trunc(Number(str(fd, "windowDays")));
  if (!Number.isFinite(windowDays) || windowDays < 14 || windowDays > 365) throw new UserError("Cayma süresi 14 ile 365 gün arasında olmalı (yasal en az 14 gün)");
  const next = {
    enabled: bool(fd, "enabled"), windowDays, exchangeEnabled: bool(fd, "exchangeEnabled"), photoRequiredForDamage: bool(fd, "photoRequiredForDamage"),
    carrierName: str(fd, "carrierName").slice(0, 60), returnCode: str(fd, "returnCode").slice(0, 60), returnAddress: str(fd, "returnAddress").slice(0, 400),
    instructions: str(fd, "instructions").slice(0, 1000), usedNotice: str(fd, "usedNotice").slice(0, 400) || before.usedNotice,
  };
  await setSetting("returns", next);
  await audit({ staffId: staff.id, action: "settings.returns", entity: "Setting", entityId: "returns", before, after: next });
  return "İade kuralları kaydedildi";
});
