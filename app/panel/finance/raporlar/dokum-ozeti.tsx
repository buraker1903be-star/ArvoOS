import Link from "next/link";
import type { ReactNode } from "react";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumCekmecesi } from "./dokum-cekmecesi";
import { KAYIT_DEGISKENI } from "@/lib/arayuz/kayit-acilisi";
import "./dokum-ozeti.css";

/*
  RAPORLARDA UZUN LİSTE = EKRANDA KISA ÖZET (10.12.2026, kurum sahibinin
  talimatı; RPR-01/02/03).

  Eskiden "Müşteri alacakları" (20 satır), "En değerli müşteriler" ve
  kırılım tabloları raporun ortasında tam boy duruyordu; Tahsilat
  raporunda Gerçekleşen tahsilat grafiğine ulaşmak için 1.200 px liste
  geçmek gerekiyordu. Şimdi ekranda raporun KENDİ sırasıyla ilk 5 satır;
  fazlası "Tümünü gör (N kayıt)" ile aynı sayfada sağ çekmecede.

  Kurallar:
   - 5 ya da daha az kayıtta tablo olduğu gibi; bağlantı yok.
   - Sınır yalnızca EKRANDA: kalan satırlar sayfada duruyor ve yazdırmada
     (PDF) görünüyor, ekranda gizli (dokum-ozeti.css). Excel zaten rotadan
     tam kümeyi alıyor. Raporun kapsamı (ilk 10/20, tüm kaynaklar) değişmedi.
   - Çekmece adresle açılır (?dokum=<anahtar>): rapor seçimi, dönem ve
     sıralama adreste kalır; Next sayfayı sorgu değişkenleriyle yeniden
     kurmadığı için kaydırma yerinde. Kapanış değişkeni düşürür
     (CekmeceAdresi), odak "Tümünü gör"e döner (kayit-gezinme →
     aynı sayfada çekmece açan bağlantı).
   - Çekmecedeki satırın bağlantısı/dişlisi kaydı çekmecenin ÜSTÜNDE açar
     (?kayit_ac=, dokum adreste kalır); kayıt kapanınca liste yerinde.
*/
export const OZET_SATIR = 5;
export const OZET_DEGISKENI = "dokum";

/** Ekranda gizlenecek satır mı (raporun sırasında 5'ten sonrası). */
export const ozetDisi = (i: number) => (i >= OZET_SATIR ? "rapor-ozet-disi" : undefined);

function tumuAdresi(params: Record<string, string | undefined>, anahtar: string) {
  const p = new URLSearchParams();
  for (const [ad, deger] of Object.entries(params)) if (deger && ad !== KAYIT_DEGISKENI && ad !== OZET_DEGISKENI) p.set(ad, deger);
  p.set(OZET_DEGISKENI, anahtar);
  return `/panel/finance/raporlar?${p.toString()}`;
}

/**
 * Listenin altındaki "Tümünü gör (N kayıt)" ve adresteki anahtar bu listeyse
 * tam listenin çekmecesi. `tam` yalnızca çekmece açıkken çizilir.
 */
export function TumunuGor({ girdi, anahtar, adet, baslik, birim = "kayıt", tam }: {
  girdi: Pick<RaporGirdisi, "params">;
  anahtar: string;
  adet: number;
  baslik: string;
  birim?: string;
  tam: () => ReactNode;
}) {
  if (adet <= OZET_SATIR) return null;
  const params = girdi.params ?? {};
  const acik = params[OZET_DEGISKENI] === anahtar;
  return <>
    <p className="rapor-tumu">
      <span>İlk {OZET_SATIR} · toplam {adet} {birim}</span>
      <Link href={tumuAdresi(params, anahtar)} scroll={false} data-dokum={anahtar}>Tümünü gör ({adet} {birim}) ›</Link>
    </p>
    {acik ? <DokumCekmecesi key={anahtar} baslik={baslik} ek={`${adet} ${birim}`}>{tam()}</DokumCekmecesi> : null}
  </>;
}
