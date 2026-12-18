import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { DurumEtiketi, Girdi, Secim, MetinAlani, SekmeBaglantilari, TarihAlani } from "../../components/ui";
import { SeciliMusteriKarti } from "../../components/musteri-arama";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { FormEylemi } from "./form-eylemi";
import { durumEtiketTonu } from "./liste/finans-tablosu";
import { MALIYET_DURUM_ADI, type MaliyetDurumu, type MaliyetSatiri } from "@/lib/finans/maliyet-verisi";
import { ODEME_YONTEMLERI, ODEME_YONTEMI_ADI, odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { IstekAnahtari, adresKur, gunYaz, tl, type Ton } from "./ortak";
import { BasaridaDon, CekmeceAdresi } from "./istemci";
import { maliyetiYansit, maliyetOdemesiKaydet } from "./actions";
import { tahsilatAdresi } from "./adresler";
import "./fn-musteri.css";
import "./fn-alacak.css";
import "./fn-fatura.css";
import "./fn-tahsilat.css";
import "./fn-gider.css";

/*
  MALİYET DETAYI (08.12.2026). İş Maliyetleri ve Ödemeler AYNI çekmeceyi
  ve aynı ödeme formunu kullanır: talimat "ödeme maliyet detayıyla aynı
  akışı kullanır" diyor; iki ayrı form iki ayrı kural demek olurdu.
  Yansıtma ayrı bir alacak hareketi yazar (kaynağına bağlı); genel gider
  işe yüklenmediği için yansıtılamaz.

  GENİŞ ÇEKMECE (09.12.2026, Giderler talimatı). Alacak detayının
  iskeleti ve parçaları (fn-alacak.css, fn-fatura.css, fn-tahsilat.css):
  - Başlık: gider adı ve durum; tek birincil işlem "Ödeme kaydet"
    başlıkta (kalan varsa; yetki sayfanın ve sunucunun
    finance.maliyet.yonet kontrolünde). Hemen altında kapsam, kategori,
    tedarikçi, vade ve bağlı iş tek bilgi alanında.
  - Toplam · Ödenen · Kalan · Müşteriye yansıtılan dört kart, tek sıra.
  - Sekmeler (?bolum=): Ödemeler (tarih, yöntem, açıklama, tutar) ve
    işe bağlı maliyette Müşteriye yansıtma.
  - Ödeme formu (?islem=odeme) aynı çekmecede bir görünüm; gider kaydı
    kartta hazır, Tutar | Ödeme tarihi yan yana, yöntem sonraki satırda,
    açıklama tam genişlik; Vazgeç önceki görünüme döner.
  Eskiden kompakt dar çekmecede her şey alt alta tek sütundu: dört tutar
  2+2 diziliyor, ödeme formu ödeme geçmişinin ve bilgi listesinin altında
  kalıyordu.
*/
export const MALIYET_OLAYI = "fn-maliyet-ac";
export type MaliyetSorgusu = { maliyet?: string; bolum?: string; islem?: string };
const ODEME_BASARI = "Ödeme kaydedildi";

export const maliyetTonu = (d: MaliyetDurumu): Ton => (d === "vadesi_gecen" ? "tehlike" : d === "kismi" ? "uyari" : d === "odendi" ? "basari" : "bilgi");
export function MaliyetDurumRozeti({ durum }: { durum: MaliyetDurumu }) {
  return <DurumEtiketi ton={durumEtiketTonu(maliyetTonu(durum))}>{MALIYET_DURUM_ADI[durum]}</DurumEtiketi>;
}

export function MaliyetCekmecesi({ satir, olay, bugun, cariYonetir, q, taban, mevcut }: {
  satir: MaliyetSatiri | null; olay: string; bugun: string; cariYonetir: boolean;
  q: MaliyetSorgusu;
  /** Çekmecenin açıldığı liste (İş Maliyetleri ya da Ödemeler): sekme ve form adresleri bu sayfada kalır. */
  taban: string;
  /** Listenin süzgeç/sıralama değişkenleri: çekmece içi gezinme onları korur. */
  mevcut: Record<string, string | undefined>;
}) {
  const yansitilabilir = !!satir && satir.kapsam === "is" && !!satir.sozlesme && cariYonetir;
  const bolum = q.bolum === "yansitma" && yansitilabilir ? "yansitma" : "odemeler";
  const odeyebilir = !!satir && satir.kalan > 0;
  const islem = q.islem === "odeme" && odeyebilir ? "odeme" : null;
  const temel = { ...mevcut, maliyet: q.maliyet };
  const adres = (ek: Record<string, string | null>) => adresKur(taban, temel, { bolum: bolum === "yansitma" ? "yansitma" : null, islem: null, ...ek });
  const geri = adres({});
  const baslikEylemi = odeyebilir && !islem
    ? <Link className={dugmeSinifi({})} href={adres({ islem: "odeme" })} scroll={false}>Ödeme kaydet</Link>
    : undefined;

  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={olay} baslangicAcik basaridaAcikKal islemiKoru
      kicker={islem ? "GİDER · ÖDEME KAYDET" : satir?.kapsam === "genel" ? "GENEL GİDER" : "İŞ MALİYETİ"}
      title={satir ? satir.aciklama : "Maliyet"}
      baslikEki={satir ? <span className="fn-al-baslik-eki"><MaliyetDurumRozeti durum={satir.durum} /></span> : undefined}
      baslikEylemi={baslikEylemi}>
      <CekmeceAdresi olay={olay} degiskenler={["maliyet", "bolum", "islem"]} />
      {!satir ? <p className="fn-bos">Maliyet kaydı bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece fn-al fn-gd">
          <dl className="fn-fa-bilgi fn-gd-bilgi" aria-label="Maliyet bilgileri" data-bagli={satir.sozlesme ? "" : undefined}>
            <div><dt>Kapsam</dt><dd>{satir.kapsam === "is" ? "İşe bağlı" : "Genel gider"}</dd></div>
            <div><dt>Kategori</dt><dd>{satir.kategori || "—"}</dd></div>
            <div><dt>Tedarikçi</dt><dd>{satir.tedarikci ?? "—"}</dd></div>
            <div><dt>{satir.kapsam === "is" ? "Maliyet tarihi" : "Vade"}</dt><dd>{gunYaz(satir.vade)}</dd></div>
            {satir.sozlesme ? (
              <div className="fn-gd-is"><dt>Bağlı iş</dt><dd>
                {satir.sozlesme.workflow_id ? <Link className="fn-kaynak" href={`/panel/operations/${satir.sozlesme.workflow_id}`}>{satir.sozlesme.contract_no} · {satir.sozlesme.title}</Link>
                  : <Link className="fn-kaynak" href={`/panel/crm/contracts/${satir.sozlesme.id}`}>{satir.sozlesme.contract_no} · {satir.sozlesme.title}</Link>}
                {satir.musteriAdi ? <span className="fn-not fn-gd-musteri">{satir.musteriAdi}</span> : null}
              </dd></div>
            ) : null}
          </dl>
          <MaliyetOzeti satir={satir} />
          {islem === "odeme" ? (
            <section className="fn-bolum fn-al-form" aria-label="Ödeme kaydet">
              <BasaridaDon hedef={geri} metin={ODEME_BASARI} />
              <OdemeFormu satir={satir} bugun={bugun} vazgecAdresi={geri} />
            </section>
          ) : (
            <>
              <SekmeBaglantilari etiket="Maliyet bölümleri" kaydirmasiz className="fn-al-sekmeler" sekmeler={[
                { kimlik: "odemeler", etiket: "Ödemeler", sayi: satir.odemeler.length, href: adres({ bolum: null }), secili: bolum === "odemeler" },
                ...(yansitilabilir ? [{ kimlik: "yansitma", etiket: "Müşteriye yansıtma", href: adres({ bolum: "yansitma" }), secili: bolum === "yansitma" }] : []),
              ]} />
              {bolum === "odemeler" ? (
                <section className="fn-bolum" aria-label="Ödeme geçmişi">
                  {satir.odemeler.length === 0 ? <p className="fn-bos">{satir.odenen > 0 ? "Eski kayıt: ödendi olarak işaretli, ödeme satırı yok." : "Henüz ödeme yok."}</p> : (
                    <table className="fn-mini fn-gd-odemeler">
                      <colgroup><col className="fn-gd-o-tarih" /><col className="fn-gd-o-yontem" /><col /><col className="fn-gd-o-tutar" /></colgroup>
                      <thead><tr><th>Tarih</th><th>Yöntem</th><th>Açıklama</th><th className="fn-sag">Tutar</th></tr></thead>
                      <tbody>
                        {satir.odemeler.map((o) => (
                          <tr key={o.id}><td>{gunYaz(o.odeme_tarihi)}</td><td>{odemeYontemiAdi(o.odeme_yontemi)}</td><td>{o.aciklama || "—"}</td><td className="fn-sag">{tl(o.tutar, satir.paraBirimi)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {satir.kalan <= 0 ? <p className="fn-not">Kalan ödeme yok.</p> : null}
                </section>
              ) : (
                <section className="fn-bolum" aria-label="Müşteriye yansıtma">
                  {satir.yansitmaHareketiId ? (
                    <p className="fn-not">Bu maliyet müşteriye yansıtıldı ({tl(satir.yansitilan)}). {satir.sozlesme ? <>Tutar müşterinin alacağına ayrı kalem olarak eklendi: <Link className="fn-kaynak" href={tahsilatAdresi({ sekme: "acik", alacak: satir.sozlesme.id })}>alacak detayı</Link>.</> : null}</p>
                  ) : !satir.sozlesme?.party_id || !["signed", "completed"].includes(satir.sozlesme.status) ? <p className="fn-not">Yansıtma için imzalı ve cari kaydı olan sözleşme gerekir.</p> : (
                    <form action={maliyetiYansit} className="panel-form kayit-formu fn-gd-yansit">
                      <IstekAnahtari />
                      <input type="hidden" name="kalem_id" value={satir.id} />
                      <Girdi etiket="Yansıtılacak tutar (TRY, ₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
                      <TarihAlani etiket="Müşteri için vade" name="vade" required defaultValue={bugun} />
                      <p className="fn-not wide">Müşterinin cari hesabına aynı sözleşmeye bağlı ayrı bir alacak kalemi yazılır; imzalı plan değişmez.</p>
                      <FormEylemi vazgec={false}>Müşteriye yansıt</FormEylemi>
                    </form>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </PanelDrawer>
  );
}

/* Dört tutar maliyetin kendi biriminde; yansıtma TRY cari hareketidir (maliyetiYansit). Genel gider işe yüklenmez: "—". */
function MaliyetOzeti({ satir }: { satir: MaliyetSatiri }) {
  return (
    <section className="fn-al-ozet" aria-label="Maliyet özeti">
      <div className="fn-al-ozet-kutu" data-kalem="toplam"><span>Toplam</span><span className="fn-mc-tutarlar"><strong>{tl(satir.toplam, satir.paraBirimi)}</strong></span></div>
      <div className="fn-al-ozet-kutu" data-kalem="odenen"><span>Ödenen</span><span className="fn-mc-tutarlar"><strong>{tl(satir.odenen, satir.paraBirimi)}</strong></span></div>
      <div className="fn-al-ozet-kutu" data-kalem="kalan" data-ton={satir.durum === "vadesi_gecen" ? "danger" : undefined}><span>Kalan</span><span className="fn-mc-tutarlar"><strong>{tl(satir.kalan, satir.paraBirimi)}</strong></span></div>
      <div className="fn-al-ozet-kutu" data-kalem="yansitilan"><span>Müşteriye yansıtılan</span><span className="fn-mc-tutarlar"><strong>{satir.kapsam === "is" ? tl(satir.yansitilan) : "—"}</strong></span>{satir.kapsam === "is" ? null : <small>Genel gider işe yüklenmez</small>}</div>
    </section>
  );
}

/*
  Tedarikçi ödemesi: kısmi olabilir; kalanı aşan tutarı veritabanı da
  reddeder (tetikleyici, satır kilidiyle). Yerleşim Tahsilat formuyla
  ortak (fn-tf-govde, fn-tahsilat.css): gider kaydı kartta hazır, Tutar |
  Ödeme tarihi yan yana, Ödeme yöntemi sonraki satırda, Açıklama tam
  genişlik; alt çubukta Vazgeç solda, Ödemeyi kaydet sağda.
*/
export function OdemeFormu({ satir, bugun, vazgecAdresi }: { satir: MaliyetSatiri; bugun: string; vazgecAdresi?: string }) {
  return (
    <form action={maliyetOdemesiKaydet} className="panel-form kayit-formu fn-tf">
      <IstekAnahtari />
      <input type="hidden" name="kaynak" value={satir.kaynak} />
      <div className="fn-tf-govde">
        <div className="fn-tf-genis">
          <SeciliMusteriKarti etiket="Gider kaydı" kart={{ id: satir.kaynak, ad: satir.aciklama, ek: [`Kalan ${tl(satir.kalan, satir.paraBirimi)}`] }}
            altBilgi={[satir.tedarikci ?? "Tedarikçi yok", satir.kategori || (satir.kapsam === "is" ? "İşe bağlı" : "Genel gider"), `${satir.kapsam === "is" ? "Tarih" : "Vade"} ${gunYaz(satir.vade)}`]} />
        </div>
        {/* Tutar maliyetin kendi biriminde (09.12.2026): eskiden USD genel giderde de "Tutar (₺)" ve "Kalan ₺…" yazıyordu. */}
        <Girdi etiket={`Tutar (${satir.paraBirimi === "TRY" ? "TRY, ₺" : satir.paraBirimi})`} name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" aciklama={`Kalan ${tl(satir.kalan, satir.paraBirimi)}; kısmi ödeme girilebilir.`} />
        <TarihAlani etiket="Ödeme tarihi" name="tarih" required defaultValue={bugun} />
        <Secim etiket="Ödeme yöntemi" name="odeme_yontemi" required defaultValue="havale_eft">
          {ODEME_YONTEMLERI.map((y) => <option key={y} value={y}>{ODEME_YONTEMI_ADI[y]}</option>)}
        </Secim>
        <MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} />
      </div>
      <FormEylemi vazgec={false} vazgecAdresi={vazgecAdresi}>Ödemeyi kaydet</FormEylemi>
    </form>
  );
}
