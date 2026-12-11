import type { OrderStatus, PaymentStatus, ShipmentStatus } from "@prisma/client";

/** Sipariş, ödeme ve gönderim ayrı durum makineleridir. */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ["PAID", "PAYMENT_FAILED", "CANCELLED"],
  PAYMENT_FAILED: ["PENDING_PAYMENT", "CANCELLED"],
  PAID: ["PREPARING", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"],
  PREPARING: ["SHIPPED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"],
  SHIPPED: ["DELIVERED", "REFUNDED", "PARTIALLY_REFUNDED"],
  DELIVERED: ["PARTIALLY_REFUNDED", "REFUNDED"],
  PARTIALLY_REFUNDED: ["PARTIALLY_REFUNDED", "REFUNDED", "SHIPPED", "DELIVERED"],
  CANCELLED: [],
  REFUNDED: [],
};

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  INITIATED: ["PENDING_3DS", "SUCCEEDED", "FAILED", "CANCELLED"],
  PENDING_3DS: ["SUCCEEDED", "FAILED", "CANCELLED"],
  SUCCEEDED: ["PARTIALLY_REFUNDED", "REFUNDED"],
  PARTIALLY_REFUNDED: ["PARTIALLY_REFUNDED", "REFUNDED"],
  FAILED: [], CANCELLED: [], REFUNDED: [],
};

export const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  NOT_CREATED: ["LABEL_CREATED", "IN_TRANSIT"],
  LABEL_CREATED: ["IN_TRANSIT", "EXCEPTION"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "DELIVERED", "EXCEPTION", "RETURNED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "EXCEPTION", "RETURNED"],
  EXCEPTION: ["IN_TRANSIT", "RETURNED", "DELIVERED"],
  DELIVERED: ["RETURNED"],
  RETURNED: [],
};

export function canTransition<T extends string>(map: Record<T, T[]>, from: T, to: T): boolean {
  return map[from]?.includes(to) ?? false;
}

export const ORDER_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Ödeme bekleniyor", PAYMENT_FAILED: "Ödeme başarısız", PAID: "Yeni", PREPARING: "Hazırlanıyor",
  SHIPPED: "Kargoda", DELIVERED: "Teslim edildi", CANCELLED: "İptal", PARTIALLY_REFUNDED: "Kısmi iade", REFUNDED: "İade edildi",
};
export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  INITIATED: "Başlatıldı", PENDING_3DS: "3D Secure bekleniyor", SUCCEEDED: "Ödendi", FAILED: "Başarısız",
  CANCELLED: "İptal", PARTIALLY_REFUNDED: "Kısmi iade", REFUNDED: "İade edildi",
};
export const SHIPMENT_LABELS: Record<ShipmentStatus, string> = {
  NOT_CREATED: "Oluşturulmadı", LABEL_CREATED: "Etiket hazır", IN_TRANSIT: "Yolda", OUT_FOR_DELIVERY: "Dağıtımda",
  DELIVERED: "Teslim edildi", RETURNED: "İade döndü", EXCEPTION: "Sorun var",
};
