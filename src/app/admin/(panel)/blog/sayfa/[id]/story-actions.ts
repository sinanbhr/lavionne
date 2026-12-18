"use server";
import { adminAction, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";
import { STORY_DEFAULTS, STORY_ICONS, type StoryIcon } from "@/lib/story";

async function upload(fd: FormData, k: string, alt: string): Promise<string | null> {
  const f = fd.get(k);
  return f instanceof File && f.size > 0 ? (await saveUpload(f, { alt })).url : null;
}

/** Hikâyemiz sayfasının görselleri, değerler satırı, alıntı ve kapanış bandı. */
export const saveStory = adminAction("content", async (fd, { staff }) => {
  const cur = await getSetting("story");
  const ctaHref = str(fd, "ctaHref") || "/urunler";
  if (!ctaHref.startsWith("/") || ctaHref.startsWith("//")) throw new UserError("Buton bağlantısı site içi bir yol olmalı (ör. /urunler)");
  const images = [...cur.images];
  for (let i = 0; i < 5; i++) { const u = await upload(fd, `img${i}`, "Hikâyemiz"); if (u) images[i] = u; }
  const values = [0, 1, 2].map((i) => ({
    icon: (Object.keys(STORY_ICONS).includes(str(fd, `vIcon${i}`)) ? str(fd, `vIcon${i}`) : "yildiz") as StoryIcon,
    title: str(fd, `vTitle${i}`).slice(0, 60), text: str(fd, `vText${i}`).slice(0, 220),
  })).filter((v) => v.title);
  const data = {
    heroImage: (await upload(fd, "heroImage", "Hikâyemiz açılış")) ?? cur.heroImage,
    heroLead: str(fd, "heroLead").slice(0, 200),
    images, values,
    eyebrows: [0, 1, 2].map((i) => str(fd, `eb${i}`).slice(0, 30)),
    quote: str(fd, "quote").slice(0, 200),
    ctaEyebrow: str(fd, "ctaEyebrow").slice(0, 40), ctaText: str(fd, "ctaText").slice(0, 200), ctaLabel: str(fd, "ctaLabel").slice(0, 40) || "Koleksiyonu keşfet", ctaHref,
    ctaImage: (await upload(fd, "ctaImage", "Hikâyemiz kapanış")) ?? cur.ctaImage,
  };
  await setSetting("story", data);
  await audit({ staffId: staff.id, action: "story.update", entity: "Setting", entityId: "story", before: cur, after: data });
  return "Hikâyemiz düzeni kaydedildi";
});

export const resetStoryImages = adminAction("content", async (_fd, { staff }) => {
  await setSetting("story", { heroImage: STORY_DEFAULTS.heroImage, images: STORY_DEFAULTS.images, ctaImage: STORY_DEFAULTS.ctaImage });
  await audit({ staffId: staff.id, action: "story.images.reset", entity: "Setting", entityId: "story" });
  return "Görseller varsayılana döndü";
});
