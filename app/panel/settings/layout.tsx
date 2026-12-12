import type { ReactNode } from "react";
import { getPanelContext } from "@/lib/panel-context";
import { ayarAramaGirdileri, gorunenAyarBolumleri, type AyarErisimi } from "@/lib/ayarlar-gezinme";
import { AyarlarKabugu } from "./ayarlar-kabugu";

/*
  AYARLAR YÖNETİM MERKEZİ KABUĞU (12.12.2026, onaylı yerleşim görseli).

  Eskiden Ayarlar ve Yetkilendirme kendi başlığını ve kendi sekme rayını
  çiziyordu; Yetkilendirme'ye geçince "← Ayarlara dön" ile çıkılıyordu.
  Artık bütün ayar ekranları tek kabukta: başlık + ayar araması, solda
  dokuz başlık, sağda açık ekran. Gezinme ve arama aynı listeden ve aynı
  erişim kuralından (lib/ayarlar-gezinme.ts) beslenir; kişinin
  açamayacağı ekran ne menüde ne aramada çıkar. Sayfalar kendi
  yetkisini ayrıca denetlemeye devam eder (yetkinin üç katmanı).
*/
export default async function AyarlarYerlesimi({ children }: { children: ReactNode }) {
  const { yetkiler, modules } = await getPanelContext();
  const erisim: AyarErisimi = { yetkiler, moduller: new Set(modules.map((m) => m.code)) };
  // İstemciye işlev geçmez: erişim kuralları (gorur) burada uygulandı, kabuğa yalnızca veri gider.
  const bolumler = gorunenAyarBolumleri(erisim).map((b) => ({ key: b.key, label: b.label, aciklama: b.aciklama, ikon: b.ikon, href: b.href, alt: b.alt.map((a) => ({ id: a.id, label: a.label, href: a.href, sozcukler: a.sozcukler })) }));
  const aramaGirdileri = ayarAramaGirdileri(erisim);
  // Panel dinamik çiziliyor (oturum çerezi); kabuğun useSearchParams'ı için Suspense sınırı gerekmiyor.
  return <AyarlarKabugu bolumler={bolumler} aramaGirdileri={aramaGirdileri}>{children}</AyarlarKabugu>;
}
