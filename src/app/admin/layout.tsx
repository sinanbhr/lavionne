import type { Metadata } from "next";

export const metadata: Metadata = { title: "Yönetim stüdyosu", robots: { index: false, follow: false } };

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return children;
}
