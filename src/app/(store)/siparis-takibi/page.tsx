import { pageMeta } from "@/lib/seo";
import { TrackForm } from "@/components/store/Drawer";

export const metadata = pageMeta({ title: "Sipariş ve Kargo Takibi", description: "LA VIONNE siparişinizin ve kargonuzun durumunu sipariş numarası ve e-posta adresinizle sorgulayın.", path: "/siparis-takibi" });

export default function TrackPage() {
  return (
    <div className="wrap lv-page" style={{ maxWidth: 620 }}>
      <div className="eyebrow">YARDIM</div>
      <h1>Sipariş takibi.</h1>
      <TrackForm />
    </div>
  );
}
