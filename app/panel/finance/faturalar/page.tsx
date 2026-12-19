import { Yonlendir } from "../fn/yonlendir";
import { DugmeBaglanti } from "../../components/ui";
import { FaturaCekmecesi, YeniFaturaCekmecesi } from "../fn/fatura-cekmecesi";
import { FinansDuzeltmeCekmecesi } from "../fn/duzeltme-cekmecesi";
import { duzeltmeIstegi } from "@/lib/finans/duzeltme";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { FnKartHatasi, adresKur } from "../fn/ortak";
import { FATURALAR } from "../fn/adresler";
import { GiderSekmeleri, TahsilatSekmeleri } from "../fn/bolum-sekmeleri";
import { maliyetGorur } from "../../os/os-bolumler";
import { FinansTablosu, listeAnahtari } from "../fn/liste/finans-tablosu";
import { FATURA_LISTE_DEGISKENLERI, faturaListesiBaglami, faturaParametreleri, faturaSatirlari } from "../fn/liste/fatura-listesi";
import { faturalariYukle } from "../fn/liste/liste-actions";

/*
  FATURALAR (08.12.2026, Finans yenilemesi). Satış ve alış faturaları
  BELGE kaydıdır: fatura bağlamak cari bakiyeyi ikinci kez artırmaz.
  Borcun kaynağı sözleşme + ek hizmettir (bakiye kuralı); fatura onu
  belgeler. Eskiden kiracının kendi müşterisine kestiği fatura için tablo
  yoktu (billing_invoices platform faturası; check:rakamlar tuzağı).
  PDF özel kovada, yalnızca yetki denetimli rotadan açılır
  (faturalar/[id]/pdf).

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA ("finans_faturalar";
  okuma ve satırlar fn/liste/fatura-listesi.tsx'te): ortak süzgeç satırı,
  sütun tercihleri (ara toplam, KDV, açıklama eklenebilir), sıralama,
  kaydırdıkça yükleme, dişli ve sağ tık menüsü, para birimi başına toplam.
  "yon" adreste fatura TÜRÜ (eski bağlantılar); sıralama yönü "sira_yon".

  09.12.2026 (Finans menüsü beş satır): menüde "Faturalar" yok. Satış
  faturaları Tahsilatlar'ın, alış faturaları (?yon=alis) Giderler'in
  sekmesi; sayfa başlığı ve sekmeleri türe göre o bölümünki. Eskiden
  Satış/Alış süzgeç satırındaki iki sekmeydi. Alış faturası ?yon olmadan
  açılırsa (eski bağlantı, müşteri çekmecesindeki fatura satırı) adres
  ?yon=alis'e tamamlanır: yoksa çekmece doğru faturayı açar ama arkadaki
  liste ve menü satış tarafında kalırdı.
*/
type Sorgu = { yon?: string; ara?: string; sirala?: string; sira_yon?: string; fatura?: string; yeni?: string; duzelt?: string; sil?: string };

export default async function FaturalarSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const parametreler = faturaParametreleri(q);
  const b = await faturaListesiBaglami(parametreler);
  const { v, kayitYonetir, yon, ara, mevcut, siralama, ad, kaynak } = b;
  const secili = v && q.fatura ? v.faturalar.find((f) => f.id === q.fatura) ?? null : null;
  /* Yön düzeltmesi istemcide: sayfadaki redirect() panelin Suspense sınırında React #310 bırakıyordu (fn/yonlendir.tsx). */
  if (secili && secili.yon !== yon) return <Yonlendir hedef={adresKur(FATURALAR, { ...q }, { yon: secili.yon === "alis" ? "alis" : null })} metin="Fatura açılıyor…" />;
  const alis = yon === "alis";
  const ilkGrup = v ? faturaSatirlari(b, 0, q.fatura) : { satirlar: [], devam: false };
  const siralamaAdresi = (anahtar: string) => { const x = sonrakiSiralama(siralama, anahtar); return adresKur(FATURALAR, mevcut, { sirala: x.sirala, sira_yon: x.yon }); };

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa fn-liste" aria-labelledby="fn-fa-baslik">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">FİNANS</small>
          <h1 id="fn-fa-baslik">{alis ? "Giderler" : "Tahsilatlar"}</h1>
        </div>
        <div className="talep-bas-eylem">
          {kayitYonetir ? <DugmeBaglanti href={adresKur(FATURALAR, mevcut, { yeni: "fatura" })} tur="birincil">{alis ? "Alış faturası ekle" : "Satış faturası ekle"}</DugmeBaglanti> : null}
        </div>
      </header>
      {alis ? <GiderSekmeleri secili="alis-faturalari" maliyet={maliyetGorur(b.ctx)} /> : <TahsilatSekmeleri secili="satis-faturalari" />}

      <div className="talep-izgara ekip-izgara liste-tek">
        <section className="panel-card talep-bilgi" aria-label={alis ? "Alış faturaları" : "Satış faturaları"}>
          <ListeSuzgeci
            eylem={FATURALAR}
            sekmeler={[{ etiket: "Tümü", sayi: alis ? b.sayilar.alis : b.sayilar.satis, href: adresKur(FATURALAR, { yon: mevcut.yon }, {}), aktif: true }]}
            gizli={[
              ...(yon === "alis" ? [["yon", "alis"] as [string, string]] : []),
              ...(siralama ? [["sirala", siralama.anahtar], ["sira_yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
            ]}
            arama={{ ad: "ara", deger: ara, ipucu: "Fatura no, cari, sözleşme", etiket: "Fatura ara" }}
          />
          {!v ? <FnKartHatasi ad="Faturalar" /> : ilkGrup.satirlar.length ? (
            <FinansTablosu
              tablo="finans_faturalar"
              katalog={b.katalog}
              tercih={b.tercih}
              gorunen={b.gorunen}
              siralama={siralama}
              siralamaAdresi={siralamaAdresi}
              ilkGrup={ilkGrup}
              yukle={faturalariYukle.bind(null, parametreler)}
              listeAnahtari={listeAnahtari(parametreler, FATURA_LISTE_DEGISKENLERI)}
              birim="fatura"
              toplam={b.toplam}
            />
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{ara ? "Aramaya uyan fatura yok" : alis ? "Alış faturası yok" : "Satış faturası yok"}</h2>
              <p>{ara ? "Aramayı değiştirip yeniden deneyin." : alis ? "Tedarikçilerden gelen faturalar burada listelenir." : "Müşterilere kesilen faturalar burada listelenir; fatura bakiyeyi değiştirmez."}</p>
              {ara ? <div className="crm-empty-actions"><DugmeBaglanti tur="ikincil" href={adresKur(FATURALAR, { yon: mevcut.yon }, {})}>Aramayı temizle</DugmeBaglanti></div> : null}
            </div>
          )}
        </section>
      </div>

      {b.duzeltir && duzeltmeIstegi(q) ? <FinansDuzeltmeCekmecesi istek={duzeltmeIstegi(q)!} /> : null}
      {v && q.fatura ? <FaturaCekmecesi secili={secili} ad={ad} kaynak={kaynak} v={v} giderBaglar={b.giderBaglar} /> : null}
      {v && kayitYonetir && q.yeni === "fatura" ? <YeniFaturaCekmecesi v={v} yon={yon} ad={ad} /> : null}
    </main>
  );
}
