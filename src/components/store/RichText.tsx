import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Güvenli içerik biçimlendirici (HTML kabul etmez): "# / ## başlık", "### alt başlık", "- madde",
 * boş satırla paragraf, **kalın**, [metin](/ic-link veya https://...).
 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={`${key}b${i++}`}>{m[1]}</strong>);
    else {
      const href = m[3]!;
      if (href.startsWith("/") && !href.startsWith("//")) out.push(<Link key={`${key}l${i++}`} href={href}>{m[2]}</Link>);
      else if (/^https:\/\//.test(href)) out.push(<a key={`${key}l${i++}`} href={href} rel="noopener noreferrer nofollow" target="_blank">{m[2]}</a>);
      else out.push(m[2]);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ source }: { source: string }) {
  const blocks = source.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="lv-prose">
      {blocks.flatMap((b0) => {
        // Başlık satırının hemen altında boş satır olmadan metin geldiyse ayrı blok say
        const m = /^(#{1,3} [^\n]+)\n([\s\S]+)$/.exec(b0);
        return m ? [m[1]!, m[2]!.trim()] : [b0];
      }).map((b, i) => {
        if (b.startsWith("### ")) return <h3 key={i}>{inline(b.slice(4), `h${i}`)}</h3>;
        if (b.startsWith("## ")) return <h2 key={i}>{inline(b.slice(3), `h${i}`)}</h2>;
        if (b.startsWith("# ")) return <h2 key={i}>{inline(b.slice(2), `h${i}`)}</h2>;
        if (b.split("\n").every((l) => l.startsWith("- "))) return <ul key={i}>{b.split("\n").map((l, j) => <li key={j}>{inline(l.slice(2), `li${i}${j}`)}</li>)}</ul>;
        return <p key={i}>{b.split("\n").flatMap((l, j) => (j ? [<br key={`br${j}`} />, ...inline(l, `p${i}${j}`)] : inline(l, `p${i}${j}`)))}</p>;
      })}
    </div>
  );
}
