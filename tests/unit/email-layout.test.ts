import { describe, expect, it } from "vitest";
import { bodyParagraphs } from "@/lib/services/email-layout";

describe("e-posta gövdesi sadeleştirme", () => {
  it("selamlama, slogan, bağlantı ve kod ayrı gösterildiği için metinden çıkar", () => {
    const body = "Merhaba Ayşe,\n\nSiparişiniz alındı. Ödenecek tutar: 1.190 ₺.\n\nSiparişinizi takip edin: https://x.test/h\n\nKodunuz: 482915\n\nHer detay bir sanat.";
    expect(bodyParagraphs(body, { link: "https://x.test/h", kod: "482915", slogan: "Her detay bir sanat." })).toEqual(["Siparişiniz alındı. Ödenecek tutar: 1.190 ₺.", "Kodunuz"]);
  });
  it("uzun cümlede bağlantı çıkar, cümle kalır", () => {
    expect(bodyParagraphs("Siparişiniz teslim edildi. Deneyiminizi değerlendirmek ister misiniz? https://x.test/y", { link: "https://x.test/y" })).toEqual(["Siparişiniz teslim edildi. Deneyiminizi değerlendirmek ister misiniz?"]);
  });
  it("bağlantı yoksa metin aynen kalır", () => {
    expect(bodyParagraphs("Merhaba,\n\nİçerik", {})).toEqual(["İçerik"]);
  });
});
