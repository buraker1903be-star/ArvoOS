import { PanelDrawer } from "../../components/panel-drawer";
import { DugmeBaglanti } from "../../components/ui";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { maliyetAnahtari, type MaliyetVerisi } from "@/lib/finans/maliyet-verisi";
import { FnKartHatasi, adresKur } from "../fn/ortak";
import { CekmeceAdresi } from "../fn/istemci";
import { MaliyetCekmecesi } from "../fn/maliyet-cekmecesi";
import { TedarikciCekmecesiYukle } from "../fn/tedarikci-cekmecesi";
import { FinansDuzeltmeCekmecesi } from "../fn/duzeltme-cekmecesi";
import { duzeltmeIstegi } from "@/lib/finans/duzeltme";
import { YeniMaliyetFormu } from "../fn/yeni-maliyet-formu";
import { randomUUID } from "node:crypto";
import { MALIYETLER } from "../fn/adresler";
import { GiderSekmeleri } from "../fn/bolum-sekmeleri";
import { FinansTablosu, listeAnahtari } from "../fn/liste/finans-tablosu";
import { MALIYET_LISTE_DEGISKENLERI, maliyetListesiBaglami, maliyetParametreleri, maliyetSatirlari } from "../fn/liste/maliyet-listesi";
import { maliyetleriYukle } from "../fn/liste/liste-actions";

/*
  İŞ MALİYETLERİ (08.12.2026, Finans yenilemesi). Eskiden Müşteriler
  sayfasının ?gorunum=maliyet hâliydi ve yalnızca işe bağlı kalemleri
  gösteriyordu; genel giderin girileceği yer yoktu. Şimdi iki kapsam ayrı:
  İşe bağlı (sözleşme kalemi) ve Genel gider (işe yüklenmez). Detayda
  ödeme ve müşteriye yansıtma. Yetki: finance.maliyet.yonet (menüdeki
  maliyetGorur ile aynı anahtar); yetkisiz kullanıcı tutar görmez.

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA ("finans_maliyetler";
  fn/liste/*): ortak süzgeç satırı, sütun tercihleri, sıralama,
  kaydırdıkça yükleme, dişli ve sağ tık menüsü, para birimi başına toplam.
*/
type Sorgu = { tedarikci?: string; tsekme?: string; bas?: string; bit?: string; kapsam?: string; kategori?: string; ara?: string; sirala?: string; yon?: string; maliyet?: string; yeni?: string; bolum?: string; islem?: string; duzelt?: string; sil?: string };

export default async function MaliyetlerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const parametreler = maliyetParametreleri(q);
  const b = await maliyetListesiBaglami(parametreler);
  if (!b.yetkili) {
    return <main className="talep liste-sayfa fn-liste"><header className="talep-bas"><div className="talep-bas-metin"><small className="panel-kicker">FİNANS</small><h1>Giderler</h1></div></header><GiderSekmeleri secili="maliyetler" maliyet={false} /><div className="fn-hata" role="alert"><p><b>Bu ekran için maliyet yetkisi gerekli.</b> Kurum yöneticinizden “Maliyetleri yönet” yetkisini isteyin.</p></div></main>;
  }
  const { v, cariYonetir, kapsam, kategori, ara, mevcut, siralama } = b;
  const ilkGrup = v ? maliyetSatirlari(b, 0, q.maliyet ? maliyetAnahtari(q.maliyet) : null) : { satirlar: [], devam: false };
  const secili = v && q.maliyet ? v.satirlar.find((s) => s.kaynak === maliyetAnahtari(q.maliyet!)) ?? null : null;

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa fn-liste" aria-labelledby="fn-ma-baslik">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">FİNANS</small>
          <h1 id="fn-ma-baslik">Giderler</h1>
        </div>
        <div className="talep-bas-eylem">
          <DugmeBaglanti href={adresKur(MALIYETLER, mevcut, { yeni: "maliyet" })} tur="birincil">Maliyet ekle</DugmeBaglanti>
        </div>
      </header>
      <GiderSekmeleri secili="maliyetler" maliyet />

      <div className="talep-izgara ekip-izgara liste-tek">
        <section className="panel-card talep-bilgi" aria-label="Maliyet listesi">
          <ListeSuzgeci
            eylem={MALIYETLER}
            sekmeler={[
              { etiket: "Tümü", sayi: b.sayilar.tumu, href: adresKur(MALIYETLER, mevcut, { kapsam: null }), aktif: !kapsam },
              { etiket: "İşe bağlı", sayi: b.sayilar.is, href: adresKur(MALIYETLER, mevcut, { kapsam: "is" }), aktif: kapsam === "is" },
              { etiket: "Genel gider", sayi: b.sayilar.genel, href: adresKur(MALIYETLER, mevcut, { kapsam: "genel" }), aktif: kapsam === "genel" },
            ]}
            gizli={[
              ...(kapsam ? [["kapsam", kapsam] as [string, string]] : []),
              ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
            ]}
            /* Kategori süzgeci (17.12.2026): seçenekler kurumun gider kategorileri; boş kategori "Kategorisiz". */
            ekSecimler={[{ ad: "kategori", etiket: "Kategori", deger: kategori, secenekler: [{ deger: "", etiket: "Tüm kategoriler" }, ...b.kategoriler.map((k) => ({ deger: k, etiket: k }))] }]}
            arama={{ ad: "ara", deger: ara, ipucu: "Açıklama, tedarikçi, sözleşme, müşteri", etiket: "Maliyet ara" }}
            temizle={kategori || ara ? adresKur(MALIYETLER, { kapsam: mevcut.kapsam }, {}) : null}
          />
          {b.kurHatasi ? <p className="fn-kur-uyari" role="status">TCMB kuruna ulaşılamayan günler var: o giderler “Kur bulunamadı” olarak gösterilir ve karşılık toplamına girmez.</p> : null}
          {!v ? <FnKartHatasi ad="Maliyetler" /> : ilkGrup.satirlar.length ? (
            <FinansTablosu
              tablo="finans_maliyetler"
              katalog={b.katalog}
              tercih={b.tercih}
              gorunen={b.gorunen}
              siralama={siralama}
              siralamaAdresi={(anahtar) => adresKur(MALIYETLER, mevcut, sonrakiSiralama(siralama, anahtar))}
              ilkGrup={ilkGrup}
              yukle={maliyetleriYukle.bind(null, parametreler)}
              listeAnahtari={listeAnahtari(parametreler, MALIYET_LISTE_DEGISKENLERI)}
              birim="maliyet"
              toplam={b.toplam}
            />
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{ara || kategori ? "Süzgece uyan maliyet yok" : "Bu kapsamda maliyet yok"}</h2>
              <p>{ara ? "Aramayı değiştirip yeniden deneyin." : "İşe bağlı maliyetler ve genel giderler burada listelenir."}</p>
              {ara ? <div className="crm-empty-actions"><DugmeBaglanti tur="ikincil" href={adresKur(MALIYETLER, { kapsam: mevcut.kapsam }, {})}>Aramayı temizle</DugmeBaglanti></div> : null}
            </div>
          )}
        </section>
      </div>
      {b.duzeltir && duzeltmeIstegi(q) ? <FinansDuzeltmeCekmecesi istek={duzeltmeIstegi(q)!} /> : null}
      {/* Tedarikçi adı (18.12.2026): Tedarikçiler ekranının çekmecesi bu sayfada açılır. */}
      {v && q.tedarikci ? <TedarikciCekmecesiYukle q={q} taban={MALIYETLER} mevcut={mevcut} /> : null}
      {v && q.maliyet ? <MaliyetCekmecesi satir={secili} olay="fn-maliyet-ac" bugun={v.bugun} cariYonetir={cariYonetir} q={q} taban={MALIYETLER} mevcut={mevcut} /> : null}
      {v && q.yeni === "maliyet" ? <YeniMaliyet v={v} kapsam={kapsam === "genel" ? "genel" : "is"} /> : null}
    </main>
  );
}

function YeniMaliyet({ v, kapsam }: { v: MaliyetVerisi; kapsam: "is" | "genel" }) {
  /* Geniş sağ çekmece (09.12.2026): Tahsilat kaydet ve fatura ekleme ile aynı; ilişkili alanlar ikili satırda (fn-gider.css). */
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi="fn-maliyet-yeni" baslangicAcik kicker="GİDERLER" title="Maliyet ekle">
      <CekmeceAdresi olay="fn-maliyet-yeni" degiskenler={["yeni"]} />
      <div className="fn-cekmece">
        <YeniMaliyetFormu isler={v.isler} tedarikciler={v.tedarikciler} bugun={v.bugun} kapsam={kapsam} istekAnahtari={randomUUID()} />
      </div>
    </PanelDrawer>
  );
}
