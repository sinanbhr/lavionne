"use client";
import { trackEvent } from "./Consent";
import { cartGaItem, tl } from "./ga";
import type { CartData } from "./Drawer";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DrawerType, ToastKind } from "./types";
import { api } from "./api";

type Toast = { id: number; kind: ToastKind; message: string };
type Ctx = {
  drawer: DrawerType; openDrawer: (d: DrawerType) => void; closeDrawer: () => void;
  toast: (message: string, kind?: ToastKind) => void;
  cartCount: number; refreshCart: () => Promise<void>; setCartCount: (n: number) => void;
  favorites: Set<string>; toggleFavorite: (productId: string) => Promise<void>;
  addToCart: (variantId: string, qty?: number) => Promise<void>;
  cartVersion: number;
};

const StoreCtx = createContext<Ctx | null>(null);
export const useStore = () => {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("StoreProvider eksik");
  return c;
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState<DrawerType>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [cartVersion, setCartVersion] = useState(0);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const seq = useRef(0);

  const toast = useCallback((message: string, kind: ToastKind = "info") => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const r = await api<{ count: number }>("/api/cart?ozet=1");
      setCartCount(r.count);
      setCartVersion((v) => v + 1);
    } catch { /* sessiz */ }
  }, []);

  useEffect(() => {
    // İlk yüklemede sepet özeti ve favoriler (setState yalnızca asenkron yanıtta)
    api<{ count: number }>("/api/cart?ozet=1").then((r) => { setCartCount(r.count); setCartVersion((v) => v + 1); }).catch(() => {});
    api<{ ids: string[] }>("/api/favorites").then((r) => setFavorites(new Set(r.ids))).catch(() => {});
  }, []);

  const addToCart = useCallback(async (variantId: string, qty = 1) => {
    try {
      const r = await api<CartData>("/api/cart", { body: { variantId, quantity: qty, mode: "add", full: true } });
      setCartCount(r.count);
      // add_to_cart: yalnızca sunucu ekledikten sonra, sunucudaki gerçek ürün/fiyat bilgisiyle ve eklenen adet kadar
      const line = r.items.find((i) => i.variantId === variantId);
      if (line) trackEvent("add_to_cart", { currency: "TRY", value: tl(line.unitKurus * qty), items: [cartGaItem(line, qty)] });
      setCartVersion((v) => v + 1);
      toast("Sepetinize eklendi", "success");
    } catch (e) {
      toast((e as Error).message, "warning");
    }
  }, [toast]);

  const toggleFavorite = useCallback(async (productId: string) => {
    try {
      const r = await api<{ ids: string[]; message: string }>("/api/favorites", { body: { productId } });
      setFavorites(new Set(r.ids));
      toast(r.message, "success");
    } catch (e) {
      toast((e as Error).message, "warning");
    }
  }, [toast]);

  const closeDrawer = useCallback(() => setDrawer(null), []);

  const value = useMemo<Ctx>(() => ({
    drawer, openDrawer: setDrawer, closeDrawer, toast, cartCount, refreshCart, setCartCount, favorites, toggleFavorite, addToCart, cartVersion,
  }), [drawer, closeDrawer, toast, cartCount, refreshCart, favorites, toggleFavorite, addToCart, cartVersion]);

  return (
    <StoreCtx.Provider value={value}>
      {children}
      <div className="v6-toaststack" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className="v6-toast" data-kind={t.kind} role={t.kind === "warning" ? "alert" : "status"}>
            <span className="v6-symbol" aria-hidden="true">{t.kind === "success" ? "✓" : t.kind === "warning" ? "!" : "i"}</span>
            <div><b>{t.kind === "success" ? "İşlem tamamlandı" : t.kind === "warning" ? "Dikkat" : "Bilgilendirme"}</b><p>{t.message}</p></div>
            <button aria-label="Bildirimi kapat" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
    </StoreCtx.Provider>
  );
}
