/** Görsel yükleme alanı: mevcut görselin önizlemesi + dosya seçici, tek satırda hizalı. */
export function ImageField({ label, name, current, accept = "image/jpeg,image/png,image/webp", hint, required }: { label: string; name: string; current?: string | null; accept?: string; hint?: string; required?: boolean }) {
  return (
    <div className="lv-imgfield">
      <span className="lv-imgfield-label">{label}</span>
      <div className="lv-imgfield-box">
        <div className="lv-imgfield-prev">{current ? <img src={current} alt={`${label} önizleme`} /> : <span>Görsel yok</span>}</div>
        <div className="lv-imgfield-body">
          <input type="file" name={name} accept={accept} aria-label={label} required={required} />
          <small>{hint ?? (current ? "Yeni dosya seçerseniz mevcut görselin yerini alır." : "JPG, PNG veya WebP.")}</small>
        </div>
      </div>
    </div>
  );
}
