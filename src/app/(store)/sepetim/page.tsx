import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { CartLines } from "@/components/store/Drawer";

export const metadata = pageMeta({ title: "Sepetim", path: "/sepetim", noindex: true });

export default function CartPage() {
  return (
    <div className="wrap lv-page" style={{ maxWidth: 760 }}>
      <div className="eyebrow">SEPETİM</div>
      <h1>Sepetiniz.</h1>
      <div className="lv-cartpage"><div className="drawer-content" style={{ padding: 0 }}><CartLines compact track="view_cart" /></div></div>
      <p style={{ marginTop: 20 }}><Link className="btn" href="/odeme">Ödemeye geç ↗︎</Link></p>
    </div>
  );
}
