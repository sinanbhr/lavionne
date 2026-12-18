export type Brand = {
  name: string; tagline: string; logoDesktop: string; logoMobile: string; logoFooter: string; logoAlt: string;
};
export type ToastKind = "success" | "warning" | "info";
export type DrawerType = "cart" | "search" | "account" | "favorites" | "track" | "menu" | "policies" | null;
export type WelcomeConfig = {
  active: boolean; eyebrow: string; title: string; text: string; cta: string; href: string; image: string;
  delaySec: number; frequencyDays: number; startsAt: string | null; endsAt: string | null;
};
