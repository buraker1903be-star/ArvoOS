import Link from "next/link";
import { Yonlendir } from "../fn/yonlendir";
import { PanelDrawer } from "../../components/panel-drawer";
import { Girdi, Secim, MetinAlani, DugmeBaglanti, TarihAlani } from "../../components/ui";
import { FormEylemi } from "../fn/form-eylemi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { FnKartHatasi, IstekAnahtari, adresKur, gunYaz, tl } from "../fn/ortak";
import { CekmeceAdresi } from "../fn/istemci";
import { faturaKaydet } from "../fn/actions";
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
type Sorgu = { yon?: string; ara?: string; sirala?: string; sira_yon?: string; fatura?: string; yeni?: string };

export default async function FaturalarSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const parametreler = faturaParametreleri(q);
  const b = await faturaListesiBaglami(parametreler);
  const { v, kayitYonetir, yon, ara, mevcut, siralama, ad, kaynak } = b;
  const soz = new Map((v?.sozlesmeler ?? []).map((s) => [s.id, s]));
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

      {v && q.fatura ? (
        <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi="fn-fatura-ac" baslangicAcik kompakt title={secili ? `Fatura · ${secili.fatura_no}` : "Fatura"}>
          <CekmeceAdresi olay="fn-fatura-ac" degiskenler={["fatura"]} />
          {!secili ? <p className="fn-bos">Fatura bulunamadı ya da bu kuruma ait değil.</p> : (
            <div className="fn-cekmece">
              <section className="fn-bolum" aria-label="Fatura">
                <dl className="fn-bilgi">
                  <dt>Tür</dt><dd>{secili.yon === "satis" ? "Satış faturası" : "Alış faturası"}</dd>
                  <dt>{secili.yon === "satis" ? "Müşteri" : "Tedarikçi"}</dt><dd>{secili.party_id ? ad.get(secili.party_id) ?? "—" : "—"}</dd>
                  <dt>Belge tarihi</dt><dd>{gunYaz(secili.belge_tarihi)}</dd>
                  <dt>Vade</dt><dd>{gunYaz(secili.vade_tarihi)}</dd>
                  <dt>Bağlı kaynak</dt><dd>{(() => { const k = kaynak(secili); return k ? <Link className="fn-kaynak" href={k.href}>{k.ad}</Link> : "Bağlı değil"; })()}</dd>
                  {secili.aciklama ? <><dt>Açıklama</dt><dd>{secili.aciklama}</dd></> : null}
                </dl>
                <div className="fn-ekstre-ozet">
                  <div><span>Ara toplam</span><strong>{tl(secili.ara_toplam, secili.para_birimi)}</strong></div>
                  <div><span>KDV (%{Number(secili.kdv_orani).toLocaleString("tr-TR")})</span><strong>{tl(secili.kdv_tutari, secili.para_birimi)}</strong></div>
                  <div><span>Toplam</span><strong>{tl(secili.toplam, secili.para_birimi)}</strong></div>
                </div>
                <p className="fn-not">Fatura belge kaydıdır; müşterinin bakiyesini değiştirmez.</p>
              </section>
              <div className="panel-form-actions kayit-formu-eylem">
                {secili.pdf_yolu ? <a className={dugmeSinifi({ tur: "ikincil" })} href={`/panel/finance/faturalar/${secili.id}/pdf`} target="_blank" rel="noopener">PDF’i aç</a> : <span className="fn-not">PDF eklenmemiş.</span>}
              </div>
            </div>
          )}
        </PanelDrawer>
      ) : null}

      {v && kayitYonetir && q.yeni === "fatura" ? (
        <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi="fn-fatura-yeni" baslangicAcik kompakt title={yon === "satis" ? "Satış faturası ekle" : "Alış faturası ekle"}>
          <CekmeceAdresi olay="fn-fatura-yeni" degiskenler={["yeni"]} />
          <div className="fn-cekmece">
            <form action={faturaKaydet} className="panel-form kayit-formu" encType="multipart/form-data">
              <IstekAnahtari />
              <input type="hidden" name="yon" value={yon} />
              <Girdi etiket="Fatura no" name="fatura_no" required maxLength={60} />
              <Secim etiket={yon === "satis" ? "Müşteri" : "Tedarikçi"} name="party_id" required defaultValue="">
                <option value="">Seçin</option>
                {v.taraflar.filter((t) => (yon === "satis" ? t.party_type !== "supplier" : t.party_type !== "customer")).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Secim>
              <Secim etiket="Bağlı kaynak" name="baglanti" defaultValue="">
                <option value="">Bağlama</option>
                {yon === "satis"
                  ? v.sozlesmeler.filter((s) => ["signed", "completed"].includes(s.status)).map((s) => <option key={s.id} value={`sozlesme:${s.id}`}>{s.contract_no} · {s.party_id ? ad.get(s.party_id) ?? s.title : s.title}</option>)
                  : <>
                    {v.kalemler.map((k) => <option key={k.id} value={`kalem:${k.id}`}>İş maliyeti · {k.description}{soz.get(k.contract_id) ? ` (${soz.get(k.contract_id)!.contract_no})` : ""}</option>)}
                    {v.giderler.map((g) => <option key={g.id} value={`gider:${g.id}`}>Genel gider · {g.title}</option>)}
                  </>}
              </Secim>
              <TarihAlani etiket="Belge tarihi" name="belge_tarihi" required defaultValue={todayInIstanbul()} />
              <TarihAlani etiket="Vade tarihi" name="vade_tarihi" />
              <Girdi etiket="Ara toplam (₺, KDV hariç)" name="ara_toplam" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
              <Secim etiket="KDV oranı" name="kdv_orani" defaultValue="20">
                {["0", "1", "10", "20"].map((o) => <option key={o} value={o}>%{o}</option>)}
              </Secim>
              <Girdi etiket="PDF (en çok 10 MB)" name="pdf" type="file" accept="application/pdf" />
              <MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} />
              <p className="fn-not">Fatura bakiyeyi değiştirmez; borç sözleşme ve ek hizmetten gelir.</p>
              <FormEylemi>Faturayı kaydet</FormEylemi>
            </form>
          </div>
        </PanelDrawer>
      ) : null}
    </main>
  );
}
