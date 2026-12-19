import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { Girdi, Secim, MetinAlani, TarihAlani } from "../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { IstekAnahtari, gunYaz, tl } from "./ortak";
import { FormEylemi } from "./form-eylemi";
import { CekmeceAdresi } from "./istemci";
import { faturaKaydet } from "./actions";
import { faturaGidereBagla } from "./duzeltme-actions";
import { faturaGiderFarki } from "@/lib/finans/duzeltme";
import type { faturaListesiBaglami } from "./liste/fatura-listesi";
import "./fn-musteri.css";
import "./finans.css";
import "./fn-fatura.css";

/*
  FATURA ÇEKMECELERİ (09.12.2026, Satış faturaları talimatı). Fatura
  detayı ve "Satış/Alış faturası ekle" listenin üstünde, Müşteri ve Alacak
  detayının GENİŞ sağ çekmecesinde.

  Detay: başlıkta fatura no ve müşteri (tedarikçi) adı; belge tarihi, vade,
  bağlı kaynak ve PDF tek satırlık bilgi alanında; Ara toplam · KDV ·
  Toplam aynı ölçüde üç kart, tek satır; tutarlar faturanın para
  biriminde. Eskiden kompakt dar çekmecede başlık "Fatura · no" idi,
  müşteri gövdedeki uzun listede, üç tutar 2+1 dizilip Toplam alt satıra
  düşüyordu; PDF düğmesi ayrı bir alt satırdaydı.

  Ekleme: Belge/Vade tarihi ve Ara toplam/KDV oranı masaüstünde ikili
  satır; tarihler ortak tarih kutusu (TarihAlani); Vazgeç · Faturayı
  kaydet çekmecenin alt işlem çubuğunda. Kayıt kuralları değişmedi
  (faturaKaydet: müşteri/kaynak eşleşmesi, KDV kuruş hesabı, PDF ≤10 MB,
  satış faturası müşteri bakiyesini DEĞİŞTİRMEZ). Alış faturası
  19.12.2026'dan beri tedarikçi carisinde borçtur: maliyete bağlıysa o
  maliyetin belgesi (tek borç), bağlanmazsa aynı tutarda genel gider
  açılıp ona bağlanır (faturaKaydet). Eskiden iki yön için de "bakiyeyi
  değiştirmez" yazıyordu.

  Gider bağı (19.12.2026, 20261219121401): faturadan açılan giderin
  tutarı ve vadesi fatura düzeltilince aynı işlemde eşitlenir; elle
  bağlanan mevcut gider kendiliğinden değişmez, tutar farkı burada
  yazılır. Hiçbir maliyete bağlı olmayan eski alış faturasında "Gidere
  bağla" formu: aynı tedarikçinin uygun bir gideri ya da faturadan yeni
  genel gider (sunucu: faturayiGidereBagla). Eskiden tek yol faturayı
  silip yeniden kaydetmekti.

  Panel içi kayıt açılışında (?kayit_ac=/panel/finance/faturalar?fatura=…)
  aynı bileşen başka bir sayfanın üstünde çizilir (app/panel/@kayit).
*/
type Baglam = Awaited<ReturnType<typeof faturaListesiBaglami>>;
type Fatura = NonNullable<Baglam["v"]>["faturalar"][number];

export const FATURA_OLAYI = "fn-fatura-ac";

export function FaturaCekmecesi({ secili, ad, kaynak, v, giderBaglar }: { secili: Fatura | null; ad: Baglam["ad"]; kaynak: Baglam["kaynak"]; v: Baglam["v"]; giderBaglar: boolean }) {
  const satis = secili?.yon !== "alis";
  const taraf = secili?.party_id ? ad.get(secili.party_id) ?? null : null;
  const k = secili ? kaynak(secili) : null;
  const gider = secili?.gider_id ? v?.giderler.find((g) => g.id === secili.gider_id) ?? null : null;
  const fark = secili && gider && !secili.gider_faturadan ? faturaGiderFarki(secili, gider) : null;
  const bagsiz = Boolean(secili && !satis && !secili.maliyet_kalemi_id && !secili.gider_id);
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={FATURA_OLAYI} baslangicAcik basaridaAcikKal
      kicker={satis ? "SATIŞ FATURASI" : "ALIŞ FATURASI"} title={secili ? secili.fatura_no : "Fatura"}
      baslikEki={taraf ? <span className="fn-fa-taraf"><span>{satis ? "Müşteri" : "Tedarikçi"}</span><b>{taraf}</b></span> : undefined}>
      <CekmeceAdresi olay={FATURA_OLAYI} degiskenler={["fatura"]} />
      {!secili ? <p className="fn-bos">Fatura bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece fn-fa">
          <dl className="fn-fa-bilgi" aria-label="Fatura bilgileri">
            <div><dt>Belge tarihi</dt><dd>{gunYaz(secili.belge_tarihi)}</dd></div>
            <div><dt>Vade</dt><dd>{gunYaz(secili.vade_tarihi)}</dd></div>
            <div><dt>Bağlı kaynak</dt><dd>{k ? <Link className="fn-kaynak" href={k.href}>{k.ad}</Link> : "Bağlı değil"}</dd></div>
            <div><dt>PDF</dt><dd>{secili.pdf_yolu
              ? <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={`/panel/finance/faturalar/${secili.id}/pdf`} target="_blank" rel="noopener">PDF’i aç</a>
              : <span className="fn-fa-yok">Eklenmemiş</span>}</dd></div>
          </dl>
          <div className="fn-fa-ozet" aria-label="Tutarlar">
            <div><span>Ara toplam</span><strong>{tl(secili.ara_toplam, secili.para_birimi)}</strong></div>
            <div><span>KDV (%{Number(secili.kdv_orani).toLocaleString("tr-TR")})</span><strong>{tl(secili.kdv_tutari, secili.para_birimi)}</strong></div>
            <div data-toplam><span>Toplam</span><strong>{tl(secili.toplam, secili.para_birimi)}</strong></div>
          </div>
          {secili.aciklama ? <section className="fn-fa-aciklama" aria-label="Açıklama"><h3>Açıklama</h3><p>{secili.aciklama}</p></section> : null}
          <p className="fn-not">{satis
            ? "Fatura belge kaydıdır; müşterinin bakiyesini değiştirmez."
            : secili.gider_id && secili.gider_faturadan ? "Gider bu faturadan açıldı: tutarı ve vadesi fatura düzeltilince birlikte güncellenir; borç ve ödeme o giderde izlenir, ikinci kez sayılmaz."
              : k ? "Alış faturası bağlı maliyetin belgesidir; tedarikçi borcu ve ödemesi o maliyette izlenir, ikinci kez sayılmaz."
                : "Maliyete bağlı değil; tedarikçi carisinde kendi tutarıyla borç yazılır ama ödeme yazılamaz. Ödemek için gidere bağlayın."}</p>
          {fark !== null && gider ? (
            <p className="fn-not fn-fa-fark" role="note">
              <b>Tutar farkı:</b> fatura {tl(secili.toplam, secili.para_birimi)}, bağlı gider {tl(gider.amount, gider.currency)} ({fark > 0 ? "fatura " : "gider "}{tl(Math.abs(fark), secili.para_birimi)} fazla).
              Elle bağlanan gider kendiliğinden değişmez; borç giderin tutarıyla izlenir. Gerekirse giderin tutarını düzeltin.
            </p>
          ) : null}
          {bagsiz && giderBaglar && v ? <GidereBaglaFormu fatura={secili} v={v} /> : null}
        </div>
      )}
    </PanelDrawer>
  );
}

/*
  Seçilebilir giderler: aynı tedarikçinin, iptal edilmemiş, aynı para
  birimindeki genel giderleri; başka bir faturanın zaten bağlı olduğu
  gider listelenmez (iki belge tek borca karışmasın). Son söz
  veritabanında (alis_faturasi_gidere_bagla).
*/
function GidereBaglaFormu({ fatura, v }: { fatura: Fatura; v: NonNullable<Baglam["v"]> }) {
  const dolu = new Set(v.faturalar.filter((f) => f.gider_id && f.id !== fatura.id).map((f) => f.gider_id));
  const uygun = v.giderler.filter((g) => g.tedarikci_id === fatura.party_id && g.status !== "canceled" && g.currency === fatura.para_birimi && !dolu.has(g.id));
  return (
    <section className="fn-bolum fn-fa-bagla" aria-label="Gidere bağla">
      <h3>Gidere bağla</h3>
      <form action={faturaGidereBagla} className="panel-form kayit-formu">
        <input type="hidden" name="fatura" value={fatura.id} />
        <Secim etiket="Gider" name="gider" defaultValue="">
          <option value="">Faturadan yeni genel gider oluştur ({tl(fatura.toplam, fatura.para_birimi)})</option>
          {uygun.map((g) => <option key={g.id} value={g.id}>{g.title} · {tl(g.amount, g.currency)}{g.due_date ? ` · vade ${gunYaz(g.due_date)}` : ""}</option>)}
        </Secim>
        <MetinAlani etiket="Gerekçe" name="gerekce" required minLength={5} maxLength={500} rows={2} aciklama="Bağlantıyla birlikte denetim kaydına yazılır." />
        <p className="fn-not">Bağlandıktan sonra borç ekstrede tek kalemdir ve Ödemeler’den ödenir. Yeni gider faturayla birlikte güncellenir; mevcut bir gider seçilirse tutarı değişmez, fark gösterilir.</p>
        <FormEylemi bekleyen="Bağlanıyor…">Gidere bağla</FormEylemi>
      </form>
    </section>
  );
}

export function YeniFaturaCekmecesi({ v, yon, ad }: { v: NonNullable<Baglam["v"]>; yon: Baglam["yon"]; ad: Baglam["ad"] }) {
  const soz = new Map(v.sozlesmeler.map((s) => [s.id, s]));
  /* Başlık detayla aynı biçimde (09.12.2026): bölümün adı kicker'da; eskiden kompakt şerit yalnızca başlığı yazıyordu. */
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi="fn-fatura-yeni" baslangicAcik kicker={yon === "satis" ? "TAHSİLATLAR" : "GİDERLER"} title={yon === "satis" ? "Satış faturası ekle" : "Alış faturası ekle"}>
      <CekmeceAdresi olay="fn-fatura-yeni" degiskenler={["yeni"]} />
      <form action={faturaKaydet} className="panel-form kayit-formu fn-fa-form" encType="multipart/form-data">
        <IstekAnahtari />
        <input type="hidden" name="yon" value={yon} />
        <div className="fn-fa-form-govde">
          <Girdi etiket="Fatura no" name="fatura_no" required maxLength={60} />
          <Secim etiket={yon === "satis" ? "Müşteri" : "Tedarikçi"} name="party_id" required defaultValue="">
            <option value="">Seçin</option>
            {v.taraflar.filter((t) => (yon === "satis" ? t.party_type !== "supplier" : t.party_type !== "customer")).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Secim>
          <div className="fn-fa-genis">
            <Secim etiket="Bağlı kaynak" name="baglanti" defaultValue="">
              <option value="">{yon === "satis" ? "Bağlama" : "Bağlama · aynı tutarda genel gider açılır"}</option>
              {yon === "satis"
                ? v.sozlesmeler.filter((s) => ["signed", "completed"].includes(s.status)).map((s) => <option key={s.id} value={`sozlesme:${s.id}`}>{s.contract_no} · {s.party_id ? ad.get(s.party_id) ?? s.title : s.title}</option>)
                : <>
                  {v.kalemler.map((k) => <option key={k.id} value={`kalem:${k.id}`}>İş maliyeti · {k.description}{soz.get(k.contract_id) ? ` (${soz.get(k.contract_id)!.contract_no})` : ""}</option>)}
                  {v.giderler.map((g) => <option key={g.id} value={`gider:${g.id}`}>Genel gider · {g.title}</option>)}
                </>}
            </Secim>
          </div>
          <TarihAlani etiket="Belge tarihi" name="belge_tarihi" required defaultValue={todayInIstanbul()} />
          <TarihAlani etiket="Vade tarihi" name="vade_tarihi" />
          <Girdi etiket="Ara toplam (₺, KDV hariç)" name="ara_toplam" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
          <Secim etiket="KDV oranı" name="kdv_orani" defaultValue="20">
            {["0", "1", "10", "20"].map((o) => <option key={o} value={o}>%{o}</option>)}
          </Secim>
          <div className="fn-fa-genis"><Girdi etiket="PDF (en çok 10 MB)" name="pdf" type="file" accept="application/pdf" /></div>
          <div className="fn-fa-genis"><MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} /></div>
          <p className="fn-not fn-fa-genis">{yon === "satis"
            ? "Fatura bakiyeyi değiştirmez; borç sözleşme ve ek hizmetten gelir."
            : "Maliyete bağlı fatura aynı borcun belgesidir, ikinci kez sayılmaz. Maliyet seçilmezse aynı tutar, tedarikçi ve vadeyle genel gider açılır ve fatura ona bağlanır; ödeme Ödemeler’den yazılır."}</p>
        </div>
        <FormEylemi>Faturayı kaydet</FormEylemi>
      </form>
    </PanelDrawer>
  );
}
