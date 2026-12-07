import type { ReactNode } from "react";
import type { StatusTone } from "@/lib/status-tone";
import "./durum-etiketi.css";

/*
  SALT OKUNUR DURUM ETİKETİ (07.12.2026). Kompakt, hafif köşeli; renk
  noktası + metin. Ton lib/status-tone.ts (iş/teklif/ödeme durumları) ya
  da lib/is-adimlari.ts (görev durumu) ile aynı kaynaktan gelmeli: aynı
  durum listede, detayda, Pano'da ve çekmecede aynı renkte görünsün.

  Ok ve tıklama YOK. Değiştirilebilen bir durum için DurumSecici
  (components/durum-secici, bicim="kontrol") kullanılır.

  Sınıf adı .status-pill bilerek korunuyor: panelde yüzlerce eski kullanım
  var ve hepsi aynı CSS ile aynı biçime geçti (durum-etiketi.css).
*/
export function DurumEtiketi({ ton = "neutral", title, className, children }: {
  ton?: StatusTone | string;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={className ? `status-pill ${className}` : "status-pill"} data-tone={ton} title={title}>
      {children}
    </span>
  );
}
