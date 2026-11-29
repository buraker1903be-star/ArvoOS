import { getPanelContext } from "@/lib/panel-context";
import { notFound } from "next/navigation";
import { konsolAlaniniAc } from "../konsol-alani";
import { urunKataloguOku } from "@/lib/urun-katalogu";
import { KNot } from "../konsol-ui";
import { UrunSekmeleri } from "./urun-sekmeleri";
import { UrunTanimFormu, type UrunTanimSatiri } from "./urun-tanim-formu";
import { urunuAcKapat, urunuDuzenle, urunuSil, urunuTanimla } from "./urun-tanim-actions";
import "../platform.css";
import "../../crm/crm.css";
import "./urun-listesi.css";

/*
  ÜRÜN TANIMLARI SEKMESİ (29.11.2026).

  "Yeni ürün eklemek" bugüne kadar bir dağıtım işiydi: lib/products.ts'e
  satır, ürün kodunu kabul eden kısıtlar için bir migration, sonra
  dağıtım. Kısıtlar `platform_urunleri`ne yabancı anahtara çevrildi
  (20261129195631), böylece kataloğa satır eklemek yeterli oldu.

  LİSTE KAPALILARI DA GÖSTERİYOR (katalog.tumu): Ürünler özeti yalnızca
  açıkları çiziyor, ama satıştan çekilmiş bir ürünü geri açmanın yolu
  bir yerde olmalı — gizlenen bir satır, yönetilemeyen bir satır olur.

  KATALOG OKUNAMAZSA bu ekran ürün EKLEYEMEZ ve bunu yazıyor: elimizde
  kodda tanımlı dört ürün var, ama "panelden tanımlı ürün yok" demek
  ile "tabloyu okuyamadım" demek aynı şey değil
  (lib/urun-katalogu-cekirdek.ts).
*/
export async function UrunTanimlari() {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "urunler");

  const katalog = await urunKataloguOku(supabase);
  const satirlar: UrunTanimSatiri[] = katalog.tumu.map((urun) => ({
    kod: urun.kod,
    ad: urun.ad,
    rozet: urun.rozet,
    aciklama: urun.aciklama,
    adres: urun.adres?.url ?? null,
    kopruAdresi: urun.kopru?.adres ?? null,
    kopruSirDegiskeni: urun.kopru?.sirDegiskeni ?? null,
    koddaTanimli: urun.koddaTanimli,
    cekirdek: urun.cekirdek,
    acik: urun.acik,
    sira: urun.sira,
  }));

  return <main className="plt urun-liste-sayfa">
    <UrunSekmeleri aktif="tanimlar" baslik="Ürünler" />
    <section className="url-kat">
      <article className="url-kart">
        {katalog.okunabildi ? null : (
          <KNot ton="tehlike">
            Ürün kataloğu okunamadı; aşağıdaki liste yalnızca kodda tanımlı ürünler.
            Yeni ürün tanımlamak bu durumda çalışmaz — migration canlıya uygulanmamış olabilir
            (Sistem sağlığı → Veritabanı).
          </KNot>
        )}
        <KNot ton="bilgi">
          Panelden tanımlanan ürün KURUMA lisanslanır: lisans formunda, ödeme isteğinde ve
          proformada görünür. Bireysel abonelik, kartla ödeme ve lisansı ürünün kendi
          veritabanına yansıtma kodda tanımlı ürünlere özel (lib/products.ts).
        </KNot>
        <UrunTanimFormu
          satirlar={satirlar}
          tanimla={urunuTanimla}
          duzenle={urunuDuzenle}
          acKapat={urunuAcKapat}
          sil={urunuSil}
        />
      </article>
    </section>
  </main>;
}
