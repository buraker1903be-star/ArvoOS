import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { DugmeBaglanti } from "../../components/ui";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { maliyetAnahtari } from "@/lib/finans/maliyet-verisi";
import { FnKartHatasi, adresKur } from "../fn/ortak";
import { MaliyetCekmecesi } from "../fn/maliyet-cekmecesi";
import { TedarikciCekmecesiYukle } from "../fn/tedarikci-cekmecesi";
import { FinansDuzeltmeCekmecesi } from "../fn/duzeltme-cekmecesi";
import { duzeltmeIstegi } from "@/lib/finans/duzeltme";
import { ODEMELER } from "../fn/adresler";
import { GiderSekmeleri } from "../fn/bolum-sekmeleri";
import { FinansTablosu, listeAnahtari } from "../fn/liste/finans-tablosu";
import { ODEME_LISTE_DEGISKENLERI, ODEME_SEKMELERI, odemeListesiBaglami, odemeParametreleri, odemeSatirlari } from "../fn/liste/maliyet-listesi";
import { odemeleriYukle } from "../fn/liste/liste-actions";

/*
  ÖDEMELER (08.12.2026, Finans yenilemesi). Tedarikçiye yapılacak ve
  yapılmış ödemeler: Planlanan / Vadesi geçen / Ödenen. Kaynak İş
  Maliyetleri ile aynı okuma (lib/finans/maliyet-verisi.ts); ödeme kaydı
  maliyet detayıyla AYNI çekmece ve form (fn/maliyet-cekmecesi.tsx),
  her ödeme bir maliyete bağlıdır, kısmi olabilir. Eskiden tedarikçi
  ödemesi yalnızca "ödendi" işaretiydi; kısmi ödeme ve ödeme tarihi
  tutulmuyordu.

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA ("finans_odemeler",
  ödenenler "finans_odeme_kayitlari"; fn/liste/*): ortak süzgeç satırı
  (arama yeni), sütun tercihleri, sıralama, kaydırdıkça yükleme, dişli ve
  sağ tık menüsü, para birimi başına toplam.
*/
type Sorgu = { tedarikci?: string; tsekme?: string; bas?: string; bit?: string; sekme?: string; ara?: string; sirala?: string; yon?: string; maliyet?: string; bolum?: string; islem?: string; duzelt?: string; sil?: string };

export default async function OdemelerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const parametreler = odemeParametreleri(q);
  const b = await odemeListesiBaglami(parametreler);
  if (!b.yetkili) {
    return <main className="talep liste-sayfa fn-liste"><header className="talep-bas"><div className="talep-bas-metin"><small className="panel-kicker">FİNANS</small><h1>Giderler</h1></div></header><GiderSekmeleri secili="odemeler" maliyet={false} /><div className="fn-hata" role="alert"><p><b>Bu ekran için maliyet yetkisi gerekli.</b> Kurum yöneticinizden “Maliyetleri yönet” yetkisini isteyin.</p></div></main>;
  }
  const { v, cariYonetir, sekme, ara, mevcut, siralama } = b;
  const seciliAnahtar = q.maliyet ? maliyetAnahtari(q.maliyet) : null;
  const ilkGrup = v ? odemeSatirlari(b, 0, seciliAnahtar) : { satirlar: [], devam: false };
  const secili = v && seciliAnahtar ? v.satirlar.find((s) => s.kaynak === seciliAnahtar) ?? null : null;

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa fn-liste" aria-labelledby="fn-od-baslik">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">FİNANS</small>
          <h1 id="fn-od-baslik">Giderler</h1>
        </div>
      </header>
      <GiderSekmeleri secili="odemeler" maliyet />

      <div className="talep-izgara ekip-izgara liste-tek">
        <section className="panel-card talep-bilgi" aria-label="Ödeme listesi">
          <ListeSuzgeci
            eylem={ODEMELER}
            sekmeler={ODEME_SEKMELERI.map((s) => ({
              etiket: s.ad, sayi: b.sayilar[s.kod], aktif: s.kod === sekme,
              href: adresKur(ODEMELER, mevcut, { sekme: s.kod === "planlanan" ? null : s.kod, ...((s.kod === "odendi") !== b.odenenSekmesi ? { sirala: null, yon: null } : {}) }),
            }))}
            gizli={[
              ...(sekme !== "planlanan" ? [["sekme", sekme] as [string, string]] : []),
              ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
            ]}
            arama={{ ad: "ara", deger: ara, ipucu: "Maliyet, tedarikçi, sözleşme", etiket: "Ödeme ara" }}
          />
          {!v ? <FnKartHatasi ad="Ödemeler" /> : ilkGrup.satirlar.length ? (
            <FinansTablosu
              tablo={b.tablo}
              katalog={b.katalog}
              tercih={b.tercih}
              gorunen={b.gorunen}
              siralama={siralama}
              siralamaAdresi={(anahtar) => adresKur(ODEMELER, mevcut, sonrakiSiralama(siralama, anahtar))}
              ilkGrup={ilkGrup}
              yukle={odemeleriYukle.bind(null, parametreler)}
              listeAnahtari={listeAnahtari(parametreler, ODEME_LISTE_DEGISKENLERI)}
              birim={b.odenenSekmesi ? "ödeme" : "maliyet"}
              toplam={b.toplam}
            />
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{ara ? "Aramaya uyan kayıt yok" : sekme === "planlanan" ? "Planlanan ödeme yok" : sekme === "vadesi-gecen" ? "Vadesi geçen ödeme yok" : "Henüz tedarikçi ödemesi yok"}</h2>
              <p>{ara ? "Aramayı değiştirip yeniden deneyin." : "Ödemeler İş Maliyetleri'ndeki maliyet kayıtlarından gelir."}</p>
              {ara ? <div className="crm-empty-actions"><DugmeBaglanti tur="ikincil" href={adresKur(ODEMELER, { sekme: mevcut.sekme }, {})}>Aramayı temizle</DugmeBaglanti></div> : null}
            </div>
          )}
        </section>
      </div>
      {b.duzeltir && duzeltmeIstegi(q) ? <FinansDuzeltmeCekmecesi istek={duzeltmeIstegi(q)!} /> : null}
      {/* Tedarikçi adı (18.12.2026): Tedarikçiler ekranının çekmecesi bu sayfada açılır. */}
      {v && q.tedarikci ? <TedarikciCekmecesiYukle q={q} taban={ODEMELER} mevcut={mevcut} /> : null}
      {v && q.maliyet ? <MaliyetCekmecesi satir={secili} olay="fn-odeme-ac" bugun={v.bugun} cariYonetir={cariYonetir} q={q} taban={ODEMELER} mevcut={mevcut} /> : null}
    </main>
  );
}
