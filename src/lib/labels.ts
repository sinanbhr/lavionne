import "server-only";
import bwipjs from "bwip-js/node";

/** Kargo etiketi için SVG barkod (Code 128) ve QR kod. Yalnızca harf/rakam/-/_ kabul edilir. */
const SAFE = /^[A-Za-z0-9._\-/:?=&]{1,200}$/;

export function code128Svg(text: string): string {
  if (!SAFE.test(text)) throw new Error("Barkod metni geçersiz");
  return bwipjs.toSVG({ bcid: "code128", text, height: 14, includetext: false, paddingwidth: 0, paddingheight: 0 }).replace("<svg ", "<svg preserveAspectRatio=\"none\" ");
}

export function qrSvg(text: string): string {
  if (!SAFE.test(text)) throw new Error("QR metni geçersiz");
  return bwipjs.toSVG({ bcid: "qrcode", text, eclevel: "M" } as Parameters<typeof bwipjs.toSVG>[0]);
}

/** Sipariş kalemlerinin toplam ağırlığı (gram); ağırlığı girilmemiş ürün varsa null. */
export function totalWeightGr(items: { quantity: number; weightGr: number | null }[]): number | null {
  if (!items.length || items.some((i) => i.weightGr == null)) return null;
  return items.reduce((a, i) => a + i.quantity * (i.weightGr ?? 0), 0);
}

export { CARRIER_LABELS } from "./labels-shared";
