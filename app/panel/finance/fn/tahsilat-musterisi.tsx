import Link from "next/link";
import { SeciliMusteriKarti } from "../../components/musteri-arama";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { formatPhone } from "@/lib/format-phone";
import type { AlacakSatiri, FinansVerisi } from "@/lib/finans/veri";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { tl } from "./ortak";
import { musteriAdresi } from "./adresler";

/*
  TAHSİLAT FORMUNUN MÜŞTERİ KARTI (09.12.2026). Tahsilatlar'ın üst
  düğmesi / satır menüsü ve Alacak detayı aynı kartı gösterir: ad,
  telefon ve e-posta, müşterinin AÇIK bakiyesi (para birimi başına ayrı,
  kur çevrimi yok) ve eylemler. "Cari ekstre" ekstreyi bulunulan sayfada
  formun üstünde açar (panel içi kayıt açılışı); kapanınca formda
  yazılanlar yerinde kalır. "Değiştir" yalnızca müşterinin seçilebildiği
  girişte (üst düğme) verilir: alacak detayında müşteri sözleşmeden gelir.
*/
export function TahsilatMusterisi({ musteri, alacaklar, degistirAdresi }: {
  musteri: FinansVerisi["musteriler"][number];
  /** Kurumun alacak kalemleri; açık bakiye bunlardan, yalnızca bu müşterinin kalanları. */
  alacaklar: AlacakSatiri[];
  degistirAdresi?: string;
}) {
  const acik = alacaklar.filter((a) => a.partyId === musteri.id && a.kalan > 0);
  const bakiye = birimToplamlari(acik, (a) => a.paraBirimi, (a) => a.kalan).map((x) => tl(x.tutar, x.birim));
  const ikincil = dugmeSinifi({ tur: "ikincil", boyut: "sik" });
  return (
    <div className="os5-alan">
      <span className="os5-etiket">Müşteri</span>
      <SeciliMusteriKarti
        kart={{ id: musteri.id, ad: musteri.name, telefon: musteri.phone ? formatPhone(musteri.phone) : null, eposta: musteri.email, ek: bakiye }}
        eylemler={<>
          <Link className={ikincil} href={musteriAdresi(musteri.id, "ekstre")} scroll={false}>Cari ekstre</Link>
          {degistirAdresi ? <Link className={ikincil} href={degistirAdresi} scroll={false} replace>Değiştir</Link> : null}
        </>}
      />
    </div>
  );
}
