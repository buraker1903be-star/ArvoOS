import { SekmeBaglantilari } from "@/app/panel/components/ui/sekme-baglantilari";
import { PERSONEL_SEKME_ADI, UCRET_SEKME_ADI, type PersonelSekmesi, type UcretSekmesi } from "@/lib/ik-sekmeleri";
import "./ik-sekmeleri.css";

/*
  İK SAYFA SEKMELERİ (10.12.2026). Panelin ortak sekme bileşeni
  (SekmeBaglantilari, b94f3ad7): adres değiştiren bağlantılar, seçili
  sekme `aria-current="page"`, dar ekranda yatay kaydırma. Personel ve
  Ücret ve Hakediş sayfaları bunu başlığın hemen altında kullanır.
  Hangi sekmenin görüneceğine sayfa karar verir (lib/ik-sekmeleri).
*/
export function PersonelSekmeleri({ secili }: { secili: PersonelSekmesi }) {
  const href = (s: PersonelSekmesi) => (s === "liste" ? "/panel/hr" : "/panel/hr?sekme=departmanlar");
  return (
    <div className="ek-arac ik-sekmeler">
      <SekmeBaglantilari etiket="Personel bölümleri" sekmeler={(Object.keys(PERSONEL_SEKME_ADI) as PersonelSekmesi[]).map((s) => ({ kimlik: s, etiket: PERSONEL_SEKME_ADI[s], href: href(s), secili: s === secili }))} />
    </div>
  );
}

export function UcretSekmeleri({ gorunen, secili }: { gorunen: UcretSekmesi[]; secili: UcretSekmesi }) {
  return (
    <div className="ek-arac ik-sekmeler">
      <SekmeBaglantilari etiket="Ücret ve hakediş bölümleri" sekmeler={gorunen.map((s) => ({ kimlik: s, etiket: UCRET_SEKME_ADI[s], href: `/panel/hr/ucret?sekme=${s}`, secili: s === secili }))} />
    </div>
  );
}
