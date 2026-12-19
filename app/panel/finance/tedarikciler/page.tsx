import { DugmeBaglanti } from "../../components/ui";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { FnKartHatasi, adresKur } from "../fn/ortak";
import { MALIYETLER, TEDARIKCILER } from "../fn/adresler";
import { FinansTablosu, listeAnahtari } from "../fn/liste/finans-tablosu";
import { TEDARIKCI_LISTE_DEGISKENLERI, tedarikciListesiBaglami, tedarikciParametreleri, tedarikciSatirlari } from "../fn/liste/tedarikci-listesi";
import { tedarikcileriYukle } from "../fn/liste/liste-actions";
import { TedarikciCekmecesi } from "../fn/tedarikci-cekmecesi";

/*
  FİNANS → TEDARİKÇİLER (18.12.2026). Kurumun tedarikçi kayıtları
  (account_parties, türü supplier/both) ile açık borç, gecikmiş borç ve
  son ödeme tarihi. Satır geniş sağ çekmeceyi açar: Tedarikçi bilgileri ·
  Cari ekstre · Bağlı kayıtlar (fn/tedarikci-cekmecesi.tsx); Giderler ve
  Ödemeler'deki tedarikçi adı da aynı çekmeceyi açar.

  Menüde Müşteriler'in yanında (os-bolumler.ts → finansBolumleri). Borç ve
  ödeme Giderler'in kayıtlarından geliyor, yetki de aynı
  (finance.maliyet.yonet; menüdeki maliyetGorur). Ortak tablo
  "finans_tedarikciler".
*/
type Sorgu = { ara?: string; durum?: string; sirala?: string; yon?: string; tedarikci?: string; tsekme?: string; bas?: string; bit?: string };

export default async function TedarikcilerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const parametreler = tedarikciParametreleri(q);
  const b = await tedarikciListesiBaglami(parametreler);
  if (!b.yetkili) {
    return <main className="talep liste-sayfa fn-liste"><header className="talep-bas"><div className="talep-bas-metin"><small className="panel-kicker">FİNANS</small><h1>Tedarikçiler</h1></div></header><div className="fn-hata" role="alert"><p><b>Bu ekran için maliyet yetkisi gerekli.</b> Kurum yöneticinizden “Maliyetleri yönet” yetkisini isteyin.</p></div></main>;
  }
  const { v, ara, durum, mevcut, siralama } = b;
  const ilkGrup = v ? tedarikciSatirlari(b, 0, q.tedarikci) : { satirlar: [], devam: false };
  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa fn-liste" aria-labelledby="fn-td-baslik">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">FİNANS</small>
          <h1 id="fn-td-baslik">Tedarikçiler</h1>
        </div>
        <div className="talep-bas-eylem">
          {/* Yeni tedarikçi maliyet girerken açılır (Maliyet ekle → + Yeni tedarikçi); boş kayıt açmanın ayrı yolu yok. */}
          <DugmeBaglanti href={`${MALIYETLER}?yeni=maliyet`} tur="birincil">Maliyet ekle</DugmeBaglanti>
        </div>
      </header>

      <div className="talep-izgara ekip-izgara liste-tek">
        <section className="panel-card talep-bilgi" aria-label="Tedarikçi listesi">
          <ListeSuzgeci
            eylem={TEDARIKCILER}
            sekmeler={[
              { etiket: "Aktif", sayi: b.aktifSayi, href: adresKur(TEDARIKCILER, mevcut, { durum: null }), aktif: durum === "aktif" },
              { etiket: "Pasif", sayi: b.pasifSayi, href: adresKur(TEDARIKCILER, mevcut, { durum: "pasif" }), aktif: durum === "pasif" },
            ]}
            gizli={[
              ...(durum === "pasif" ? [["durum", "pasif"] as [string, string]] : []),
              ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
            ]}
            arama={{ ad: "ara", deger: ara, ipucu: "Unvan, vergi no, telefon, e-posta", etiket: "Tedarikçi ara" }}
          />
          {!v ? <FnKartHatasi ad="Tedarikçiler" /> : ilkGrup.satirlar.length ? (
            <FinansTablosu
              tablo="finans_tedarikciler"
              katalog={b.katalog}
              tercih={b.tercih}
              gorunen={b.gorunen}
              siralama={siralama}
              siralamaAdresi={(anahtar) => adresKur(TEDARIKCILER, mevcut, sonrakiSiralama(siralama, anahtar))}
              ilkGrup={ilkGrup}
              yukle={tedarikcileriYukle.bind(null, parametreler)}
              listeAnahtari={listeAnahtari(parametreler, TEDARIKCI_LISTE_DEGISKENLERI)}
              birim="tedarikçi"
              toplam={b.toplam}
            />
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{ara ? "Eşleşen tedarikçi yok" : durum === "pasif" ? "Pasif tedarikçi yok" : "Henüz tedarikçi yok"}</h2>
              <p>{ara ? "Aramayı değiştirip yeniden deneyin." : "Tedarikçiler maliyet girerken eklenir: Maliyet ekle → + Yeni tedarikçi."}</p>
              {ara ? <div className="crm-empty-actions"><DugmeBaglanti tur="ikincil" href={adresKur(TEDARIKCILER, { durum: mevcut.durum }, {})}>Aramayı temizle</DugmeBaglanti></div> : null}
            </div>
          )}
        </section>
      </div>
      {v && q.tedarikci ? <TedarikciCekmecesi v={v} q={q} taban={TEDARIKCILER} mevcut={mevcut} /> : null}
    </main>
  );
}
